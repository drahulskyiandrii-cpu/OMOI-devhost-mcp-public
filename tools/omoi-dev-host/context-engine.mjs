import { resolveStateDirectory } from './state-directory.mjs'
import { createHash, randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { lstat, mkdir, readFile, readdir, realpath, rename, rm, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import ts from 'typescript'
import { resolveProjectRoot } from './project-target.mjs'

const execFileAsync = promisify(execFile)
const PROJECT_ROOT = await resolveProjectRoot()
const INDEX_VERSION = 1
const INDEX_TTL_MS = 5_000
const MAX_SOURCE_BYTES = 2 * 1024 * 1024
const MAX_INDEX_FILES = 10_000
const MAX_COMMAND_OUTPUT = 2 * 1024 * 1024
const SOURCE_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'
])
const TEST_PATH_RE = /(?:^|\/)(?:__tests__|tests?|specs?)(?:\/|$)|\.(?:test|spec)\.[cm]?[jt]sx?$/i

let memoryIndex = null
let memoryLoadedAt = 0
let compilerConfigCache = null
let globalNpmRootCache = null

function stateDir() {
  return resolveStateDirectory()
}

export async function cleanupStaleContextIndexTemps(directory = stateDir(), now = Date.now()) {
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch (error) {
    if (error.code === 'ENOENT') return 0
    throw error
  }

  let removed = 0
  for (const entry of entries) {
    if (!entry.isFile() || !/^context-index-v1\.json\.tmp-.+$/u.test(entry.name)) continue
    const target = path.join(directory, entry.name)
    try {
      const info = await stat(target)
      if (now - info.mtimeMs <= 10 * 60 * 1000) continue
      await unlink(target)
      removed += 1
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  return removed
}

export function indexPathForRoot(root, defaultRoot) {
  const normalizeRoot = value => {
    const input = String(value || '')
    const windowsPath = /^[A-Za-z]:[\\/]/u.test(input) || /^\\\\/u.test(input)
    if (windowsPath) {
      return path.win32.resolve(input).replaceAll('\\', '/').toLowerCase()
    }
    const resolved = path.resolve(input)
    return process.platform === 'win32' ? resolved.replaceAll('\\', '/').toLowerCase() : resolved
  }
  const normalizedRoot = normalizeRoot(root)
  const normalizedDefault = normalizeRoot(defaultRoot)
  const filename = normalizedRoot === normalizedDefault
    ? 'context-index-v1.json'
    : `context-index-v1-${createHash('sha256').update(normalizedRoot).digest('hex').slice(0, 12)}.json`
  return path.join(stateDir(), filename)
}

function indexPath() {
  // Совместимость: одиночный процесс пишет в старое имя файла для любого корня. Воркер роутера
  // (OMOI_DEVHOST_WORKER=1) получает отдельный файл на корень, кроме корня по умолчанию.
  const defaultRoot = process.env.OMOI_DEVHOST_WORKER === '1'
    ? process.env.OMOI_DEVHOST_DEFAULT_ROOT || DEFAULT_ROOT
    : PROJECT_ROOT
  return indexPathForRoot(PROJECT_ROOT, defaultRoot)
}

function normalizeRel(value) {
  return String(value || '').replaceAll('\\', '/').replace(/^\.\/+/, '')
}

function isSourcePath(value) {
  return SOURCE_EXTENSIONS.has(path.extname(value).toLowerCase())
}

function hashBytes(value) {
  return createHash('sha256').update(value).digest('hex')
}

function safeGitRef(value, label) {
  const ref = String(value || '')
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._/~^{}-]{0,199}$/.test(ref)
  ) {
    throw new Error(label + ' is not a safe Git ref')
  }
  return ref
}

function estimateTokens(text) {
  return Math.max(1, Math.ceil(String(text).length / 4))
}

function clip(text, limit = 60_000) {
  const value = String(text ?? '')
  return value.length <= limit ? value : value.slice(0, limit) + '\n...[truncated]'
}

function normalizeForCompare(value) {
  return process.platform === 'win32' ? value.toLowerCase() : value
}

function isInsideRoot(candidate) {
  const root = normalizeForCompare(PROJECT_ROOT)
  const value = normalizeForCompare(candidate)
  return value === root || value.startsWith(root + path.sep)
}

async function resolveProjectPath(relativePath) {
  const value = String(relativePath || '')
  if (!value) throw new Error('path is required')
  if (
    path.isAbsolute(value) ||
    path.win32.isAbsolute(value) ||
    path.posix.isAbsolute(value)
  ) {
    throw new Error('Absolute paths are not accepted')
  }
  if (value.split(/[\\/]+/).some((segment) => segment === '..')) {
    throw new Error('Path traversal is not accepted')
  }

  const candidate = path.resolve(PROJECT_ROOT, value)
  if (!isInsideRoot(candidate)) throw new Error('Path escapes project root')

  const canonical = await realpath(candidate)
  if (!isInsideRoot(canonical)) throw new Error('Canonical path escapes project root')
  return canonical
}

async function runCaptured(executable, args, options = {}) {
  try {
    const result = await execFileAsync(executable, args, {
      cwd: PROJECT_ROOT,
      windowsHide: true,
      timeout: options.timeout ?? 30_000,
      maxBuffer: options.maxBuffer ?? MAX_COMMAND_OUTPUT,
      env: { ...(options.env ?? process.env), GIT_OPTIONAL_LOCKS: '0', NO_COLOR: '1' }
    })
    return {
      stdout: String(result.stdout || ''),
      stderr: String(result.stderr || ''),
      exitCode: 0
    }
  } catch (error) {
    return {
      stdout: String(error?.stdout || ''),
      stderr: String(error?.stderr || error?.message || error),
      exitCode:
        Number.isInteger(error?.code)
          ? error.code
          : error?.code === 'ENOENT'
            ? 127
            : 1
    }
  }
}

async function globalNpmRoot() {
  if (globalNpmRootCache) return globalNpmRootCache

  const configured = String(
    process.env.OMOI_GLOBAL_NPM_ROOT || ''
  ).trim()
  if (configured) {
    globalNpmRootCache = configured
    return configured
  }

  // npm --prefix exports its local prefix to descendants. It must not
  // redirect discovery of globally installed repository tools.
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => name.toUpperCase() !== 'NPM_CONFIG_PREFIX'))
  const result =
    process.platform === 'win32'
      ? await runCaptured(
          process.env.ComSpec || 'cmd.exe',
          ['/d', '/s', '/c', 'npm root -g'],
          { timeout: 10_000, env }
        )
      : await runCaptured('npm', ['root', '-g'], {
          timeout: 10_000, env
        })

  if (result.exitCode !== 0) {
    throw new Error(
      'Unable to resolve global npm root: ' +
        clip(result.stderr || result.stdout, 2000)
    )
  }

  const root = result.stdout.trim()
  if (!root) throw new Error('Global npm root is empty')
  globalNpmRootCache = root
  return root
}

async function npmToolEntry(tool) {
  const root = await globalNpmRoot()
  if (tool === 'ast-grep') {
    return path.join(root, '@ast-grep', 'cli', 'ast-grep')
  }
  if (tool === 'repomix') {
    return path.join(root, 'repomix', 'bin', 'repomix.cjs')
  }
  return null
}

async function runNpmTool(tool, args, options = {}) {
  if (process.platform === 'win32') {
    const entry = await npmToolEntry(tool)
    if (!entry) throw new Error('Unsupported npm tool: ' + tool)
    return runCaptured(process.execPath, [entry, ...args], options)
  }
  return runCaptured(tool, args, options)
}

async function atomicJsonWrite(target, value) {
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 })
  const temp = target + '.tmp-' + process.pid + '-' + Date.now() + '-' + randomUUID()
  try {
    await writeFile(temp, JSON.stringify(value) + '\n', 'utf8')
    await rename(temp, target)
  } catch (error) {
    // Only delete this writer's own unique temp. Preserve the original error.
    await rm(temp, { force: true }).catch(() => {})
    throw error
  }
}

// Index imports depend on every tsconfig in the extends chain, not only
// on source-file mtime. Content hashes detect same-size/restored-mtime edits.
function loadCompilerOptions() {
  const configPath = ts.findConfigFile(PROJECT_ROOT, ts.sys.fileExists, 'tsconfig.json') || null
  const fingerprint = (content) =>
    content === undefined ? null : hashBytes(Buffer.from(content, 'utf8'))
  if (compilerConfigCache?.configPath === configPath) {
    const unchanged = [...compilerConfigCache.dependencies].every(
      ([file, expected]) => fingerprint(ts.sys.readFile(file)) === expected
    )
    if (unchanged) return compilerConfigCache
  }

  const dependencies = new Map()
  const trackedReadFile = (file) => {
    const contents = ts.sys.readFile(file)
    dependencies.set(path.resolve(file), fingerprint(contents))
    return contents
  }

  let options
  if (!configPath) {
    options = {
      allowJs: true,
      checkJs: false,
      moduleResolution: ts.ModuleResolutionKind.NodeNext
    }
  } else {
    const read = ts.readConfigFile(configPath, trackedReadFile)
    if (read.error) {
      options = { allowJs: true }
    } else {
      const parsed = ts.parseJsonConfigFileContent(
        read.config,
        { ...ts.sys, readFile: trackedReadFile },
        path.dirname(configPath)
      )
      options = parsed.options
    }
  }

  // Persist only the dependency fingerprint, never tsconfig contents.
  const signature = hashBytes(JSON.stringify([
    configPath,
    [...dependencies.entries()].sort(([a], [b]) => a.localeCompare(b))
  ]))
  compilerConfigCache = { configPath, dependencies, signature, options }
  return compilerConfigCache
}

function scriptKindForFile(file) {
  const ext = path.extname(file).toLowerCase()
  if (ext === '.tsx') return ts.ScriptKind.TSX
  if (ext === '.jsx') return ts.ScriptKind.JSX
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs') return ts.ScriptKind.JS
  return ts.ScriptKind.TS
}

function lineRange(sourceFile, node) {
  const start = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
  const end = sourceFile.getLineAndCharacterOfPosition(node.getEnd()).line + 1
  return { startLine: start, endLine: end }
}

function pushSymbol(symbols, sourceFile, node, name, kind, parent = null) {
  if (!name) return
  const range = lineRange(sourceFile, node)
  symbols.push({
    name: String(name),
    kind,
    parent,
    ...range
  })
}

function parseSource(relativePath, text) {
  const sourceFile = ts.createSourceFile(
    relativePath,
    text,
    ts.ScriptTarget.Latest,
    true,
    scriptKindForFile(relativePath)
  )

  const symbols = []
  const imports = []

  for (const statement of sourceFile.statements) {
    if (
      ts.isImportDeclaration(statement) ||
      ts.isExportDeclaration(statement)
    ) {
      const moduleSpecifier = statement.moduleSpecifier
      if (moduleSpecifier && ts.isStringLiteralLike(moduleSpecifier)) {
        imports.push(moduleSpecifier.text)
      }
    }

    if (ts.isClassDeclaration(statement)) {
      const className = statement.name?.text
      pushSymbol(symbols, sourceFile, statement, className, 'class')
      for (const member of statement.members) {
        if (
          ts.isMethodDeclaration(member) ||
          ts.isGetAccessorDeclaration(member) ||
          ts.isSetAccessorDeclaration(member) ||
          ts.isPropertyDeclaration(member)
        ) {
          const memberName = member.name?.getText(sourceFile)
          pushSymbol(
            symbols,
            sourceFile,
            member,
            memberName,
            ts.isPropertyDeclaration(member) ? 'property' : 'method',
            className || null
          )
        }
      }
      continue
    }

    if (ts.isInterfaceDeclaration(statement)) {
      const interfaceName = statement.name?.text
      pushSymbol(symbols, sourceFile, statement, interfaceName, 'interface')
      for (const member of statement.members) {
        if (
          ts.isMethodSignature(member) ||
          ts.isPropertySignature(member)
        ) {
          pushSymbol(
            symbols,
            sourceFile,
            member,
            member.name?.getText(sourceFile),
            ts.isPropertySignature(member) ? 'property' : 'method',
            interfaceName || null
          )
        }
      }
      continue
    }

    if (ts.isFunctionDeclaration(statement)) {
      pushSymbol(symbols, sourceFile, statement, statement.name?.text, 'function')
      continue
    }

    if (ts.isTypeAliasDeclaration(statement)) {
      pushSymbol(symbols, sourceFile, statement, statement.name?.text, 'type')
      continue
    }

    if (ts.isEnumDeclaration(statement)) {
      pushSymbol(symbols, sourceFile, statement, statement.name?.text, 'enum')
      continue
    }

    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) continue
        let kind = 'variable'
        if (
          declaration.initializer &&
          (ts.isArrowFunction(declaration.initializer) ||
            ts.isFunctionExpression(declaration.initializer))
        ) {
          kind = 'function'
        }
        pushSymbol(symbols, sourceFile, declaration, declaration.name.text, kind)
      }
    }
  }

  return {
    symbols,
    imports: [...new Set(imports)]
  }
}

async function trackedSourceFiles() {
  const result = await runCaptured('git', [
    'ls-files', '-z', '--cached', '--others', '--exclude-standard'
  ])
  if (result.exitCode !== 0) {
    throw new Error('git ls-files failed: ' + clip(result.stderr, 4000))
  }

  const files = result.stdout
    .split('\0')
    .map(normalizeRel)
    .filter(Boolean)
    .filter(isSourcePath)

  if (files.length > MAX_INDEX_FILES) {
    throw new Error(
      'Context index source file count exceeds safe limit: ' + files.length
    )
  }

  return files
}

async function readStoredIndex() {
  try {
    const value = JSON.parse(await readFile(indexPath(), 'utf8'))
    if (
      value?.version !== INDEX_VERSION ||
      normalizeForCompare(value?.root || '') !== normalizeForCompare(PROJECT_ROOT)
    ) {
      return null
    }
    return value
  } catch {
    return null
  }
}

async function resolveImports(relativePath, imports, trackedSet, compilerOptions) {
  const resolved = []
  const containingFile = path.join(PROJECT_ROOT, relativePath)

  for (const specifier of imports) {
    try {
      const result = ts.resolveModuleName(
        specifier,
        containingFile,
        compilerOptions,
        ts.sys
      )?.resolvedModule?.resolvedFileName

      if (!result || !isInsideRoot(path.resolve(result))) continue

      let rel = normalizeRel(path.relative(PROJECT_ROOT, result))
      if (rel.endsWith('.d.ts') && !trackedSet.has(rel)) continue

      if (!trackedSet.has(rel)) {
        const withoutExt = rel.replace(/\.[^.]+$/, '')
        const candidates = [
          withoutExt + '.ts',
          withoutExt + '.tsx',
          withoutExt + '.js',
          withoutExt + '.jsx',
          withoutExt + '/index.ts',
          withoutExt + '/index.tsx',
          withoutExt + '/index.js',
          withoutExt + '/index.jsx'
        ]
        rel = candidates.find((candidate) => trackedSet.has(candidate)) || rel
      }

      if (trackedSet.has(rel) && rel !== relativePath) {
        resolved.push(rel)
      }
    } catch {
      // An unresolved module should not block the deterministic lightweight index.
    }
  }

  return [...new Set(resolved)]
}

let refreshTail = Promise.resolve()
export async function refreshContextIndex(args = {}) {
  const task = refreshTail.then(() => refreshContextIndexExclusively(args))
  refreshTail = task.catch(() => {})
  return task
}

async function refreshContextIndexExclusively(args = {}) {
  const force = Boolean(args.force)
  const now = Date.now()
  const { options: compilerOptions, signature: compilerSignature } = loadCompilerOptions()

  if (
    !force &&
    !args.validate &&
    memoryIndex &&
    memoryIndex.compilerSignature === compilerSignature &&
    now - memoryLoadedAt < INDEX_TTL_MS
  ) {
    return {
      ...memoryIndex.summary,
      cache: 'memory-hit'
    }
  }

  const oldIndex = memoryIndex || (await readStoredIndex()) || {
    version: INDEX_VERSION,
    root: PROJECT_ROOT,
    files: {}
  }

  const tracked = await trackedSourceFiles()
  const trackedSet = new Set(tracked)
  const resolutionInputs = await Promise.all(
    ['tsconfig.json', 'tsconfig.node.json', 'tsconfig.web.json', 'package-lock.json'].map(async file => {
      try { return [file, hashBytes(await readFile(path.join(PROJECT_ROOT, file)))] }
      catch (error) {
        if (error.code === 'ENOENT') return [file, null]
        throw error
      }
    })
  )
  const resolutionKey = hashBytes(JSON.stringify([ts.version, tracked, resolutionInputs]))
  const resolutionUnchanged = oldIndex.resolutionKey === resolutionKey
  const compilerConfigChanged = oldIndex.compilerSignature !== compilerSignature
  const nextFiles = {}

  let reused = 0
  let hashed = 0
  let parsed = 0
  let skipped = 0
  let totalBytes = 0

  for (const relativePath of tracked) {
    const absolutePath = path.join(PROJECT_ROOT, relativePath)
    let stat
    try {
      stat = await lstat(absolutePath)
    } catch {
      skipped += 1
      continue
    }

    if (!stat.isFile() || stat.isSymbolicLink()) {
      skipped += 1
      continue
    }

    totalBytes += stat.size
    const previous = oldIndex.files?.[relativePath]

    if (
      !force &&
      previous &&
      previous.size === stat.size &&
      previous.mtimeMs === stat.mtimeMs &&
      previous.ctimeMs === stat.ctimeMs &&
      Array.isArray(previous.symbols) &&
      Array.isArray(previous.resolvedImports)
    ) {
      nextFiles[relativePath] = previous
      reused += 1
      continue
    }

    if (stat.size > MAX_SOURCE_BYTES) {
      nextFiles[relativePath] = {
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        ctimeMs: stat.ctimeMs,
        sha256: null,
        symbols: [],
        imports: [],
        resolvedImports: [],
        skipped: 'file-too-large'
      }
      skipped += 1
      continue
    }

    const bytes = await readFile(absolutePath)
    hashed += 1
    const text = bytes.toString('utf8')
    const parsedSource = parseSource(relativePath, text)
    parsed += 1

    nextFiles[relativePath] = {
      size: stat.size,
      mtimeMs: stat.mtimeMs,
      ctimeMs: stat.ctimeMs,
      sha256: hashBytes(bytes),
      symbols: parsedSource.symbols,
      imports: parsedSource.imports,
      resolvedImports: []
    }
  }

  for (const relativePath of Object.keys(nextFiles)) {
    const entry = nextFiles[relativePath]
    if (entry.skipped) continue

    const old = oldIndex.files?.[relativePath]
    if (
      !force &&
      !compilerConfigChanged &&
      old &&
      resolutionUnchanged &&
      old.size === entry.size &&
      old.mtimeMs === entry.mtimeMs &&
      old.ctimeMs === entry.ctimeMs &&
      Array.isArray(old.resolvedImports)
    ) {
      entry.resolvedImports = old.resolvedImports.filter((file) => trackedSet.has(file))
      continue
    }

    entry.resolvedImports = await resolveImports(
      relativePath,
      entry.imports,
      trackedSet,
      compilerOptions
    )
  }

  const deleted = Object.keys(oldIndex.files || {}).filter(
    (file) => !trackedSet.has(file)
  ).length

  const summary = {
    version: INDEX_VERSION,
    root: PROJECT_ROOT,
    worktree: args.worktree || PROJECT_ROOT,
    indexedSha: args.headSha || oldIndex.indexedSha || null,
    files: Object.keys(nextFiles).length,
    sourceBytes: totalBytes,
    reused,
    hashed,
    parsed,
    deleted,
    skipped,
    compilerConfigChanged,
    generatedAt: new Date().toISOString(),
    cachePath: indexPath()
  }

  const nextIndex = {
    version: INDEX_VERSION,
    resolutionKey,
    root: PROJECT_ROOT,
    worktree: summary.worktree,
    indexedSha: summary.indexedSha,
    compilerSignature,
    generatedAt: summary.generatedAt,
    files: nextFiles,
    summary
  }

  await atomicJsonWrite(indexPath(), nextIndex)
  memoryIndex = nextIndex
  // Start the warm-memory TTL only after the potentially slow full index
  // build and durable write have completed. Otherwise a cold build slower
  // than INDEX_TTL_MS immediately expires the freshly generated index.
  memoryLoadedAt = Date.now()

  return {
    ...summary,
    cache: oldIndex.generatedAt ? 'incremental-refresh' : 'cold-build'
  }
}

async function getIndex(args = {}) {
  await refreshContextIndex(args)
  return memoryIndex
}

function buildGraph(index) {
  const files = Object.keys(index.files)
  const outgoing = new Map()
  const incoming = new Map()

  for (const file of files) {
    outgoing.set(file, new Set())
    incoming.set(file, new Set())
  }

  for (const [file, entry] of Object.entries(index.files)) {
    for (const dependency of entry.resolvedImports || []) {
      if (!outgoing.has(dependency)) continue
      outgoing.get(file).add(dependency)
      incoming.get(dependency).add(file)
    }
  }

  return { outgoing, incoming }
}

function pageRank(files, outgoing, personalization, iterations = 24, damping = 0.85) {
  const n = files.length
  if (!n) return new Map()

  let rank = new Map(files.map((file) => [file, 1 / n]))
  const pTotal = [...personalization.values()].reduce((a, b) => a + b, 0) || n
  const p = new Map(
    files.map((file) => [file, (personalization.get(file) || 1) / pTotal])
  )

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const next = new Map(files.map((file) => [file, (1 - damping) * p.get(file)]))
    let dangling = 0

    for (const file of files) {
      const targets = outgoing.get(file) || new Set()
      if (!targets.size) {
        dangling += rank.get(file) || 0
        continue
      }
      const share = damping * (rank.get(file) || 0) / targets.size
      for (const target of targets) {
        next.set(target, (next.get(target) || 0) + share)
      }
    }

    if (dangling) {
      for (const file of files) {
        next.set(
          file,
          (next.get(file) || 0) + damping * dangling * p.get(file)
        )
      }
    }

    rank = next
  }

  return rank
}

function fileSearchBoost(file, entry, queryTerms, focusSet) {
  let boost = 1
  if (focusSet.has(file)) boost += 40

  const lowerPath = file.toLowerCase()
  const symbolNames = (entry.symbols || []).map(
    (symbol) => String(symbol.name).toLowerCase()
  )

  for (const term of queryTerms) {
    if (!term) continue
    if (lowerPath.includes(term)) boost += 15

    const exact = symbolNames.some((name) => name === term)
    const partial = !exact && symbolNames.some((name) => name.includes(term))
    if (exact) boost += 30
    else if (partial) boost += 8
  }

  if (/^(?:src|tools)\//i.test(file)) boost += 1
  if (TEST_PATH_RE.test(file)) boost *= 0.7
  return boost
}

function renderFileMap(file, entry, queryTerms = []) {
  const symbols = entry.symbols || []
  const rankedSymbols = symbols
    .map((symbol, index) => {
      const name = String(symbol.name).toLowerCase()
      let score = symbol.parent ? 1 : 10
      for (const term of queryTerms) {
        if (name === term) score += 100
        else if (name.includes(term)) score += 25
      }
      return { symbol, score, index }
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, 24)
    .map((item) => item.symbol)

  const lines = [file]
  for (const symbol of rankedSymbols) {
    const indent = symbol.parent ? '    ' : '  '
    const prefix = symbol.parent ? symbol.parent + '.' : ''
    lines.push(
      indent +
        symbol.kind +
        ' ' +
        prefix +
        symbol.name +
        ' @L' +
        symbol.startLine +
        '-L' +
        symbol.endLine
    )
  }

  if (!rankedSymbols.length) lines.push('  [no indexed symbols]')
  if (symbols.length > rankedSymbols.length) {
    lines.push('  [...' + (symbols.length - rankedSymbols.length) + ' more symbols]')
  }
  return lines.join('\n')
}

export async function repoMap(args = {}) {
  const index = await getIndex()
  const files = Object.keys(index.files)
  const { outgoing } = buildGraph(index)

  const focusSet = new Set(
    (Array.isArray(args.focusPaths) ? args.focusPaths : [])
      .map(normalizeRel)
      .filter((file) => index.files[file])
  )

  const rawQuery = [
    String(args.query || ''),
    ...(Array.isArray(args.mentionedIdents) ? args.mentionedIdents : [])
  ].join(' ')

  const queryTerms = [...new Set(
    rawQuery
      .toLowerCase()
      .split(/[^a-z0-9_$.-]+/)
      .map((item) => item.trim())
      .filter((item) => item.length >= 2)
  )].slice(0, 40)

  const personalization = new Map()
  for (const file of files) {
    personalization.set(
      file,
      fileSearchBoost(file, index.files[file], queryTerms, focusSet)
    )
  }

  const ranks = pageRank(files, outgoing, personalization)
  const scored = files
    .map((file) => ({
      file,
      score:
        (ranks.get(file) || 0) *
        fileSearchBoost(file, index.files[file], queryTerms, focusSet)
    }))
    .sort((a, b) => b.score - a.score || a.file.localeCompare(b.file))

  const tokenBudget = Math.min(
    12_000,
    Math.max(200, Number(args.tokenBudget ?? 1200))
  )
  const header = '# Dev Host repo map\n'
  let text = header
  const selected = []

  for (const item of scored) {
    const block =
      '\n' +
      renderFileMap(item.file, index.files[item.file], queryTerms) +
      '\n'
    if (estimateTokens(text + block) > tokenBudget) continue
    text += block
    selected.push({
      file: item.file,
      score: Number(item.score.toFixed(8))
    })
    if (selected.length >= 100) break
  }

  return {
    backend: 'context-index-v1',
    tokenBudget,
    estimatedTokens: estimateTokens(text),
    queryTerms,
    filesConsidered: files.length,
    selected,
    map: text.trimEnd()
  }
}

function parseDiffHunks(diffText) {
  const hunks = []
  for (const line of String(diffText).split(/\r?\n/)) {
    const match = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/)
    if (!match) continue
    hunks.push({
      oldStart: Number(match[1]),
      oldCount: Number(match[2] ?? 1),
      newStart: Number(match[3]),
      newCount: Number(match[4] ?? 1)
    })
  }
  return hunks
}

function intersects(symbol, start, count) {
  if (count === 0) return false
  const end = start + count - 1
  return symbol.startLine <= end && symbol.endLine >= start
}

async function gitShowText(ref, relativePath) {
  const result = await runCaptured('git', ['show', ref + ':' + relativePath], {
    maxBuffer: MAX_COMMAND_OUTPUT
  })
  return result.exitCode === 0 ? result.stdout : null
}

export async function changedSymbols(args = {}) {
  const index = await getIndex({ force: Boolean(args.forceIndex) })
  const base = safeGitRef(args.base || 'HEAD~1', 'base')
  const target = safeGitRef(args.target || 'HEAD', 'target')

  const names = await runCaptured('git', [
    'diff',
    '--name-only',
    '--diff-filter=ACDMRT',
    base,
    target,
    '--'
  ])
  if (names.exitCode !== 0) {
    throw new Error('git diff failed: ' + clip(names.stderr, 4000))
  }

  const files = names.stdout
    .split(/\r?\n/)
    .map(normalizeRel)
    .filter(Boolean)
    .filter(isSourcePath)

  const changes = []

  for (const file of files.slice(0, 500)) {
    const diff = await runCaptured('git', [
      'diff',
      '--unified=0',
      '--no-ext-diff',
      base,
      target,
      '--',
      file
    ])

    const hunks = parseDiffHunks(diff.stdout)
    const currentSymbols = index.files[file]?.symbols || []
    const oldText = await gitShowText(base, file)
    const oldSymbols = oldText === null ? [] : parseSource(file, oldText).symbols

    const touchedCurrent = currentSymbols.filter((symbol) =>
      hunks.some((hunk) => intersects(symbol, hunk.newStart, hunk.newCount))
    )
    const touchedOld = oldSymbols.filter((symbol) =>
      hunks.some((hunk) => intersects(symbol, hunk.oldStart, hunk.oldCount))
    )

    const byKey = new Map()
    for (const symbol of touchedOld) {
      byKey.set(
        symbol.kind + ':' + (symbol.parent || '') + ':' + symbol.name,
        { ...symbol, change: 'removed-or-modified' }
      )
    }
    for (const symbol of touchedCurrent) {
      const key = symbol.kind + ':' + (symbol.parent || '') + ':' + symbol.name
      byKey.set(key, {
        ...symbol,
        change: byKey.has(key) ? 'modified' : 'added-or-modified'
      })
    }

    changes.push({
      file,
      hunks,
      symbols: [...byKey.values()]
    })
  }

  return {
    backend: 'git-diff+context-index-v1',
    base,
    target,
    files: changes,
    changedFiles: changes.length,
    changedSymbols: changes.reduce((sum, item) => sum + item.symbols.length, 0)
  }
}

function filesForSymbol(index, symbolName) {
  const exact = []
  const partial = []
  const target = String(symbolName || '').toLowerCase()

  for (const [file, entry] of Object.entries(index.files)) {
    for (const symbol of entry.symbols || []) {
      const name = String(symbol.name).toLowerCase()
      if (name === target) exact.push({ file, symbol })
      else if (name.includes(target)) partial.push({ file, symbol })
    }
  }

  return exact.length ? exact : partial.slice(0, 20)
}

export async function findSymbols(args = {}) {
  const index = await getIndex()
  if (!index || !Object.keys(index.files || {}).length) return null

  const target = String(args.query || '').trim().toLowerCase()
  if (!target) throw new Error('query is required')
  const scope = normalizeRel(args.scope || 'src').replace(/\/$/u, '')
  const scopeForCompare = process.platform === 'win32' ? scope.toLowerCase() : scope
  const kind = args.kind ? String(args.kind).toLowerCase() : null
  const exact = []
  const prefix = []
  const partial = []

  for (const [file, entry] of Object.entries(index.files)) {
    const normalizedFile = normalizeRel(file)
    const fileForCompare = process.platform === 'win32'
      ? normalizedFile.toLowerCase()
      : normalizedFile
    if (scopeForCompare && fileForCompare !== scopeForCompare && !fileForCompare.startsWith(scopeForCompare + '/')) continue
    for (const symbol of entry.symbols || []) {
      if (kind && String(symbol.kind).toLowerCase() !== kind) continue
      const name = String(symbol.name).toLowerCase()
      const match = {
        name: symbol.name,
        path: file,
        line: symbol.startLine,
        endLine: symbol.endLine,
        kind: symbol.kind,
        container: symbol.parent || null
      }
      if (name === target) exact.push(match)
      else if (name.startsWith(target)) prefix.push(match)
      else if (name.includes(target)) partial.push(match)
    }
  }

  const matches = exact.length ? exact : prefix.length ? prefix : partial
  matches.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line)
  const maxMatches = Math.min(100, Math.max(1, Number(args.maxMatches ?? 40)))
  return matches.slice(0, maxMatches)
}

function reverseReachable(seedFiles, incoming, maxDepth) {
  const seen = new Map(seedFiles.map((file) => [file, 0]))
  const queue = [...seedFiles]

  while (queue.length) {
    const current = queue.shift()
    const depth = seen.get(current)
    if (depth >= maxDepth) continue

    for (const parent of incoming.get(current) || []) {
      if (seen.has(parent)) continue
      seen.set(parent, depth + 1)
      queue.push(parent)
    }
  }

  return seen
}

function forwardReachable(seedFiles, outgoing, maxDepth) {
  const seen = new Map(seedFiles.map((file) => [file, 0]))
  const queue = [...seedFiles]

  while (queue.length) {
    const current = queue.shift()
    const depth = seen.get(current)
    if (depth >= maxDepth) continue

    for (const child of outgoing.get(current) || []) {
      if (seen.has(child)) continue
      seen.set(child, depth + 1)
      queue.push(child)
    }
  }

  return seen
}

function relatedTestsFromGraph(index, seedFiles, incoming) {
  const tests = new Map()

  for (const seed of seedFiles) {
    const baseName = path.basename(seed).replace(/\.[^.]+$/, '').toLowerCase()

    for (const [file] of incoming) {
      if (!TEST_PATH_RE.test(file)) continue
      const entry = index.files[file]
      if ((entry.resolvedImports || []).includes(seed)) {
        tests.set(file, 'imports target')
      } else if (path.basename(file).toLowerCase().includes(baseName)) {
        tests.set(file, 'matching basename')
      }
    }
  }

  return [...tests.entries()]
    .map(([file, reason]) => ({ file, reason }))
    .sort((a, b) => a.file.localeCompare(b.file))
}

export async function relatedTests(args = {}) {
  const index = await getIndex()
  const { incoming } = buildGraph(index)

  let seeds = []
  if (args.path) {
    const rel = normalizeRel(args.path)
    if (!index.files[rel]) throw new Error('Indexed source path not found: ' + rel)
    seeds = [rel]
  } else if (args.symbol) {
    seeds = [...new Set(filesForSymbol(index, args.symbol).map((item) => item.file))]
  } else {
    throw new Error('path or symbol is required')
  }

  const directImporters = new Map()
  for (const seed of seeds) {
    for (const importer of incoming.get(seed) || []) {
      directImporters.set(importer, 1)
    }
  }

  let tests = relatedTestsFromGraph(index, seeds, directImporters)

  let backend = 'context-index-v1'
  if (args.symbol) {
    const rg = await runCaptured('rg', [
      '-l',
      '--fixed-strings',
      '--glob',
      '*.{ts,tsx,js,jsx,mjs,cjs}',
      '--',
      String(args.symbol),
      '.'
    ])
    if (rg.exitCode === 127 && /ENOENT/u.test(rg.stderr)) {
      const needle = String(args.symbol)
      const mentions = await Promise.all(Object.keys(index.files).map(async file => {
        try {
          return (await readFile(await resolveProjectPath(file), 'utf8')).includes(needle) ? file : null
        } catch (error) {
          if (error?.code === 'ENOENT') return null
          throw error
        }
      }))
      const seen = new Map(tests.map((item) => [item.file, item.reason]))
      for (const file of mentions) {
        if (file && TEST_PATH_RE.test(file)) seen.set(file, seen.get(file) || 'mentions symbol')
      }
      tests = [...seen.entries()]
        .map(([file, reason]) => ({ file, reason }))
        .sort((a, b) => a.file.localeCompare(b.file))
    } else if (rg.exitCode !== 0 && rg.exitCode !== 1) {
      throw new Error(
        'rg related-test search failed: ' +
          clip(rg.stderr || rg.stdout, 2000)
      )
    }

    if (rg.exitCode === 0 || rg.exitCode === 1) {
      backend = 'context-index-v1+rg'
      const seen = new Map(tests.map((item) => [item.file, item.reason]))
      for (const raw of rg.stdout.split(/\r?\n/)) {
        const file = normalizeRel(raw)
        if (TEST_PATH_RE.test(file) && index.files[file]) {
          seen.set(file, seen.get(file) || 'mentions symbol')
        }
      }
      tests = [...seen.entries()]
        .map(([file, reason]) => ({ file, reason }))
        .sort((a, b) => a.file.localeCompare(b.file))
    }
  }

  return {
    backend,
    seeds,
    tests: tests.slice(0, 100)
  }
}

export async function impactContext(args = {}) {
  const index = await getIndex()
  const { outgoing, incoming } = buildGraph(index)
  const maxDepth = Math.min(4, Math.max(1, Number(args.depth ?? 2)))

  let seeds = []
  let symbolMatches = []

  if (args.path) {
    const rel = normalizeRel(args.path)
    if (!index.files[rel]) throw new Error('Indexed source path not found: ' + rel)
    seeds = [rel]
  } else if (args.symbol) {
    symbolMatches = filesForSymbol(index, args.symbol)
    seeds = [...new Set(symbolMatches.map((item) => item.file))]
    if (!seeds.length) throw new Error('Indexed symbol not found: ' + args.symbol)
  } else {
    throw new Error('path or symbol is required')
  }

  const dependents = reverseReachable(seeds, incoming, maxDepth)
  const dependencies = forwardReachable(seeds, outgoing, maxDepth)
  const tests = await relatedTests(
    args.path ? { path: args.path } : { symbol: args.symbol }
  )

  const focusPaths = [
    ...seeds,
    ...[...dependents.entries()]
      .filter(([, depth]) => depth > 0)
      .sort((a, b) => a[1] - b[1])
      .map(([file]) => file)
      .slice(0, 20),
    ...tests.tests.map((item) => item.file).slice(0, 20)
  ]

  const map = await repoMap({
    query: String(args.query || args.symbol || args.path || ''),
    mentionedIdents: args.symbol ? [String(args.symbol)] : [],
    focusPaths,
    tokenBudget: Number(args.tokenBudget ?? 1800)
  })

  return {
    backend: 'context-index-v1',
    seeds,
    symbolMatches,
    dependencies: [...dependencies.entries()]
      .filter(([, depth]) => depth > 0)
      .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
      .map(([file, depth]) => ({ file, depth }))
      .slice(0, 100),
    dependents: [...dependents.entries()]
      .filter(([, depth]) => depth > 0)
      .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
      .map(([file, depth]) => ({ file, depth }))
      .slice(0, 100),
    relatedTests: tests.tests,
    repoMap: map
  }
}

// Complete graph view for test selection; presentation limits must never drop tests.
export async function qualificationImpact(args = {}) {
  const index = await getIndex({ validate: true })
  const { incoming } = buildGraph(index)
  const requested = [...new Set((args.paths || []).map(normalizeRel))]
  const seeds = requested.filter(file => index.files[file])
  const missing = requested.filter(file => !index.files[file])
  const reached = reverseReachable(seeds, incoming, Object.keys(index.files).length)
  const files = [...reached.keys()].sort()
  const isTest = file => /\.(?:test|spec)\.[cm]?[jt]sx?$/iu.test(file)
  const byPath = Object.fromEntries(seeds.map(seed => [seed,
    [...reverseReachable([seed], incoming, Object.keys(index.files).length).keys()]
      .filter(isTest).sort()]))
  return {
    backend: 'context-index-v1',
    files,
    tests: files.filter(isTest),
    byPath,
    missing,
    incomplete: Object.values(index.files).some(entry => entry.skipped)
  }
}

export async function structuralSearch(args = {}) {
  const pattern = args.pattern ? String(args.pattern) : ''
  const kind = args.kind ? String(args.kind) : ''
  if (!pattern && !kind) throw new Error('pattern or kind is required')
  if (pattern && kind) throw new Error('Use either pattern or kind, not both')
  if (pattern.length > 2000 || kind.length > 200) {
    throw new Error('structural search query is too long')
  }

  const scope = normalizeRel(args.scope || 'src')
  const absoluteScope = await resolveProjectPath(scope)
  const language = String(args.language || 'ts')
  if (!['ts', 'tsx', 'js', 'jsx'].includes(language)) {
    throw new Error('language must be one of ts, tsx, js, jsx')
  }

  const queryArgs = pattern
    ? ['--pattern', pattern]
    : ['--kind', kind]

  const result = await runNpmTool(
    'ast-grep',
    [
      'run',
      ...queryArgs,
      '--lang',
      language,
      '--json=compact',
      absoluteScope
    ],
    { timeout: 30_000, maxBuffer: MAX_COMMAND_OUTPUT }
  )

  if (result.exitCode !== 0 && result.exitCode !== 1) {
    if (result.exitCode === 127 || /Cannot find module/u.test(result.stderr)) {
      throw new Error('ast-grep is required for structural_search but is unavailable')
    }
    throw new Error('ast-grep failed: ' + clip(result.stderr, 4000))
  }

  let matches = []
  if (result.stdout.trim()) {
    try {
      matches = JSON.parse(result.stdout)
    } catch {
      throw new Error('ast-grep returned invalid JSON')
    }
  }

  const maxMatches = Math.min(200, Math.max(1, Number(args.maxMatches ?? 50)))
  const compactMatches = Array.isArray(matches)
    ? matches.slice(0, maxMatches).map((match) => {
        const rawFile = String(match.file || match.path || '')
        let file = rawFile
        if (rawFile && path.isAbsolute(rawFile) && isInsideRoot(path.resolve(rawFile))) {
          file = normalizeRel(path.relative(PROJECT_ROOT, rawFile))
        }
        return {
          file,
          range: match.range || null,
          language: match.language || language,
          text: clip(match.text || '', 1200),
          metaVariables: match.metaVariables || undefined
        }
      })
    : []

  return {
    backend: 'ast-grep',
    queryType: pattern ? 'pattern' : 'kind',
    query: pattern || kind,
    language,
    scope,
    totalMatches: Array.isArray(matches) ? matches.length : 0,
    matches: compactMatches
  }
}

export async function buildContextPack(args = {}) {
  const index = await getIndex()
  const rawPaths = Array.isArray(args.paths) ? args.paths : []
  if (!rawPaths.length) throw new Error('paths must contain at least one indexed file')
  if (rawPaths.length > 40) throw new Error('paths is limited to 40 files')

  const paths = []
  for (const rawPath of rawPaths) {
    const rel = normalizeRel(rawPath)
    if (!index.files[rel]) throw new Error('Indexed source path not found: ' + rel)
    await resolveProjectPath(rel)
    paths.push(rel)
  }

  const uniquePaths = [...new Set(paths)]
  const tokenBudget = Math.min(
    30_000,
    Math.max(500, Number(args.tokenBudget ?? 8_000))
  )

  const style = String(args.style || 'markdown')
  if (!['markdown', 'xml', 'json', 'plain'].includes(style)) {
    throw new Error('style must be markdown, xml, json, or plain')
  }

  if (
    uniquePaths.some(
      (file) => /[,{}*?!\[\]]/.test(file)
    )
  ) {
    throw new Error(
      'Context-pack paths with glob metacharacters are not supported'
    )
  }

  const commandArgs = [
    '--stdout',
    '--style',
    style,
    // Repomix --token-budget is a hard failure threshold, not truncation.
    // Budgeting is applied after successful bounded capture below.
    '--include',
    uniquePaths.join(','),
    '--no-directory-structure',
    '--no-file-summary'
  ]
  if (args.compress !== false) commandArgs.push('--compress')
  if (args.lineNumbers) commandArgs.push('--output-show-line-numbers')

  const result = await runNpmTool(
    'repomix',
    commandArgs,
    { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 }
  )

  if (result.exitCode !== 0) {
    throw new Error(
      'Repomix context pack failed: ' +
        clip(result.stderr || result.stdout, 4000)
    )
  }

  // Repomix's CLI token budget fails instead of making a smaller pack.
  // Return a bounded, explicitly partial text preview when it does not fit.
  // Do not claim exact tokenizer accounting or original-source completeness.
  const originalPack = result.stdout
  const fullBytes = Buffer.byteLength(originalPack, 'utf8')
  const truncated = estimateTokens(originalPack) > tokenBudget
  if (truncated && (style === 'json' || style === 'xml')) {
    throw new Error(
      'Repomix structured pack exceeds the requested context budget; ' +
      'narrow paths or request markdown/plain for a marked partial preview'
    )
  }
  const notice = '[OMOI_CONTEXT_PACK_PARTIAL: original Repomix output exceeds ' +
    'the approximate requested budget. Later content is omitted. ' +
    'Use read_range or narrower paths for exact source.]\n'
  let preview = originalPack
  if (truncated) {
    const bound = Math.max(0, tokenBudget * 3 - notice.length)
    let end = Math.min(originalPack.length, bound)
    // Avoid breaking a UTF-16 surrogate pair at the preview boundary.
    if (end > 0 && end < originalPack.length) {
      const ch = originalPack.charCodeAt(end - 1)
      if (ch >= 0xD800 && ch <= 0xDBFF) end -= 1
    }
    preview = originalPack.slice(0, end)
  }
  const pack = truncated ? notice + preview : originalPack
  const includedOriginalBytes = Buffer.byteLength(preview, 'utf8')
  return {
    backend: 'repomix',
    files: uniquePaths,
    compress: args.compress !== false,
    tokenBudget,
    estimatedTokens: estimateTokens(pack),
    tokenCountVerified: false,
    upstreamCompleteness: 'UNKNOWN',
    complete: !truncated,
    truncated,
    hasMore: truncated,
    fullBytes,
    includedOriginalBytes,
    omittedBytes: fullBytes - includedOriginalBytes,
    pack
  }
}


export async function contextBundle(args = {}) {
  const totalBudget = Math.min(
    20_000,
    Math.max(1_200, Number(args.tokenBudget ?? 4_000))
  )
  const query = String(args.query || args.symbol || args.path || '')
  const mapBudget = Math.min(
    2_000,
    Math.max(500, Math.floor(totalBudget * 0.3))
  )

  let impact = null
  if (args.symbol || args.path) {
    impact = await impactContext({
      symbol: args.symbol,
      path: args.path,
      query,
      depth: Math.min(3, Math.max(1, Number(args.depth ?? 2))),
      tokenBudget: mapBudget
    })
  }

  const focusPaths = impact
    ? [
        ...impact.seeds,
        ...impact.dependents
          .filter((item) => item.depth <= 1)
          .map((item) => item.file),
        ...impact.relatedTests.map((item) => item.file)
      ]
    : []

  const map = impact?.repoMap || await repoMap({
    query,
    mentionedIdents: args.symbol ? [String(args.symbol)] : [],
    focusPaths,
    tokenBudget: mapBudget
  })

  const candidates = [
    ...(impact?.seeds || []),
    ...(impact?.relatedTests || []).map((item) => item.file),
    ...(impact?.dependencies || [])
      .filter((item) => item.depth <= 1)
      .map((item) => item.file),
    ...(impact?.dependents || [])
      .filter((item) => item.depth <= 1)
      .map((item) => item.file),
    ...map.selected.map((item) => item.file)
  ]

  const maxFiles = Math.min(12, Math.max(1, Number(args.maxFiles ?? 6)))
  const uniqueCandidates = [...new Set(candidates)].slice(0, maxFiles)
  const packBudget = Math.max(500, totalBudget - map.estimatedTokens - 300)

  let pack = null
  let packError = null
  for (let count = uniqueCandidates.length; count >= 1; count -= 1) {
    try {
      pack = await buildContextPack({
        paths: uniqueCandidates.slice(0, count),
        compress: args.compress !== false,
        tokenBudget: packBudget,
        style: 'markdown'
      })
      packError = null
      break
    } catch (error) {
      packError = String(error?.message || error)
    }
  }

  let changed = null
  if (args.changedBase) {
    changed = await changedSymbols({
      base: String(args.changedBase),
      target: String(args.changedTarget || 'HEAD')
    })
  }

  return {
    backend: 'context-engine-v1',
    query,
    totalBudget,
    repoMap: map,
    impact,
    changed,
    contextPack: pack,
    contextPackError: pack ? null : packError,
    selectedFiles: pack?.files || uniqueCandidates
  }
}

export async function contextIndexStatus() {
  const index = await getIndex()
  return {
    ...index.summary,
    cache: 'ready',
    features: [
      'incremental tracked-file metadata',
      'typescript symbol/import extraction',
      'dependency graph',
      'repo map ranking',
      'changed-symbol mapping',
      'impact graph',
      'related-test discovery',
      'ast-grep structural search',
      'Repomix scoped packs'
    ]
  }
}

export { PROJECT_ROOT, INDEX_VERSION, indexPath, parseSource }
