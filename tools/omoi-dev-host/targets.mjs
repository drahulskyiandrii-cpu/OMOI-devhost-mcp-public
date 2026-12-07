import { execFile } from 'node:child_process'
import { realpath } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { listGitWorktrees } from './project-target.mjs'

const execFileAsync = promisify(execFile)
const STATUS_CACHE_MS = 5_000
const dirtyCache = new Map()

function projectRoot(project) {
  const root = typeof project === 'string' ? project : project?.root
  if (typeof root !== 'string' || !root.trim()) {
    throw new TypeError('project.root is required')
  }
  return path.resolve(root)
}

function comparePath(value) {
  const resolved = path.resolve(value)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function includesTraversal(value) {
  return String(value).split(/[\\/]+/u).includes('..')
}

function targetError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function availableIds(targets) {
  return targets.map(target => target.id).join(', ')
}

async function getDirty(worktreePath) {
  const key = comparePath(worktreePath)
  const cached = dirtyCache.get(key)
  if (cached && Date.now() - cached.at < STATUS_CACHE_MS) return cached.value
  try {
    const { stdout } = await execFileAsync('git', ['status', '--porcelain'], {
      cwd: worktreePath,
      windowsHide: true,
      timeout: 5_000,
      maxBuffer: 1024 * 1024,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', NO_COLOR: '1' }
    })
    const value = Boolean(String(stdout).trim())
    dirtyCache.set(key, { at: Date.now(), value })
    return value
  } catch {
    return null
  }
}

export async function listTargets(project, { listWorktrees = listGitWorktrees } = {}) {
  const root = projectRoot(project)
  const rootCanonical = await realpath(root)
  const worktrees = await listWorktrees(root)
  const targets = []
  for (const item of worktrees) {
    const worktreePath = path.resolve(item.path)
    let canonicalPath
    try {
      canonicalPath = await realpath(worktreePath)
    } catch {
      continue
    }
    const id = path.basename(worktreePath.replace(/[\\/]+$/u, ''))
    const target = {
      id,
      path: canonicalPath,
      branch: item.branch || null,
      head: item.head || null,
      detached: Boolean(item.detached),
      isDefault: comparePath(canonicalPath) === comparePath(rootCanonical),
      dirty: null
    }
    target.dirty = await getDirty(worktreePath)
    targets.push(target)
  }
  return targets
}

async function canonicalTargets(targets) {
  const records = []
  for (const target of targets) {
    if (!target || typeof target.path !== 'string') continue
    try {
      const canonical = await realpath(path.resolve(target.path))
      records.push({ target, canonical, canonicalKey: comparePath(canonical) })
    } catch {
      // A stale entry is not eligible for selection.
    }
  }
  return records
}

function selectorMatches(selector, records) {
  const value = String(selector).trim()
  if (!value || includesTraversal(value)) return []
  if (path.isAbsolute(value) || path.win32.isAbsolute(value)) {
    const normalized = comparePath(path.resolve(value))
    return records.filter(record => record.canonicalKey === normalized)
  }
  return records.filter(({ target }) =>
    target.id === value ||
    path.basename(target.path.replace(/[\\/]+$/u, '')) === value ||
    target.branch === value
  )
}

async function gitValue(cwd, args) {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    windowsHide: true,
    timeout: 5_000,
    maxBuffer: 64 * 1024,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', NO_COLOR: '1' }
  })
  return stdout.trim()
}

async function commonDirectory(cwd) {
  let value = await gitValue(cwd, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
  if (!path.isAbsolute(value) && !path.win32.isAbsolute(value)) value = path.resolve(cwd, value)
  return realpath(value)
}

async function targetFromCwd(cwd, root, records) {
  if (!cwd) return null
  try {
    const [rootCommon, cwdCommon] = await Promise.all([
      commonDirectory(root),
      commonDirectory(cwd)
    ])
    if (comparePath(rootCommon) !== comparePath(cwdCommon)) return null
    const topLevel = await gitValue(cwd, ['rev-parse', '--show-toplevel'])
    const canonicalTop = await realpath(topLevel)
    return records.find(record => record.canonicalKey === comparePath(canonicalTop))?.target ?? null
  } catch {
    return null
  }
}

export async function resolveTarget({ project, selector, cwd, targets } = {}) {
  const root = projectRoot(project)
  const available = targets ?? await listTargets(project)
  const records = await canonicalTargets(available)
  if (selector !== undefined && selector !== null && String(selector).trim()) {
    const matches = selectorMatches(selector, records)
    if (matches.length === 1) return matches[0].target
    if (matches.length > 1) {
      throw targetError('TARGET_AMBIGUOUS', `Target selector is ambiguous; available ids: ${availableIds(available)}`)
    }
    throw targetError('TARGET_NOT_FOUND', `Target not found; available ids: ${availableIds(available)}`)
  }

  const fromCwd = await targetFromCwd(cwd, root, records)
  if (fromCwd) return fromCwd

  const defaults = available.filter(target => target.isDefault)
  if (defaults.length === 1) return defaults[0]
  if (defaults.length > 1) {
    throw targetError('TARGET_AMBIGUOUS', `Default target is ambiguous; available ids: ${availableIds(available)}`)
  }
  throw targetError('TARGET_NOT_FOUND', `Default target not found; available ids: ${availableIds(available)}`)
}
