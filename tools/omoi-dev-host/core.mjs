import { resolveStateDirectory } from './state-directory.mjs'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { execFile, spawn } from 'node:child_process'
import { appendFile, mkdir, readFile, readdir, realpath, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { cachedFreshness, inspectFreshness } from './freshness.mjs'
import { resolveProjectRoot } from './project-target.mjs'
import { isSecretPath } from './secret-filter.mjs'
import {
  applyProjectWrite,
  prepareProjectWrite,
  projectWriteStatus,
  rollbackProjectWrite
} from './write-policy.mjs'
import {
  buildContextPack,
  changedSymbols,
  contextBundle,
  contextIndexStatus,
  cleanupStaleContextIndexTemps,
  findSymbols,
  impactContext,
  refreshContextIndex,
  relatedTests,
  repoMap,
  structuralSearch
} from './context-engine.mjs'

const execFileAsync = promisify(execFile)
const HERE = path.dirname(fileURLToPath(import.meta.url))
const SERENA_HELPER = path.resolve(HERE, '..', 'omoi-dev-host-mcp', 'serena-call.mjs')
const SERENA_EXE = process.env.OMOI_SERENA_EXE || path.join(
  process.env.USERPROFILE || os.homedir(),
  '.local',
  'bin',
  process.platform === 'win32' ? 'serena.exe' : 'serena'
)
// Each semantic tool call starts a fresh Serena/LSP MCP process. The first
// startup/TypeScript index on real Windows CI regularly exceeds 30 seconds;
// allow the complete semantic result without silently accepting lexical fallback.
const SERENA_TIMEOUT = Math.min(
  120_000,
  Math.max(
    5_000,
    Number(process.env.OMOI_SERENA_TIMEOUT_MS || 120_000)
  )
)
const SERENA_COLD_TIMEOUT = Math.min(
  120_000,
  Math.max(
    SERENA_TIMEOUT,
    Number(process.env.OMOI_SERENA_COLD_TIMEOUT_MS || SERENA_TIMEOUT)
  )
)
let serenaInvocationCount = 0
const PROJECT_ROOT = await resolveProjectRoot()
await cleanupStaleContextIndexTemps().catch(() => {})
const OUTPUT_LIMIT = 256 * 1024
const READ_LINE_LIMIT = 400
const EXACT_SEARCH_MAX_COLUMNS = 2000
const EXACT_SEARCH_THREADS = Math.max(1, Math.min(4, os.cpus().length))

const SUBSYSTEMS = {
  'dev-workflow': {
    purpose: 'Local development context, Git, verification and the MCP server.',
    hints: ['AGENTS.md', 'package.json', 'tools/omoi-dev-host', 'tools/omoi-dev-host-mcp']
  },
  'source-navigation': {
    purpose: 'Source files, symbols, imports and project structure.',
    hints: ['src', 'tools', 'imports', 'symbols']
  },
  'test-suite': {
    purpose: 'Automated tests, fixtures and verification scripts.',
    hints: ['test', 'tests', 'fixture', 'node --test']
  },
  documentation: {
    purpose: 'Project guides, configuration and architecture documentation.',
    hints: ['README', 'docs', 'configuration', 'architecture']
  }
}

function clip(value, limit = OUTPUT_LIMIT) {
  const text = String(value ?? '')
  return text.length > limit ? text.slice(0, limit) + '\n...[truncated]' : text
}

function normalizeForCompare(value) {
  return process.platform === 'win32' ? value.toLowerCase() : value
}

function isWithinRoot(candidate) {
  const root = normalizeForCompare(PROJECT_ROOT)
  const value = normalizeForCompare(candidate)
  return value === root || value.startsWith(root + path.sep)
}

function isWithinCanonicalRoot(root, candidate) {
  const canonicalRoot = normalizeForCompare(root)
  const value = normalizeForCompare(candidate)
  return value === canonicalRoot || value.startsWith(canonicalRoot + path.sep)
}

async function resolveProjectPath(relativePath = '.') {
  const value = String(relativePath)

  if (
    path.isAbsolute(value) ||
    path.win32.isAbsolute(value) ||
    path.posix.isAbsolute(value)
  ) {
    throw new Error('Absolute paths are not accepted')
  }

  if (value.split(/[\\/]+/u).some((segment) => segment === '..')) {
    throw new Error('Path escapes approved project root')
  }

  const candidate = path.resolve(PROJECT_ROOT, value)
  if (!isWithinRoot(candidate)) throw new Error('Path escapes approved project root')
  const canonical = await realpath(candidate)
  if (!isWithinRoot(canonical)) throw new Error('Canonical path escapes approved project root')
  return canonical
}

function resolveLaunch(executable, args) {
  const windowsShim =
    process.platform === 'win32' &&
    ['npm', 'repomix', 'ast-grep'].includes(executable)

  if (!windowsShim) {
    return { executable, args }
  }

  const tokens =
    [executable, ...args]
      .map(String)

  if (
    tokens.some(
      (value) =>
        !/^[A-Za-z0-9@._:\\/=+-]+$/.test(
          value
        )
    )
  ) {
    throw new Error(
      'Unsafe Windows command-shim argument'
    )
  }

  return {
    executable:
      process.env.ComSpec || 'cmd.exe',
    args: [
      '/d',
      '/s',
      '/c',
      tokens.join(' ')
    ]
  }
}

async function runCaptured(executable, args = [], options = {}) {
  const launch =
    resolveLaunch(
      executable,
      args
    )

  try {
    const result = await execFileAsync(launch.executable, launch.args, {
      cwd: PROJECT_ROOT,
      windowsHide: true,
      timeout: options.timeout ?? 30_000,
      maxBuffer: OUTPUT_LIMIT * 2,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', NO_COLOR: '1' }
    })
    return { stdout: clip(result.stdout), stderr: clip(result.stderr), exitCode: 0 }
  } catch (error) {
    return {
      stdout: clip(error.stdout),
      stderr: clip(error.stderr || error.message),
      exitCode: Number.isInteger(error.code) ? error.code : 1
    }
  }
}

function runPagedLines(executable, args = [], options = {}) {
  const launch = resolveLaunch(executable, args)
  const offset = Math.max(0, Number(options.offset ?? 0))
  const limit = Math.max(1, Number(options.limit ?? 200))
  const timeoutMs = options.timeout ?? 30_000

  return new Promise((resolve, reject) => {
    const child = spawn(
      launch.executable,
      launch.args,
      {
        cwd: PROJECT_ROOT,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', NO_COLOR: '1' }
      }
    )

    const lines = []
    let totalLines = 0
    let carry = ''
    let stderr = ''
    let settled = false

    const consume = (line) => {
      if (
        totalLines >= offset &&
        totalLines < offset + limit
      ) {
        lines.push(line)
      }
      totalLines += 1
    }

    const finish = (error, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (error) reject(error)
      else resolve(value)
    }

    const timer = setTimeout(() => {
      child.kill()
      finish(
        new Error(
          'Command timed out after ' +
            timeoutMs +
            ' ms'
        )
      )
    }, timeoutMs)

    child.stdout.on('data', (chunk) => {
      carry += chunk.toString('utf8')
      if (carry.length > OUTPUT_LIMIT) {
        child.kill()
        finish(
          new Error(
            'A single output line exceeded the safe limit'
          )
        )
        return
      }

      const parts = carry.split(/\r?\n/)
      carry = parts.pop() ?? ''
      for (const line of parts) consume(line)
    })

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8')
      if (stderr.length > OUTPUT_LIMIT) {
        stderr = stderr.slice(-OUTPUT_LIMIT)
      }
    })

    child.once('error', (error) => finish(error))

    child.once('close', (code) => {
      if (settled) return
      if (carry) consume(carry)
      finish(null, {
        exitCode: code ?? 1,
        lines,
        totalLines,
        stderr: clip(stderr)
      })
    })
  })
}

function parseGitNameStatus(stdout) {
  return String(stdout)
    .split(/\r?\n/)
    .filter(
      (line) =>
        Boolean(line) &&
        line !== '...[truncated]'
    )
    .map((line) => {
      const parts = line.split('\t')
      const detail = parts[0] || ''
      const status = detail.slice(0, 1)
      if (
        (status === 'R' || status === 'C') &&
        parts.length >= 3
      ) {
        return {
          status,
          statusDetail: detail,
          oldPath: parts[1],
          path: parts[2]
        }
      }
      return {
        status,
        statusDetail: detail,
        path: parts[1] || ''
      }
    })
    .filter((item) => item.path)
}

function parseGitNumstat(stdout) {
  let additions = 0
  let deletions = 0
  let binaryFiles = 0

  for (
    const line of
      String(stdout).split(/\r?\n/)
  ) {
    if (!line || line === '...[truncated]') {
      continue
    }
    const [added, deleted] = line.split('\t')
    if (added === '-' || deleted === '-') {
      binaryFiles += 1
      continue
    }
    additions += Number(added || 0)
    deletions += Number(deleted || 0)
  }

  return {
    additions,
    deletions,
    binaryFiles
  }
}

async function runSerenaTool(tool, args = {}) {
  const timeout =
    serenaInvocationCount++ === 0
      ? SERENA_COLD_TIMEOUT
      : SERENA_TIMEOUT

  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [SERENA_HELPER],
      {
        cwd: PROJECT_ROOT,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
          ...process.env,
          OMOI_PROJECT_ROOT: PROJECT_ROOT,
          // MCP SDK defaults initialize/callTool to 60s even when the
          // parent allows 120s for Serena cold indexing on Windows CI.
          // Pass one shared child deadline slightly below the parent timer.
          OMOI_SERENA_SDK_TIMEOUT_MS:String(Math.max(1000,timeout-5000)),
          PYTHONUTF8: '1',
          NO_COLOR: '1'
        }
      }
    )

    let stdout = ''
    let stderr = ''
    let settled = false

    const finish = (error, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)

      if (error) {
        reject(error)
      } else {
        resolve(value)
      }
    }

    const timer = setTimeout(() => {
      child.kill()
      finish(
        new Error(
          'Serena tool timed out: ' +
            tool
        )
      )
    }, timeout)

    child.stdout.on(
      'data',
      (chunk) => {
        stdout += chunk.toString('utf8')

        if (
          stdout.length >
          OUTPUT_LIMIT * 2
        ) {
          child.kill()
          finish(
            new Error(
              'Serena output exceeded safe limit'
            )
          )
        }
      }
    )

    child.stderr.on(
      'data',
      (chunk) => {
        stderr += chunk.toString('utf8')

        if (
          stderr.length >
          OUTPUT_LIMIT
        ) {
          stderr =
            stderr.slice(
              -OUTPUT_LIMIT
            )
        }
      }
    )

    child.once(
      'error',
      (error) =>
        finish(error)
    )

    child.once(
      'close',
      (code) => {
        if (settled) return

        if (code !== 0) {
          finish(
            new Error(
              clip(
                stderr ||
                  stdout ||
                  'Serena helper exited with code ' +
                    code,
                4000
              )
            )
          )
          return
        }

        try {
          const parsed =
            JSON.parse(
              stdout.trim()
            )

          if (!parsed?.ok) {
            throw new Error(
              'Serena helper returned no result'
            )
          }

          finish(
            null,
            parsed.result
          )
        } catch (error) {
          finish(
            new Error(
              'Invalid Serena helper output: ' +
                clip(
                  error?.message ||
                    String(error),
                  4000
                )
            )
          )
        }
      }
    )

    child.stdin.end(
      JSON.stringify({
        tool,
        args
      })
    )
  })
}

function auditPath() {
  const base = resolveStateDirectory()
  return path.join(base, 'audit.jsonl')
}

async function audit(entry) {
  if (process.env.OMOI_DEV_HOST_DISABLE_AUDIT === '1') return
  const target = auditPath()
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 })
  await appendFile(target, JSON.stringify(entry) + '\n', 'utf8')
}

function safeAuditLabel(value) {
  if (typeof value !== 'string') return null
  const label = value.trim().replace(/[\u0000-\u001f\u007f]/gu, '').slice(0, 120)
  if (!label || /^[A-Za-z]:[\\/]/u.test(label) || /^[\\/]/u.test(label)) return null
  return label
}

function auditClient(request) {
  const fromInitialize = safeAuditLabel(request?.clientInfo?.name)
  if (fromInitialize) return fromInitialize
  return safeAuditLabel(process.env.OMOI_DEVHOST_CLIENT)
}

let auditTargetPromise

function auditTarget() {
  auditTargetPromise ??= runCaptured('git', ['branch', '--show-current']).then((branch) =>
    safeAuditLabel(branch.exitCode === 0 && branch.stdout.trim()
      ? branch.stdout.trim()
      : path.basename(PROJECT_ROOT))
  )
  return auditTargetPromise
}

async function auditRequest(entry) {
  if (process.env.OMOI_DEV_HOST_DISABLE_AUDIT === '1') return
  await audit({ ...entry, target: await auditTarget() })
}

function auditErrorCode(error) {
  if (typeof error?.code === 'string' && error.code.trim()) return error.code.trim().slice(0, 80)
  const message = String(error?.message || error || '').toLowerCase()
  if (/limit|too large|maximum|max(?:imum)? of/u.test(message)) return 'LIMIT'
  if (/not found|does not exist|enoent/u.test(message)) return 'NOT_FOUND'
  if (/timeout|timed out|deadline/u.test(message)) return 'TIMEOUT'
  if (/invalid|required|must be|expects/u.test(message)) return 'INVALID_ARGS'
  return 'INTERNAL'
}

function responseChars(response) {
  return JSON.stringify(response).length
}

function fingerprintArgs(args) {
  return createHash('sha256').update(JSON.stringify(args ?? {})).digest('hex').slice(0, 16)
}

async function toolVersion(command, args = ['--version']) {
  // Serena's Python/uv executable can need >8s to cold-start on the CI
  // Windows runner under concurrent LSP load. Presence must still be proven
  // by a real successful --version, never inferred from a filesystem path.
  const result = await runCaptured(command, args, {
    timeout: command === SERENA_EXE ? 30_000 : 8_000
  })
  return result.exitCode === 0 ? result.stdout.trim().split(/\r?\n/)[0] : null
}

async function gitState() {
  const [branch, shortHead, head, status, divergence] = await Promise.all([
    runCaptured('git', ['branch', '--show-current']),
    runCaptured('git', ['rev-parse', '--short', 'HEAD']),
    runCaptured('git', ['rev-parse', 'HEAD']),
    runCaptured('git', ['status', '--porcelain=v1', '--untracked-files=normal']),
    runCaptured('git', ['rev-list', '--left-right', '--count', 'HEAD...origin/main'])
  ])
  const counts = divergence.stdout.trim().split(/\s+/u).map(Number)
  return {
    branch: branch.stdout.trim(),
    head: shortHead.stdout.trim(),
    headSha: head.exitCode === 0 ? head.stdout.trim() : null,
    dirty: Boolean(status.stdout.trim()),
    status: status.stdout.trim().split(/\r?\n/u).filter(Boolean),
    behindOriginMain:
      divergence.exitCode === 0 && counts.length === 2 && Number.isFinite(counts[1])
        ? counts[1] > 0
        : null
  }
}

async function gitMetadataSignature() {
  const dotGit = path.join(PROJECT_ROOT, '.git')
  let gitDir = dotGit
  try {
    const info = await stat(dotGit)
    if (!info.isDirectory()) {
      const pointer = await readFile(dotGit, 'utf8')
      const match = pointer.match(/^gitdir:\s*(.+)\s*$/imu)
      if (!match) return 'gitdir:unavailable'
      gitDir = path.resolve(PROJECT_ROOT, match[1])
    }
  } catch {
    return 'gitdir:unavailable'
  }

  let commonDir = gitDir
  try {
    const commonPointer = await readFile(path.join(gitDir, 'commondir'), 'utf8')
    commonDir = path.resolve(gitDir, commonPointer.trim())
  } catch {}

  let headText = ''
  try { headText = await readFile(path.join(gitDir, 'HEAD'), 'utf8') } catch {}
  const ref = headText.match(/^ref:\s*(.+)\s*$/mu)?.[1]
  const paths = [
    path.join(gitDir, 'HEAD'),
    path.join(commonDir, 'packed-refs'),
    path.join(commonDir, 'refs'),
    ...(ref ? [path.join(commonDir, ref)] : [])
  ]
  const values = await Promise.all(paths.map(async target => {
    try {
      const info = await stat(target)
      return `${info.mtimeMs}:${info.size}`
    } catch {
      return '-'
    }
  }))
  return JSON.stringify(values)
}

async function freshnessForRequest({ force = false } = {}) {
  return inspectFreshness({
    root: PROJECT_ROOT,
    readState: gitState,
    readSignature: gitMetadataSignature,
    refreshIndex: (state) => refreshContextIndex(state),
    force
  })
}

async function cachedFreshnessForRequest() {
  return cachedFreshness({ root: PROJECT_ROOT, readSignature: gitMetadataSignature })
}

async function projectState() {
  let pkg = {}
  try {
    pkg = JSON.parse(await readFile(path.join(PROJECT_ROOT, 'package.json'), 'utf8'))
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  return {
    root: PROJECT_ROOT,
    project: pkg.description || pkg.name || path.basename(PROJECT_ROOT),
    version: pkg.version ?? null,
    git: await gitState(),
    node: process.version,
    platform: process.platform + '-' + process.arch,
    hostProtocol: 1
  }
}

async function projectDoctor() {
  const versions = {}
  for (const [name, command] of Object.entries({
    node: 'node', npm: 'npm', git: 'git', rg: 'rg', repomix: 'repomix', astGrep: 'ast-grep', serena: SERENA_EXE
  })) {
    versions[name] = await toolVersion(command)
  }
  return {
    state: await projectState(),
    tools: versions,
    cpuCount: os.cpus().length,
    memoryGiB: Math.round(os.totalmem() / 1024 ** 3 * 10) / 10,
    auditLog: auditPath(),
    projectWrite: await projectWriteStatus(),
    contextIndex: await contextIndexStatus()
  }
}

function requestedMaxChars(args) {
  if (args.max_chars === undefined || args.max_chars === null) return null
  const value = Number(args.max_chars)
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error('max_chars must be a non-negative integer')
  }
  return value
}

function fitText(text, budget) {
  if (budget === null || text.length <= budget) {
    return { text, truncated: false }
  }
  const splitsSurrogatePair =
    budget > 0 &&
    budget < text.length &&
    text.charCodeAt(budget - 1) >= 0xd800 &&
    text.charCodeAt(budget - 1) <= 0xdbff &&
    text.charCodeAt(budget) >= 0xdc00 &&
    text.charCodeAt(budget) <= 0xdfff
  return { text: text.slice(0, splitsSurrogatePair ? budget - 1 : budget), truncated: true }
}

function editDistance(left, right) {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let i = 1; i <= left.length; i += 1) {
    let diagonal = previous[0]
    previous[0] = i
    for (let j = 1; j <= right.length; j += 1) {
      const above = previous[j]
      previous[j] = Math.min(
        previous[j] + 1,
        previous[j - 1] + 1,
        diagonal + (left[i - 1] === right[j - 1] ? 0 : 1)
      )
      diagonal = above
    }
  }
  return previous[right.length]
}

async function closestExistingPaths(requestedPath) {
  const candidate = path.resolve(PROJECT_ROOT, requestedPath)
  if (!isWithinRoot(candidate)) return []
  const requestedDirectory = path.dirname(candidate)
  const requestedName = path.basename(candidate).toLowerCase()
  const rootRealPath = await realpath(PROJECT_ROOT)
  let entries
  let baseDirectory
  try {
    baseDirectory = await realpath(requestedDirectory)
    if (!isWithinCanonicalRoot(rootRealPath, baseDirectory) || isSecretPath(baseDirectory)) return []
    entries = await readdir(baseDirectory, { withFileTypes: true })
  } catch {
    baseDirectory = rootRealPath
    try {
      entries = await readdir(baseDirectory, { withFileTypes: true })
    } catch {
      return []
    }
  }
  const candidates = await Promise.all(entries
    .filter((entry) => entry.isFile())
    .map(async (entry) => {
      const target = path.join(baseDirectory, entry.name)
      try {
        const canonical = await realpath(target)
        const relative = path.relative(rootRealPath, canonical)
        if (!isWithinCanonicalRoot(rootRealPath, canonical) || isSecretPath(relative) || isSecretPath(canonical)) return null
        return {
          name: entry.name,
          path: relative.split(path.sep).join('/'),
          score: editDistance(requestedName, entry.name.toLowerCase())
        }
      } catch {
        return null
      }
    }))
  return candidates
    .filter(Boolean)
    .sort((left, right) => left.score - right.score || left.name.localeCompare(right.name))
    .slice(0, 3)
    .map((entry) => entry.path)
}

async function readRange(args) {
  const start = Math.max(1, Number(args.start ?? 1))
  const requestedEnd = Math.max(start, Number(args.end ?? start + 79))
  const end = Math.min(requestedEnd, start + READ_LINE_LIMIT - 1)
  const requestedPath = String(args.path || '')
  let target
  let lines
  try {
    target = await resolveProjectPath(requestedPath)
    lines = (await readFile(target, 'utf8')).split(/\r?\n/)
  } catch (error) {
    if (error?.code === 'ENOENT') {
      const suggestions = await closestExistingPaths(requestedPath)
      const hint = suggestions.length
        ? ' Closest existing paths: ' + suggestions.join(', ')
        : ''
      const missing = new Error('File not found: ' + requestedPath + '.' + hint)
      missing.code = error.code
      throw missing
    }
    throw error
  }
  const actualEnd = Math.min(end, lines.length)
  const rawText = lines.slice(start - 1, end).join('\n')
  const charResult = fitText(rawText, requestedMaxChars(args))
  const lineTruncated = requestedEnd > end && end < lines.length
  return {
    path: path.relative(PROJECT_ROOT, target),
    start,
    end: actualEnd,
    totalLines: lines.length,
    text: charResult.text,
    truncated: lineTruncated || charResult.truncated,
    ...(lineTruncated ? { nextStart: end + 1 } : {})
  }
}

async function readRanges(args) {
  if (!Array.isArray(args.ranges) || args.ranges.length === 0) {
    throw new Error('ranges must contain between 1 and 8 entries')
  }
  if (args.ranges.length > 8) throw new Error('read_ranges accepts at most 8 ranges')
  let budget = requestedMaxChars(args)
  const results = []
  for (const range of args.ranges) {
    const result = await readRange({ ...range, max_chars: undefined })
    const fitted = fitText(result.text, budget)
    result.text = fitted.text
    result.truncated ||= fitted.truncated
    if (budget !== null) budget = Math.max(0, budget - fitted.text.length)
    results.push(result)
  }
  return results
}

function exactSearchContextSize(args) {
  const value = Number(args.context ?? 0)
  if (!Number.isInteger(value) || value < 0 || value > 5) {
    throw new Error('context must be an integer between 0 and 5')
  }
  return value
}

async function addSearchContext(matches, scope, context) {
  if (context === 0 || matches.length === 0) return matches
  const scopePath = await resolveProjectPath(scope)
  const scopeIsFile = (await stat(scopePath)).isFile()
  const scopeRelative = path.relative(PROJECT_ROOT, scopePath).split(path.sep).join('/')
  const files = new Map()
  const parsed = matches.map((match) => {
    const singleFile = match.match(/^(\d+):(.*)$/u)
    const withFile = match.match(/^(.+?):(\d+):(.*)$/u)
    const file = singleFile && scopeIsFile
      ? scopeRelative
      : withFile?.[1]
    const lineNumber = Number(singleFile && scopeIsFile ? singleFile[1] : withFile?.[2])
    if (!file || !Number.isInteger(lineNumber)) return { original: match }
    return { file, lineNumber }
  })
  for (const item of parsed) {
    if (!item.file || files.has(item.file)) continue
    const target = await resolveProjectPath(item.file)
    files.set(item.file, (await readFile(target, 'utf8')).split(/\r?\n/u))
  }
  return parsed.map((item) => {
    if (!item.file) return item.original
    const lines = files.get(item.file)
    const from = Math.max(1, item.lineNumber - context)
    const to = Math.min(lines.length, item.lineNumber + context)
    const block = Array.from({ length: to - from + 1 }, (_, index) => {
      const number = from + index
      const prefix = scopeIsFile ? '' : item.file + ':'
      return prefix + number + ':' + lines[number - 1]
    }).join('\n')
    return block
  })
}

async function exactSearch(args) {
  const query = String(args.query || '')
  if (!query) throw new Error('query is required')
  const scope = String(args.scope || '.')
  await resolveProjectPath(scope)
  const context = exactSearchContextSize(args)
  let maxChars = requestedMaxChars(args)

  const requestedOffset = Number(args.offset)
  const requestedLimit = Number(args.limit)
  const offset = Number.isInteger(requestedOffset)
    ? Math.max(0, Math.min(500, requestedOffset))
    : 0
  const limit = Number.isInteger(requestedLimit)
    ? Math.max(1, Math.min(200, requestedLimit))
    : 50

  const requestedPerFileCap = Number(args.maxPerFile ?? 50)
  const perFileCap = Number.isFinite(requestedPerFileCap)
    ? Math.max(1, Math.min(500, Math.trunc(requestedPerFileCap)))
    : 50

  let result = await runCaptured('rg', [
    '-n', '--no-heading', '--color', 'never', '--fixed-strings',
    '-j', String(EXACT_SEARCH_THREADS),
    '--max-columns', String(EXACT_SEARCH_MAX_COLUMNS), '--max-columns-preview',
    '--glob', '!**/node_modules/**', '--glob', '!**/.git/**',
    '--glob', '!**/dist/**', '--glob', '!**/out/**', '--glob', '!**/release/**',
    '--glob', '!**/*.map',
    '--sort', 'path',
    '--max-count', String(perFileCap),
    '--', query, scope
  ])
  if (/ENOENT|EPERM|EACCES|not found|not recognized/iu.test(result.stderr)) {
    result = await exactSearchWithoutRipgrep(query, scope, perFileCap)
  }

  const captureTruncated =
    result.stdout.endsWith('\n...[truncated]')
  const rawMatches = result.stdout
    .split(/\r?\n/)
    .filter(
      (line) =>
        Boolean(line) &&
        line !== '...[truncated]'
    )
  // rg --max-count limits *per file* before we see the response.
  // Reaching the cap is ambiguous: more hits might have been suppressed.
  // Prefer conservative metadata to an untrue completeness claim.
  const countsByFile = new Map()
  for (const line of rawMatches) {
    // rg omits the filename for a single-file scope; check line number first
    // so a match containing ":2026:" cannot masquerade as a filename.
    const file = /^\d+:/u.test(line)
      ? scope
      : (line.match(/^(.+?):\d+:/u)?.[1] ?? null)
    if (file === null) continue
    countsByFile.set(file, (countsByFile.get(file) ?? 0) + 1)
  }
  const perFileCapMaybeReached =
    [...countsByFile.values()].some((count) => count >= perFileCap)
  const hardLimitReached =
    captureTruncated ||
    rawMatches.length > 500
  const availableMatches =
    rawMatches.slice(0, 500)
  let matches =
    availableMatches.slice(
      offset,
      offset + limit
    )
  matches = await addSearchContext(matches, scope, context)
  let charTruncated = false
  if (maxChars !== null) {
    const boundedMatches = []
    for (const match of matches) {
      const fitted = fitText(match, maxChars)
      boundedMatches.push(fitted.text)
      maxChars -= fitted.text.length
      charTruncated ||= fitted.truncated
      if (fitted.truncated || maxChars === 0) {
        charTruncated ||= boundedMatches.length < matches.length
        break
      }
    }
    matches = boundedMatches
  }
  const nextOffset =
    offset + matches.length <
    availableMatches.length
      ? offset + matches.length
      : null

  return {
    query,
    scope,
    exitCode: result.exitCode,
    matches,
    offset,
    limit,
    returned: matches.length,
    capturedMatches: availableMatches.length,
    totalMatches:
      hardLimitReached || perFileCapMaybeReached
        ? null
        : availableMatches.length,
    totalMatchesExact:
      !hardLimitReached && !perFileCapMaybeReached,
    perFileCapMaybeReached,
    hasMore: nextOffset !== null,
    nextOffset,
    truncated: charTruncated ||
      nextOffset !== null ||
      hardLimitReached ||
      perFileCapMaybeReached,
    hardLimit: 500,
    hardLimitReached
  }
}

async function exactSearchWithoutRipgrep(query, scope, perFileCap) {
  const resolvedScope = await resolveProjectPath(scope)
  const scopeInfo = await stat(resolvedScope)
  const includeHidden = scopeInfo.isFile() || path.relative(PROJECT_ROOT, resolvedScope)
    .split(path.sep).some(part => part.startsWith('.'))
  const files = []
  if (scopeInfo.isFile()) {
    files.push(path.relative(PROJECT_ROOT, resolvedScope))
  } else {
    const visit = async directory => {
      const entries = await readdir(directory, { withFileTypes: true })
      entries.sort((left, right) => left.name.localeCompare(right.name))
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue
        const absolute = path.join(directory, entry.name)
        if (entry.isDirectory()) {
          if (['.git', 'node_modules', 'dist', 'out', 'release'].includes(entry.name)) continue
          if (!includeHidden && entry.name.startsWith('.')) continue
          await visit(absolute)
        } else if (entry.isFile()) {
          files.push(path.relative(PROJECT_ROOT, absolute))
        }
      }
    }
    await visit(resolvedScope)
  }
  const matches = []
  const countsByFile = new Map()
  let outputChars = 0
  let hardLimitReached = false

  for (const relative of files) {
    if (matches.length >= 500) {
      hardLimitReached = true
      break
    }
    const absolute = path.resolve(PROJECT_ROOT, relative)
    if (!isWithinRoot(absolute) || isSecretPath(absolute)) continue
    let canonical
    let info
    try {
      canonical = await realpath(absolute)
      info = await stat(canonical)
    } catch {
      continue
    }
    if (!isWithinRoot(canonical) || !info.isFile() || info.size > 2_097_152) continue
    const relPath = path.relative(PROJECT_ROOT, canonical).split(path.sep).join('/')
    if ((!includeHidden && relPath.split('/').some(part => part.startsWith('.'))) ||
        /(?:^|\/)(?:node_modules|dist|out|release|\.git)(?:\/|$)/iu.test(relPath) ||
        relPath.endsWith('.map')) continue
    let content
    try { content = await readFile(canonical, 'utf8') } catch { continue }
    if (content.includes('\0')) continue

    let fileMatches = 0
    for (const [index, line] of content.split(/\r?\n/u).entries()) {
      if (!line.includes(query)) continue
      if (matches.length >= 500) {
        hardLimitReached = true
        break
      }
      fileMatches += 1
      if (fileMatches > perFileCap) break
      const preview = line.length > EXACT_SEARCH_MAX_COLUMNS
        ? line.slice(0, EXACT_SEARCH_MAX_COLUMNS) + '...'
        : line
      const formatted = scopeInfo.isFile()
        ? `${index + 1}:${preview}`
        : `${relPath}:${index + 1}:${preview}`
      if (outputChars + formatted.length > OUTPUT_LIMIT) {
        hardLimitReached = true
        break
      }
      matches.push(formatted)
      outputChars += formatted.length + 1
    }
    if (fileMatches > 0) countsByFile.set(relPath, Math.min(fileMatches, perFileCap))
    if (hardLimitReached) break
  }

  const perFileCapReached = [...countsByFile.values()].some(count => count >= perFileCap)
  return {
    stdout: matches.join('\n') + (hardLimitReached ? '\n...[truncated]' : ''),
    stderr: '',
    exitCode: matches.length ? 0 : 1,
    fallback: true,
    hardLimitReached,
    perFileCapReached
  }
}

async function findSymbolLexical(query, scope = 'src') {
  const patterns = [
    'class ' + query,
    'function ' + query,
    'interface ' + query,
    'type ' + query,
    'const ' + query,
    query
  ]
  const collected = new Set()

  for (const pattern of patterns) {
    const result = await exactSearch({
      query: pattern,
      scope,
      maxPerFile: 20
    })
    for (const match of result.matches) {
      collected.add(match)
    }
    if (collected.size >= 120) break
  }

  return [...collected].slice(0, 120)
}

async function findSymbol(args) {
  const query = String(args.query || '')
  if (!query) throw new Error('query is required')

  const scope = String(args.scope || 'src')
  await resolveProjectPath(scope)

  const lexicalFallback = async (reason) => ({
    query,
    scope,
    backend: 'lexical-fallback',
    fallbackReason: clip(reason, 2000),
    matches: await findSymbolLexical(query, scope)
  })

  if (!args.precise) {
    try {
      const matches = await findSymbols({ ...args, query, scope })
      if (matches !== null) {
        return { query, scope, backend: 'index', matches }
      }
    } catch (error) {
      return lexicalFallback(error?.message || String(error))
    }
    return lexicalFallback('Context symbol index is not ready or empty')
  }

  try {
    const matches = await runSerenaTool(
      'find_symbol',
      {
        name_path_pattern: query,
        relative_path: scope,
        include_body: Boolean(
          args.includeBody
        ),
        include_info:
          args.includeInfo !== false,
        substring_matching:
          Boolean(args.substringMatching),
        max_matches: Math.min(
          100,
          Math.max(
            1,
            Number(args.maxMatches ?? 40)
          )
        ),
        max_answer_chars: 60_000
      }
    )

    return {
      query,
      scope,
      backend: 'serena-lsp',
      matches
    }
  } catch (error) {
    return lexicalFallback(error?.message || String(error))
  }
}

async function findReferences(args) {
  const query = String(args.query || '')
  if (!query) throw new Error('query is required')

  const scope = String(args.scope || 'src')
  await resolveProjectPath(scope)
  if (args.path) await resolveProjectPath(String(args.path))

  try {
    const result = await runSerenaTool('find_references', {
      query,
      scope,
      path: args.path
    })

    return {
      query,
      scope,
      backend: 'serena-lsp',
      symbol: result.symbol,
      references: result.references
    }
  } catch (error) {
    const result =
      await exactSearch({
        query,
        scope,
        maxPerFile: 80
      })

    return {
      query,
      scope,
      backend: 'lexical-fallback',
      fallbackReason: clip(
        error?.message || String(error),
        2000
      ),
      matches: result.matches
    }
  }
}

async function symbolOverview(args) {
  const relativePath =
    String(args.path || '')

  if (!relativePath) {
    throw new Error('path is required')
  }

  const target =
    await resolveProjectPath(
      relativePath
    )

  const projectPath =
    path.relative(
      PROJECT_ROOT,
      target
    ).replaceAll('\\', '/')

  return {
    path: projectPath,
    backend: 'serena-lsp',
    symbols:
      await runSerenaTool(
        'get_symbols_overview',
        {
          relative_path:
            projectPath,
          depth: Math.min(
            3,
            Math.max(
              0,
              Number(args.depth ?? 1)
            )
          ),
          max_answer_chars:
            60_000
        }
      )
  }
}

async function fileDiagnostics(args) {
  const relativePath =
    String(args.path || '')

  if (!relativePath) {
    throw new Error('path is required')
  }

  const target =
    await resolveProjectPath(
      relativePath
    )

  const projectPath =
    path.relative(
      PROJECT_ROOT,
      target
    ).replaceAll('\\', '/')

  return {
    path: projectPath,
    backend: 'serena-lsp',
    diagnostics:
      await runSerenaTool(
        'get_diagnostics_for_file',
        {
          relative_path:
            projectPath,
          start_line: Math.max(
            0,
            Number(args.startLine ?? 0)
          ),
          end_line: Number(
            args.endLine ?? -1
          ),
          min_severity: Math.min(
            4,
            Math.max(
              1,
              Number(
                args.minSeverity ?? 4
              )
            )
          ),
          max_answer_chars:
            60_000
        }
      )
  }
}

async function subsystemContext(args) {
  const name = String(args.name || '')
  const subsystem = SUBSYSTEMS[name]
  if (!subsystem) throw new Error('Unknown subsystem: ' + name)

  const fileList = await runCaptured('rg', [
    '--files',
    '--hidden',
    '--glob', '!node_modules/**',
    '--glob', '!dist/**',
    '--glob', '!out/**'
  ])
  const allFiles = fileList.stdout.split(/\r?\n/).filter(Boolean)
    .map(file => file.replaceAll('\\', '/'))
  // CI can transiently return a partial rg listing when multiple Windows
  // test processes share the same runner. Keep the documented developer CLI
  // hint when that exact checked-in file really exists under this repo root.
  const explicitDevFiles = name === 'dev-workflow' &&
    existsSync(path.join(PROJECT_ROOT, 'tools', 'omoi-dev-host', 'cli.mjs'))
    ? ['tools/omoi-dev-host/cli.mjs'] : []
  const pathMatches = allFiles.filter((file) =>
    subsystem.hints.some(
      (hint) => file.toLowerCase().includes(hint.toLowerCase())
    )
  ).sort((left, right) => left.localeCompare(right))

  const map = await repoMap({
    query: [name, subsystem.purpose, ...subsystem.hints].join(' '),
    mentionedIdents: subsystem.hints,
    focusPaths: pathMatches.slice(0, 20),
    tokenBudget: Math.min(
      1600,
      Math.max(500, Number(args.tokenBudget ?? 900))
    )
  })

  return {
    name,
    purpose: subsystem.purpose,
    hints: subsystem.hints,
    // Explicit subsystem path hints must not disappear behind an unrelated
    // repo-map ranking or nondeterministic Windows rg enumeration order.
    files: [
      ...new Set([
        ...explicitDevFiles,
        ...pathMatches,
        ...map.selected.map((item) => item.file)
      ])
    ].slice(0, 100),
    repoMap: map,
    git: await gitState()
  }
}

async function contextBundleForTool(args) {
  const subsystemName = args?.subsystem
    ? String(args.subsystem)
    : ''
  let query = String(args?.query || '')

  if (subsystemName) {
    const subsystem = SUBSYSTEMS[subsystemName]
    if (!subsystem) {
      throw new Error('Unknown subsystem: ' + subsystemName)
    }
    query = [
      query,
      subsystemName,
      subsystem.purpose,
      ...subsystem.hints
    ].filter(Boolean).join(' ')
  }

  return contextBundle({
    ...args,
    query
  })
}

async function gitStatus() {
  return gitState()
}

async function gitDiff(args = {}) {
  const requestedOffset = Number(args.offset)
  const requestedLimit = Number(args.limit)
  const offset = Number.isInteger(requestedOffset)
    ? Math.max(0, Math.min(1_000_000, requestedOffset))
    : 0
  const limit = Number.isInteger(requestedLimit)
    ? Math.max(1, Math.min(1000, requestedLimit))
    : 200

  const baseArgs = ['diff', '--no-ext-diff']
  if (args.staged) baseArgs.push('--cached')

  let scopedPath = null
  if (args.path) {
    const target = await resolveProjectPath(String(args.path))
    scopedPath = path.relative(PROJECT_ROOT, target)
  }

  const withScope = (extra = []) => {
    const commandArgs = [
      ...baseArgs,
      ...extra
    ]
    if (scopedPath) {
      commandArgs.push('--', scopedPath)
    }
    return commandArgs
  }

  const [
    page,
    nameStatus,
    numstat
  ] = await Promise.all([
    runPagedLines(
      'git',
      withScope(),
      {
        offset,
        limit,
        timeout: 15_000
      }
    ),
    runCaptured(
      'git',
      withScope(['--name-status']),
      { timeout: 15_000 }
    ),
    runCaptured(
      'git',
      withScope(['--numstat']),
      { timeout: 15_000 }
    )
  ])

  const summaryTruncated =
    nameStatus.stdout.endsWith('\n...[truncated]') ||
    numstat.stdout.endsWith('\n...[truncated]')
  const files =
    parseGitNameStatus(
      nameStatus.stdout
    )
  const stats =
    parseGitNumstat(
      numstat.stdout
    )
  const returnedLines = page.lines.length
  const nextOffset =
    offset + returnedLines <
    page.totalLines
      ? offset + returnedLines
      : null

  return {
    exitCode: page.exitCode,
    staged: Boolean(args.staged),
    path: scopedPath,
    diff: page.lines.join('\n'),
    offset,
    limit,
    returnedLines,
    totalLines: page.totalLines,
    totalLinesExact: true,
    hasMore: nextOffset !== null,
    nextOffset,
    truncated: nextOffset !== null,
    changedFiles: files.length,
    changedFilesExact: !summaryTruncated,
    files,
    summaryTruncated,
    statsExact: !summaryTruncated,
    ...stats,
    stderr: page.stderr
  }
}

async function verifySubsystem(args) {
  const name = String(args.name || 'dev-workflow')
  if (!SUBSYSTEMS[name]) throw new Error('Unknown subsystem: ' + name)
  const startedAt = Date.now()
  const checks = []
  const typecheck = await runCaptured('npm', ['run', '--if-present', 'typecheck'], { timeout: 180_000 })
  checks.push({ name: 'typecheck', exitCode: typecheck.exitCode, stdout: typecheck.stdout, stderr: typecheck.stderr })
  if (name === 'dev-workflow') {
    const syntaxCheck = await runCaptured(
      'node',
      ['--check', 'tools/omoi-dev-host/core.mjs'],
      { timeout: 90_000 }
    )
    checks.push({
      name: 'syntax-check',
      exitCode: syntaxCheck.exitCode,
      stdout: syntaxCheck.stdout,
      stderr: syntaxCheck.stderr
    })

    const contextEngine = await runCaptured(
      'node',
      ['tools/omoi-dev-host/context-engine.test.mjs'],
      { timeout: 90_000 }
    )
    checks.push({
      name: 'context-engine',
      exitCode: contextEngine.exitCode,
      stdout: contextEngine.stdout,
      stderr: contextEngine.stderr
    })
  }
  return {
    subsystem: name,
    ok: checks.every((check) => check.exitCode === 0),
    elapsedMs: Date.now() - startedAt,
    git: await gitState(),
    checks
  }
}

const TOOLS = {
  project_state: { capability: 'READ_AUTO', handler: projectState },
  project_doctor: { capability: 'READ_AUTO', handler: projectDoctor },
  subsystem_context: { capability: 'READ_AUTO', handler: subsystemContext },
  exact_search: { capability: 'READ_AUTO', handler: exactSearch },
  find_symbol: { capability: 'READ_AUTO', handler: findSymbol },
  find_references: { capability: 'READ_AUTO', handler: findReferences },
  symbol_overview: { capability: 'READ_AUTO', handler: symbolOverview },
  file_diagnostics: { capability: 'READ_AUTO', handler: fileDiagnostics },
  context_index_status: { capability: 'READ_AUTO', handler: contextIndexStatus },
  refresh_context_index: { capability: 'VERIFY_AUTO', handler: refreshContextIndex },
  repo_map: { capability: 'READ_AUTO', handler: repoMap },
  changed_symbols: { capability: 'READ_AUTO', handler: changedSymbols },
  impact_context: { capability: 'READ_AUTO', handler: impactContext },
  related_tests: { capability: 'READ_AUTO', handler: relatedTests },
  structural_search: { capability: 'READ_AUTO', handler: structuralSearch },
  build_context_pack: { capability: 'READ_AUTO', handler: buildContextPack },
  context_bundle: { capability: 'READ_AUTO', handler: contextBundleForTool },
  project_write_status: { capability: 'READ_AUTO', handler: projectWriteStatus },
  prepare_project_write: { capability: 'PROJECT_WRITE', handler: prepareProjectWrite },
  apply_project_write: { capability: 'PROJECT_WRITE', handler: applyProjectWrite },
  rollback_project_write: { capability: 'PROJECT_WRITE', handler: rollbackProjectWrite },
  read_range: { capability: 'READ_AUTO', handler: readRange },
  read_ranges: { capability: 'READ_AUTO', handler: readRanges },
  git_status: { capability: 'READ_AUTO', handler: gitStatus },
  git_diff: { capability: 'READ_AUTO', handler: gitDiff },
  verify_subsystem: { capability: 'VERIFY_AUTO', handler: verifySubsystem }
}

export async function handleRequest(request) {
  const id = request?.id ?? null
  const version = Number(request?.version ?? 1)
  const toolName = String(request?.tool || '')
  const args = request?.args ?? {}
  const definition = TOOLS[toolName]
  const startedAt = Date.now()
  const client = auditClient(request)
  const queueMs = Number.isFinite(request?.queueMs) && request.queueMs >= 0
    ? Math.round(request.queueMs)
    : 0
  let freshness = null

  if (version !== 1) {
    return { id, ok: false, error: { code: 'UNSUPPORTED_VERSION', message: 'Only protocol version 1 is supported' } }
  }
  if (!definition) {
    return { id, ok: false, error: { code: 'UNKNOWN_TOOL', message: 'Unknown tool: ' + toolName } }
  }

  try {
    if (toolName === 'apply_project_write' || toolName === 'refresh_context_index') {
      freshness = await freshnessForRequest({ force: true })
    } else if (['read_range', 'read_ranges', 'exact_search', 'git_status', 'git_diff'].includes(toolName)) {
      freshness = await cachedFreshnessForRequest()
    } else if (definition.capability === 'READ_AUTO' || definition.capability === 'VERIFY_AUTO') {
      freshness = await freshnessForRequest()
    }
    const result = await definition.handler(args)
    const response = {
      id, ok: true, version: 1, tool: toolName, capability: definition.capability,
      elapsedMs: Date.now() - startedAt, result,
      ...(freshness ? { freshness } : {})
    }
    await auditRequest({
      at: new Date().toISOString(), tool: toolName, capability: definition.capability,
      argsFingerprint: fingerprintArgs(args), argKeys: Object.keys(args),
      ok: true, elapsedMs: response.elapsedMs,
      code: null, respChars: responseChars(response), queueMs,
      client
    })
    return response
  } catch (error) {
    const response = {
      id, ok: false, version: 1, tool: toolName, capability: definition.capability,
      elapsedMs: Date.now() - startedAt,
      error: {
        code:
          typeof error?.code === 'string' && /^WRITE_[A-Z_]+$/.test(error.code)
            ? error.code
            : 'TOOL_FAILED',
        message: clip(error?.message || String(error), 4000),
        ...(freshness ? { freshness } : {})
      },
      ...(freshness ? { freshness } : {})
    }
    await auditRequest({
      at: new Date().toISOString(), tool: toolName, capability: definition.capability,
      argsFingerprint: fingerprintArgs(args), argKeys: Object.keys(args),
      ok: false, elapsedMs: response.elapsedMs,
      code: auditErrorCode(error), respChars: responseChars(response), queueMs,
      client
    })
    return response
  }
}

export function listTools() {
  return Object.entries(TOOLS).map(([name, definition]) => ({ name, capability: definition.capability }))
}

export { PROJECT_ROOT }
