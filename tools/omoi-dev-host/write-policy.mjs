import { resolveStateDirectory } from './state-directory.mjs'
import { createHash, randomBytes } from 'node:crypto'
import { execFile } from 'node:child_process'
import {
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  unlink,
  writeFile
} from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const PROJECT_ROOT = path.resolve(process.env.OMOI_PROJECT_ROOT || process.cwd())
const MAX_CONTENT_BYTES = 2 * 1024 * 1024
const MAX_DIFF_CHARS = 128 * 1024
const PROPOSAL_TTL_MS = 30 * 60 * 1000
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000
const BLOCKED_SEGMENTS = new Set(['.git', 'node_modules', 'dist', 'out'])
const SENSITIVE_BASENAME =
  /^(?:\.env(?:\..*)?|\.npmrc|\.yarnrc|\.pypirc|\.netrc|credentials(?:\..*)?|secrets?(?:\..*)?|id_(?:rsa|dsa|ecdsa|ed25519)(?:\..*)?|.*\.(?:pem|key|pfx|p12|kdbx))$/i
const WINDOWS_DEVICE_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i

function stateDir() {
  return resolveStateDirectory()
}

function proposalsDir() {
  return path.join(stateDir(), 'write-proposals')
}

function proposalDir(id) {
  return path.join(proposalsDir(), id)
}

function metadataPath(id) {
  return path.join(proposalDir(id), 'meta.json')
}

function basePath(id) {
  return path.join(proposalDir(id), 'base.bin')
}

function proposedPath(id) {
  return path.join(proposalDir(id), 'proposed.bin')
}

function diffPath(id) {
  return path.join(proposalDir(id), 'diff.patch')
}

function digest(value) {
  return createHash('sha256').update(value).digest('hex')
}

function normalizeForCompare(value) {
  return process.platform === 'win32' ? value.toLowerCase() : value
}

function isWithinRoot(candidate) {
  const root = normalizeForCompare(PROJECT_ROOT)
  const value = normalizeForCompare(candidate)
  return value === root || value.startsWith(root + path.sep)
}

function writeError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function safeId(id) {
  const value = String(id || '')
  if (!/^[0-9a-f]{32}$/.test(value)) {
    throw writeError('WRITE_INVALID_PROPOSAL', 'Invalid write proposal id')
  }
  return value
}

function validateRelativePath(relativePath) {
  const value = String(relativePath || '')
  if (!value) throw writeError('WRITE_PATH_BLOCKED', 'path is required')
  if (value.length > 1000) throw writeError('WRITE_PATH_BLOCKED', 'path is too long')
  if (
    path.isAbsolute(value) ||
    path.win32.isAbsolute(value) ||
    path.posix.isAbsolute(value)
  ) {
    throw writeError('WRITE_PATH_BLOCKED', 'Absolute paths are not accepted')
  }
  if (process.platform === 'win32' && value.includes(':')) {
    throw writeError(
      'WRITE_PATH_BLOCKED',
      'Windows alternate data streams are not accepted'
    )
  }

  const rawSegments = value.split(/[\\/]+/)
  if (rawSegments.some((segment) => segment === '..' || segment === '.')) {
    throw writeError(
      'WRITE_PATH_BLOCKED',
      'Relative traversal segments are not accepted'
    )
  }

  const segments = rawSegments.filter(Boolean).map((segment) => segment.toLowerCase())
  if (segments.some((segment) => BLOCKED_SEGMENTS.has(segment))) {
    throw writeError(
      'WRITE_PATH_BLOCKED',
      'Managed/build directories are not writable through PROJECT_WRITE'
    )
  }

  const normalizedSlash = value.replaceAll('\\', '/').toLowerCase()
  if (
    normalizedSlash.startsWith('.serena/cache/') ||
    normalizedSlash.startsWith('.serena/logs/')
  ) {
    throw writeError(
      'WRITE_PATH_BLOCKED',
      'Serena runtime cache/log directories are not writable through PROJECT_WRITE'
    )
  }

  const basename = path.basename(value)
  if (basename !== basename.trimEnd()) {
    throw writeError('WRITE_PATH_BLOCKED', 'Trailing spaces are not accepted')
  }
  if (basename.endsWith('.')) {
    throw writeError('WRITE_PATH_BLOCKED', 'Trailing dots are not accepted')
  }
  if (SENSITIVE_BASENAME.test(basename)) {
    throw writeError(
      'WRITE_PATH_BLOCKED',
      'Sensitive key/environment files are blocked from PROJECT_WRITE'
    )
  }
  if (process.platform === 'win32' && WINDOWS_DEVICE_NAME.test(basename)) {
    throw writeError('WRITE_PATH_BLOCKED', 'Windows device names are not accepted')
  }

  const candidate = path.resolve(PROJECT_ROOT, value)
  if (!isWithinRoot(candidate)) {
    throw writeError('WRITE_PATH_BLOCKED', 'Path escapes approved project root')
  }
  return { requested: value, candidate }
}

async function resolveWritableTarget(relativePath) {
  const validated = validateRelativePath(relativePath)

  try {
    const info = await lstat(validated.candidate)
    if (info.isSymbolicLink() || !info.isFile()) {
      throw writeError('WRITE_PATH_BLOCKED', 'PROJECT_WRITE accepts regular files only')
    }
    const canonical = await realpath(validated.candidate)
    if (!isWithinRoot(canonical)) {
      throw writeError(
        'WRITE_PATH_BLOCKED',
        'Canonical file path escapes approved project root'
      )
    }
    return { ...validated, canonical, exists: true }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }

  const canonicalParent = await realpath(path.dirname(validated.candidate))
  if (!isWithinRoot(canonicalParent)) {
    throw writeError(
      'WRITE_PATH_BLOCKED',
      'Canonical parent path escapes approved project root'
    )
  }
  const parentInfo = await lstat(canonicalParent)
  if (!parentInfo.isDirectory()) {
    throw writeError('WRITE_PATH_BLOCKED', 'Write target parent is not a directory')
  }

  return {
    ...validated,
    canonical: path.join(canonicalParent, path.basename(validated.candidate)),
    exists: false
  }
}

function ensureUtf8Text(bytes, label) {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw writeError('WRITE_BINARY_BLOCKED', label + ' is not valid UTF-8 text')
  }
  if (bytes.includes(0)) {
    throw writeError('WRITE_BINARY_BLOCKED', label + ' contains NUL bytes')
  }
}

async function snapshotTarget(relativePath) {
  const resolved = await resolveWritableTarget(relativePath)
  if (!resolved.exists) {
    return { resolved, exists: false, bytes: Buffer.alloc(0), sha256: null }
  }

  const bytes = await readFile(resolved.canonical)
  ensureUtf8Text(bytes, 'Existing project file')
  return { resolved, exists: true, bytes, sha256: digest(bytes) }
}

async function atomicWrite(target, bytes, proposalId) {
  const tempPath = path.join(
    path.dirname(target),
  '.' + path.basename(target) + '.devhost-' + proposalId + '.tmp'
  )
  let handle

  try {
    handle = await open(tempPath, 'wx', 0o600)
    await handle.writeFile(bytes)
    await handle.sync()
    await handle.close()
    handle = null
    await rename(tempPath, target)
  } catch (error) {
    if (handle) await handle.close().catch(() => {})
    await rm(tempPath, { force: true }).catch(() => {})
    throw error
  }
}

async function writeJsonAtomic(target, value) {
  await mkdir(path.dirname(target), { recursive: true })
  const temp = target + '.tmp-' + randomBytes(6).toString('hex')
  await writeFile(temp, JSON.stringify(value, null, 2) + '\n', {
    encoding: 'utf8',
    mode: 0o600
  })
  await rename(temp, target)
}

async function readMeta(id) {
  const proposalId = safeId(id)
  try {
    return JSON.parse(await readFile(metadataPath(proposalId), 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw writeError('WRITE_PROPOSAL_NOT_FOUND', 'Write proposal not found')
    }
    throw error
  }
}

function isExpired(meta) {
  return Date.now() > Date.parse(meta.expiresAt)
}

async function gitTextDiff(base, proposed, relativePath, baseExists) {
  let stdout = ''
  try {
    const result = await execFileAsync(
      'git',
      [
        'diff',
        '--no-index',
        '--no-ext-diff',
        '--text',
        '--unified=3',
        '--',
        base,
        proposed
      ],
      {
        cwd: PROJECT_ROOT,
        windowsHide: true,
        maxBuffer: MAX_DIFF_CHARS * 4,
        env: { ...process.env, NO_COLOR: '1' }
      }
    )
    stdout = result.stdout || ''
  } catch (error) {
    if (Number(error?.code) !== 1) {
      throw writeError(
        'WRITE_DIFF_FAILED',
        String(error?.stderr || error?.message || error).slice(0, 4000)
      )
    }
    stdout = String(error.stdout || '')
  }

  const rel = relativePath.replaceAll('\\', '/')
  const lines = stdout.split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].startsWith('diff --git ')) {
      lines[index] = 'diff --git a/' + rel + ' b/' + rel
    } else if (lines[index].startsWith('--- ')) {
      lines[index] = baseExists ? '--- a/' + rel : '--- /dev/null'
    } else if (lines[index].startsWith('+++ ')) {
      lines[index] = '+++ b/' + rel
    }
  }

  const fullDiff = lines.join('\n')
  return {
    diff:
      fullDiff.length > MAX_DIFF_CHARS
        ? fullDiff.slice(0, MAX_DIFF_CHARS) + '\n...[diff truncated]'
        : fullDiff,
    truncated: fullDiff.length > MAX_DIFF_CHARS
  }
}

function diffStats(diff) {
  let additions = 0
  let deletions = 0
  for (const line of String(diff).split(/\r?\n/)) {
    if (line.startsWith('+') && !line.startsWith('+++')) additions += 1
    if (line.startsWith('-') && !line.startsWith('---')) deletions += 1
  }
  return { additions, deletions }
}

async function cleanupOldProposals() {
  let entries
  try {
    entries = await readdir(proposalsDir(), { withFileTypes: true })
  } catch (error) {
    if (error?.code === 'ENOENT') return
    throw error
  }

  const cutoff = Date.now() - RETENTION_MS
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^[0-9a-f]{32}$/.test(entry.name)) continue
    try {
      const meta = await readMeta(entry.name)
      if (Date.parse(meta.createdAt) < cutoff) {
        await rm(proposalDir(entry.name), { recursive: true, force: true })
      }
    } catch {
      // Preserve malformed local evidence for manual inspection.
    }
  }
}

export async function prepareProjectWrite(args) {
  await cleanupOldProposals()

  const relativePath = String(args?.path || '')
  const content = args?.content
  if (typeof content !== 'string') {
    throw writeError('WRITE_INVALID_CONTENT', 'content must be a UTF-8 text string')
  }

  const proposedBytes = Buffer.from(content, 'utf8')
  if (proposedBytes.length > MAX_CONTENT_BYTES) {
    throw writeError(
      'WRITE_CONTENT_TOO_LARGE',
      'PROJECT_WRITE content is limited to 2 MiB per file'
    )
  }

  const base = await snapshotTarget(relativePath)
  const expected = args?.expectedBaseSha256
  if (
    expected !== undefined &&
    expected !== null &&
    String(expected) !== String(base.sha256)
  ) {
    throw writeError(
      'WRITE_BASE_CHANGED',
      'expectedBaseSha256 does not match the current project file'
    )
  }

  if (Buffer.compare(base.bytes, proposedBytes) === 0) {
    throw writeError(
      'WRITE_NO_CHANGE',
      'Proposed content is identical to the current project file'
    )
  }

  const id = randomBytes(16).toString('hex')
  await mkdir(proposalsDir(), { recursive: true, mode: 0o700 })
  const dir = proposalDir(id)
  await mkdir(dir, { recursive: false, mode: 0o700 })
  await writeFile(basePath(id), base.bytes, { mode: 0o600 })
  await writeFile(proposedPath(id), proposedBytes, { mode: 0o600 })

  const projectPath = path.relative(PROJECT_ROOT, base.resolved.canonical)
  const diffInfo = await gitTextDiff(
    basePath(id),
    proposedPath(id),
    projectPath,
    base.exists
  )
  await writeFile(diffPath(id), diffInfo.diff, { encoding: 'utf8', mode: 0o600 })

  const now = new Date()
  const meta = {
    version: 1,
    id,
    status: 'pending',
    policy: 'approval-required',
    path: projectPath,
    operation: base.exists ? 'update' : 'create',
    baseExists: base.exists,
    baseSha256: base.sha256,
    proposedSha256: digest(proposedBytes),
    baseBytes: base.bytes.length,
    proposedBytes: proposedBytes.length,
    diffTruncated: diffInfo.truncated,
    diffStats: diffStats(diffInfo.diff),
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + PROPOSAL_TTL_MS).toISOString(),
    approvedAt: null,
    approvedBy: null,
    appliedAt: null,
    rolledBackAt: null,
    rejectedAt: null
  }
  await writeJsonAtomic(metadataPath(id), meta)

  return { ...meta, approvalRequired: true, diff: diffInfo.diff }
}

export async function approveProposalLocal(id) {
  const meta = await readMeta(id)
  if (isExpired(meta)) {
    throw writeError('WRITE_PROPOSAL_EXPIRED', 'Write proposal has expired')
  }
  if (meta.status !== 'pending') {
    throw writeError(
      'WRITE_INVALID_STATE',
      'Only pending proposals can be approved'
    )
  }

  meta.status = 'approved'
  meta.approvedAt = new Date().toISOString()
  meta.approvedBy = 'local-cli'
  await writeJsonAtomic(metadataPath(meta.id), meta)
  return meta
}

export async function rejectProposalLocal(id) {
  const meta = await readMeta(id)
  if (!['pending', 'approved'].includes(meta.status)) {
    throw writeError(
      'WRITE_INVALID_STATE',
      'Only pending or approved proposals can be rejected'
    )
  }

  meta.status = 'rejected'
  meta.rejectedAt = new Date().toISOString()
  await writeJsonAtomic(metadataPath(meta.id), meta)
  return meta
}

export async function applyProjectWrite(args) {
  const id = safeId(args?.proposalId)
  const meta = await readMeta(id)

  if (isExpired(meta)) {
    throw writeError('WRITE_PROPOSAL_EXPIRED', 'Write proposal has expired')
  }
  if (
    meta.status !== 'approved' ||
    !meta.approvedAt ||
    meta.approvedBy !== 'local-cli'
  ) {
    throw writeError(
      'WRITE_APPROVAL_REQUIRED',
      'Local approval is required before PROJECT_WRITE can modify source'
    )
  }

  const current = await snapshotTarget(meta.path)
  if (
    current.exists !== meta.baseExists ||
    String(current.sha256) !== String(meta.baseSha256)
  ) {
    throw writeError(
      'WRITE_BASE_CHANGED',
      'Project file changed after proposal creation; prepare a new proposal'
    )
  }

  const proposedBytes = await readFile(proposedPath(id))
  if (digest(proposedBytes) !== meta.proposedSha256) {
    throw writeError(
      'WRITE_PROPOSAL_TAMPERED',
      'Stored proposal content hash does not match proposal metadata'
    )
  }
  ensureUtf8Text(proposedBytes, 'Proposed project file')

  await atomicWrite(current.resolved.canonical, proposedBytes, id)
  const after = await snapshotTarget(meta.path)
  if (!after.exists || after.sha256 !== meta.proposedSha256) {
    throw writeError(
      'WRITE_VERIFY_FAILED',
      'Atomic write completed but post-write hash verification failed'
    )
  }

  meta.status = 'applied'
  meta.appliedAt = new Date().toISOString()
  meta.appliedSha256 = after.sha256
  await writeJsonAtomic(metadataPath(id), meta)

  return {
    ...meta,
    rollbackAvailable: true,
    diff: await readFile(diffPath(id), 'utf8')
  }
}

export async function rollbackProjectWrite(args) {
  const id = safeId(args?.proposalId)
  const meta = await readMeta(id)

  if (meta.status === 'rolled_back') {
    return { ...meta, rollbackAvailable: false }
  }
  if (meta.status !== 'applied') {
    throw writeError(
      'WRITE_INVALID_STATE',
      'Only applied proposals can be rolled back'
    )
  }

  const current = await snapshotTarget(meta.path)
  if (!current.exists || current.sha256 !== meta.proposedSha256) {
    throw writeError(
      'WRITE_ROLLBACK_CONFLICT',
      'Current project file no longer matches the applied proposal; rollback would overwrite newer changes'
    )
  }

  if (meta.baseExists) {
    const original = await readFile(basePath(id))
    if (digest(original) !== meta.baseSha256) {
      throw writeError(
        'WRITE_PROPOSAL_TAMPERED',
        'Stored rollback content hash does not match proposal metadata'
      )
    }
    await atomicWrite(current.resolved.canonical, original, id + '-rollback')
  } else {
    await unlink(current.resolved.canonical)
  }

  const after = await snapshotTarget(meta.path)
  if (
    meta.baseExists &&
    (!after.exists || after.sha256 !== meta.baseSha256)
  ) {
    throw writeError('WRITE_VERIFY_FAILED', 'Rollback hash verification failed')
  }
  if (!meta.baseExists && after.exists) {
    throw writeError(
      'WRITE_VERIFY_FAILED',
      'Rollback failed to remove the file created by the proposal'
    )
  }

  meta.status = 'rolled_back'
  meta.rolledBackAt = new Date().toISOString()
  await writeJsonAtomic(metadataPath(id), meta)
  return { ...meta, rollbackAvailable: false }
}

function publicMeta(meta) {
  return {
    id: meta.id,
    status: meta.status,
    policy: meta.policy,
    path: meta.path,
    operation: meta.operation,
    baseExists: meta.baseExists,
    baseSha256: meta.baseSha256,
    proposedSha256: meta.proposedSha256,
    baseBytes: meta.baseBytes,
    proposedBytes: meta.proposedBytes,
    diffStats: meta.diffStats,
    diffTruncated: meta.diffTruncated,
    createdAt: meta.createdAt,
    expiresAt: meta.expiresAt,
    approvedAt: meta.approvedAt,
    approvedBy: meta.approvedBy,
    appliedAt: meta.appliedAt,
    rolledBackAt: meta.rolledBackAt,
    rejectedAt: meta.rejectedAt
  }
}

export async function projectWriteStatus(args = {}) {
  const requestedId = args.proposalId
  if (requestedId) {
    const meta = await readMeta(requestedId)
    return {
      mode: 'approval-required',
      automaticWrites: false,
      proposalTtlMinutes: PROPOSAL_TTL_MS / 60_000,
      proposal: publicMeta(meta),
      diff: await readFile(diffPath(meta.id), 'utf8')
    }
  }

  let entries = []
  try {
    entries = await readdir(proposalsDir(), { withFileTypes: true })
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }

  const proposals = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^[0-9a-f]{32}$/.test(entry.name)) continue
    try {
      proposals.push(publicMeta(await readMeta(entry.name)))
    } catch {
      // Ignore malformed local proposal directories in summary mode.
    }
  }
  proposals.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))

  return {
    mode: 'approval-required',
    automaticWrites: false,
    proposalTtlMinutes: PROPOSAL_TTL_MS / 60_000,
    projectRoot: PROJECT_ROOT,
    pending: proposals.filter(
      (item) => item.status === 'pending' || item.status === 'approved'
    ).length,
    proposals: proposals.slice(0, 20)
  }
}

export { PROJECT_ROOT, MAX_CONTENT_BYTES, PROPOSAL_TTL_MS }
