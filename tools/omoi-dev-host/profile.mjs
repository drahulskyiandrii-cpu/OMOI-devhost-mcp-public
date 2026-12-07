import { resolveStateDirectory } from './state-directory.mjs'
import path from 'node:path'
import { readFile as readFileDefault } from 'node:fs/promises'

export const DEFAULT_TOOL_PROFILE = 'advanced'
export const DEFAULT_TOOL_NAMES = Object.freeze([
  'project_state',
  'exact_search',
  'read_ranges',
  'read_range',
  'capability',
  'find_symbol',
  'related_tests',
  'git_diff',
  'impact_context',
  'list_targets'
])
const DEFAULT_LIMITS = Object.freeze({
  maxFiles: 10_000,
  maxFileBytes: 2_097_152,
  maxDocBytes: 524_288,
  maxResults: 200
})

function profileError(message, cause) {
  const error = new Error(`Invalid Dev Host profile: ${message}`, { cause })
  error.code = 'PROFILE_INVALID'
  return error
}

function normalizeWindowsPath(value, base, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw profileError(`${label} must be a non-empty path`)
  }
  const input = value.trim()
  const isDriveOrUncPath = /^[A-Za-z]:[\\/]/u.test(input) || /^\\\\/u.test(input)
  if (path.posix.isAbsolute(input) && !isDriveOrUncPath) {
    const result = path.posix.normalize(input)
    return result.replace(/\/+$/u, '') || '/'
  }
  if (process.platform !== 'win32' && path.win32.isAbsolute(input)) {
    const result = path.win32.normalize(input)
    return result.replace(/[\\/]+$/u, '') || path.win32.parse(result).root
  }
  const resolver = path.posix.isAbsolute(base)
    ? path.posix
    : process.platform === 'win32'
      ? path.win32
      : path
  const result = resolver.normalize(resolver.resolve(base, input))
  return result.replace(/[\\/]+$/u, '') || resolver.parse(result).root
}

function isWithinWindows(candidate, root) {
  const child = path.win32.resolve(candidate).toLowerCase()
  const parent = path.win32.resolve(root).replace(/[\\/]+$/u, '').toLowerCase()
  return child === parent || child.startsWith(parent + '\\')
}

function validateId(value, label) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u.test(value)) {
    throw profileError(`${label} must be a short alphanumeric id`)
  }
  return value
}

function validatePositiveInteger(value, label, fallback) {
  if (value === undefined) return fallback
  if (!Number.isSafeInteger(value) || value < 1) {
    throw profileError(`${label} must be a positive integer`)
  }
  return value
}

function validateStringArray(value, label, fallback = []) {
  if (value === undefined) return [...fallback]
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
    throw profileError(`${label} must be an array of strings`)
  }
  return [...value]
}

function stateDirectory(env) {
  return resolveStateDirectory(env)
}

export function resolveToolProfile(env = process.env) {
  const selected = env.OMOI_DEV_HOST_PROFILE ?? DEFAULT_TOOL_PROFILE
  if (selected !== 'default' && selected !== 'advanced') {
    throw profileError('OMOI_DEV_HOST_PROFILE must be default or advanced')
  }
  return selected
}

async function readProfileFile(file, readFile) {
  try {
    const text = await readFile(file, 'utf8')
    return JSON.parse(String(text))
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    if (error instanceof SyntaxError) throw profileError(`cannot parse ${file}: ${error.message}`, error)
    throw error
  }
}

function validateProfile(raw, { env, cwd, profileFileFound = false }) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw profileError('root must be a JSON object')
  }
  if (raw.version !== 1) throw profileError('version must be 1')
  if (raw.followCwd !== undefined && typeof raw.followCwd !== 'boolean') {
    throw profileError('followCwd must be a boolean')
  }
  if (!Array.isArray(raw.projects) || raw.projects.length === 0) {
    throw profileError('projects must contain at least one project')
  }

  const projects = raw.projects.map((item, index) => {
    const label = `projects[${index}]`
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw profileError(`${label} must be an object`)
    }
    const id = validateId(item.id, `${label}.id`)
    const root = normalizeWindowsPath(item.root, cwd, `${label}.root`)
    if (item.mainBranch !== undefined && typeof item.mainBranch !== 'string') {
      throw profileError(`${label}.mainBranch must be a string`)
    }
    if (item.worktrees !== undefined && !['auto', 'disabled'].includes(item.worktrees)) {
      throw profileError(`${label}.worktrees must be auto or disabled`)
    }
    const normalized = {
      ...item,
      id,
      root,
      mainBranch: item.mainBranch ?? 'main',
      worktrees: item.worktrees ?? 'auto',
      maxWorkers: validatePositiveInteger(item.maxWorkers, `${label}.maxWorkers`, 3),
      include: validateStringArray(item.include, `${label}.include`, ['**/*']),
      exclude: validateStringArray(item.exclude, `${label}.exclude`, [
        '**/node_modules/**', '**/.env*', '**/*.pem'
      ])
    }
    return normalized
  })
  if (new Set(projects.map(project => project.id)).size !== projects.length) {
    throw profileError('project ids must be unique')
  }

  const defaultProject = validateId(raw.defaultProject, 'defaultProject')
  if (!projects.some(project => project.id === defaultProject)) {
    throw profileError(`defaultProject ${defaultProject} does not match a project id`)
  }

  const docRootsRaw = raw.docRoots ?? []
  if (!Array.isArray(docRootsRaw)) throw profileError('docRoots must be an array')
  const appData = env.APPDATA ? normalizeWindowsPath(env.APPDATA, cwd, 'APPDATA') : null
  const docRoots = docRootsRaw.map((item, index) => {
    const label = `docRoots[${index}]`
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw profileError(`${label} must be an object`)
    }
    const id = validateId(item.id, `${label}.id`)
    if (
      typeof item.path !== 'string' ||
      (!path.win32.isAbsolute(item.path) && !path.posix.isAbsolute(item.path))
    ) {
      throw profileError(`${label}.path must be an absolute path`)
    }
    const docPath = normalizeWindowsPath(item.path, cwd, `${label}.path`)
    const parts = docPath.split(/[\\/]+/u).map(part => part.toLowerCase())
    if (
      (appData && isWithinWindows(docPath, appData)) ||
      parts.includes('.ssh') ||
      parts.includes('.gnupg')
    ) {
      throw profileError(`${label}.path points inside a protected secret directory`)
    }
    if (item.git !== undefined && typeof item.git !== 'boolean') {
      throw profileError(`${label}.git must be a boolean`)
    }
    return { ...item, id, path: docPath, git: item.git ?? false }
  })
  if (new Set(docRoots.map(root => root.id)).size !== docRoots.length) {
    throw profileError('docRoots ids must be unique')
  }

  const autoSyncRaw = raw.autoSync ?? {}
  if (!autoSyncRaw || typeof autoSyncRaw !== 'object' || Array.isArray(autoSyncRaw)) {
    throw profileError('autoSync must be an object')
  }
  for (const key of ['enabled', 'fetch', 'ffMain', 'clearStaleLock']) {
    if (autoSyncRaw[key] !== undefined && typeof autoSyncRaw[key] !== 'boolean') {
      throw profileError(`autoSync.${key} must be a boolean`)
    }
  }
  const autoSync = {
    enabled: false,
    intervalSec: 60,
    fetch: true,
    ffMain: true,
    clearStaleLock: true,
    ...autoSyncRaw
  }
  autoSync.intervalSec = validatePositiveInteger(autoSync.intervalSec, 'autoSync.intervalSec', 60)

  const limitsRaw = raw.limits ?? {}
  if (!limitsRaw || typeof limitsRaw !== 'object' || Array.isArray(limitsRaw)) {
    throw profileError('limits must be an object')
  }
  const limits = Object.fromEntries(Object.entries(DEFAULT_LIMITS).map(([key, fallback]) => [
    key,
    validatePositiveInteger(limitsRaw[key], `limits.${key}`, fallback)
  ]))

  const envRoot = env.OMOI_PROJECT_ROOT
  const envBranch = env.OMOI_PROJECT_BRANCH
  const defaultIndex = projects.findIndex(project => project.id === defaultProject)
  if (envRoot || envBranch !== undefined) {
    const selected = { ...projects[defaultIndex] }
    if (envRoot) selected.root = normalizeWindowsPath(envRoot, cwd, 'OMOI_PROJECT_ROOT')
    if (envBranch !== undefined) selected.mainBranch = envBranch
    projects[defaultIndex] = selected
  }
  if (env.OMOI_DEVHOST_AUTOSYNC === '0') autoSync.enabled = false

  return {
    ...raw,
    version: 1,
    toolProfile: resolveToolProfile(env),
    followCwd: env.OMOI_DEVHOST_FOLLOW_CWD === '1' || (raw.followCwd ?? profileFileFound),
    projects,
    defaultProject,
    docRoots,
    autoSync,
    limits
  }
}

export async function loadProfile({
  env = process.env,
  cwd = process.cwd(),
  readFile = readFileDefault
} = {}) {
  const windowsCwd = process.platform === 'win32' && !path.posix.isAbsolute(cwd)
  const pathApi = windowsCwd ? path.win32 : process.platform === 'win32' ? path.posix : path
  const resolver = pathApi
  const join = pathApi.join
  const currentCwd = resolver.resolve(cwd)
  const fallbackRoot = normalizeWindowsPath(env.OMOI_PROJECT_ROOT || cwd, currentCwd, 'OMOI_PROJECT_ROOT')
  const explicitFile = env.OMOI_DEVHOST_PROFILE
    ? normalizeWindowsPath(env.OMOI_DEVHOST_PROFILE, currentCwd, 'OMOI_DEVHOST_PROFILE')
    : null
  const candidates = [
    explicitFile,
    join(stateDirectory(env), 'profile.json'),
    join(currentCwd, '.devhost.json'),
    join(fallbackRoot, '.devhost.json')
  ].filter((value, index, all) => value && all.indexOf(value) === index)

  for (const file of candidates) {
    const raw = await readProfileFile(file, readFile)
    if (raw !== null) return validateProfile(raw, { env, cwd: currentCwd, profileFileFound: true })
  }

  return validateProfile({
    version: 1,
    projects: [{ id: 'default', root: fallbackRoot }],
    defaultProject: 'default',
    docRoots: []
  }, { env, cwd: currentCwd })
}
