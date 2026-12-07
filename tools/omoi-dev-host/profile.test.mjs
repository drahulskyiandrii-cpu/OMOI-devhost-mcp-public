import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { DEFAULT_TOOL_NAMES, loadProfile, resolveToolProfile } from './profile.mjs'
import { indexPathForRoot } from './context-engine.mjs'

const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'devhost-devhost-profile-'))
const stateDir = path.join(tempRoot, 'state')
const projectRoot = path.join(tempRoot, 'project')
await mkdir(projectRoot)

test.after(async () => rm(tempRoot, { recursive: true, force: true }))

test('loadProfile returns an environment-backed default profile when no file exists', async () => {
  const profile = await loadProfile({
    env: { OMOI_DEV_HOST_STATE_DIR: stateDir, OMOI_PROJECT_ROOT: projectRoot, OMOI_PROJECT_BRANCH: 'feature/a' },
    cwd: projectRoot
  })

  assert.equal(profile.projects[0].root, path.resolve(projectRoot))
  assert.equal(profile.projects[0].mainBranch, 'feature/a')
  assert.equal(profile.defaultProject, profile.projects[0].id)
  assert.deepEqual(profile.docRoots, [])
  assert.equal(profile.followCwd, false)
  assert.equal(profile.toolProfile, 'advanced')
})

test('loadProfile uses the supplied working directory when no project root is configured', async () => {
  const profile = await loadProfile({
    env: { OMOI_DEV_HOST_STATE_DIR: stateDir },
    cwd: projectRoot
  })

  assert.equal(profile.projects[0].root, path.resolve(projectRoot))
})

test('loadProfile preserves POSIX roots even when they are also slash-rooted Windows paths', async () => {
  const posixRoot = '/tmp/devhost-profile-posix-root'
  const profile = await loadProfile({
    env: { OMOI_DEV_HOST_STATE_DIR: '/tmp/devhost-profile-state' },
    cwd: posixRoot
  })

  assert.equal(profile.projects[0].root, posixRoot)
})

test('tool profiles default to advanced and accept only default or advanced', () => {
  assert.equal(resolveToolProfile({}), 'advanced')
  assert.equal(resolveToolProfile({ OMOI_DEV_HOST_PROFILE: 'default' }), 'default')
  assert.equal(resolveToolProfile({ OMOI_DEV_HOST_PROFILE: 'advanced' }), 'advanced')
  assert.deepEqual(DEFAULT_TOOL_NAMES, [
    'project_state', 'exact_search', 'read_ranges', 'read_range', 'capability', 'find_symbol',
    'related_tests', 'git_diff', 'impact_context', 'list_targets'
  ])
  assert.equal(DEFAULT_TOOL_NAMES.length, 10)
  assert.throws(
    () => resolveToolProfile({ OMOI_DEV_HOST_PROFILE: 'unknown' }),
    error => error.code === 'PROFILE_INVALID' && /OMOI_DEV_HOST_PROFILE/u.test(error.message)
  )
})

test('loadProfile validates followCwd and enables it for a profile file unless explicitly disabled', async () => {
  const profileFile = path.join(tempRoot, 'follow-cwd-profile.json')
  const base = {
    version: 1,
    projects: [{ id: 'sample', root: projectRoot }],
    defaultProject: 'sample',
    docRoots: []
  }
  await writeFile(profileFile, JSON.stringify(base))
  const configured = await loadProfile({
    env: { OMOI_DEVHOST_PROFILE: profileFile },
    cwd: projectRoot
  })
  assert.equal(configured.followCwd, true)

  await writeFile(profileFile, JSON.stringify({ ...base, followCwd: false }))
  const disabled = await loadProfile({
    env: { OMOI_DEVHOST_PROFILE: profileFile },
    cwd: projectRoot
  })
  assert.equal(disabled.followCwd, false)

  await writeFile(profileFile, JSON.stringify({ ...base, followCwd: 'yes' }))
  await assert.rejects(
    loadProfile({ env: { OMOI_DEVHOST_PROFILE: profileFile }, cwd: projectRoot }),
    error => error.code === 'PROFILE_INVALID' && /followCwd/u.test(error.message)
  )
})

test('loadProfile loads the first existing profile file and applies environment overrides', async () => {
  const profileFile = path.join(tempRoot, 'custom-profile.json')
  await writeFile(profileFile, JSON.stringify({
    version: 1,
    projects: [{ id: 'sample', root: projectRoot, mainBranch: 'main' }],
    defaultProject: 'sample',
    docRoots: [],
    autoSync: { enabled: true },
    limits: { maxFiles: 50 }
  }))
  const profile = await loadProfile({
    env: { OMOI_DEVHOST_PROFILE: profileFile, OMOI_PROJECT_ROOT: path.join(tempRoot, 'override'), OMOI_PROJECT_BRANCH: 'work', OMOI_DEVHOST_AUTOSYNC: '0' },
    cwd: projectRoot
  })

  assert.equal(profile.projects[0].root, path.resolve(tempRoot, 'override'))
  assert.equal(profile.projects[0].mainBranch, 'work')
  assert.equal(profile.autoSync.enabled, false)
  assert.equal(profile.limits.maxFiles, 50)
})

test('loadProfile rejects invalid schemas and protected document roots with PROFILE_INVALID', async () => {
  const invalidFile = path.join(tempRoot, 'invalid-profile.json')
  await writeFile(invalidFile, JSON.stringify({ version: 2, projects: [], defaultProject: 'missing' }))
  await assert.rejects(
    loadProfile({ env: { OMOI_DEVHOST_PROFILE: invalidFile }, cwd: projectRoot }),
    error => error.code === 'PROFILE_INVALID' && /version|project/u.test(error.message)
  )

  const protectedFile = path.join(tempRoot, 'protected-profile.json')
  await writeFile(protectedFile, JSON.stringify({
    version: 1,
    projects: [{ id: 'sample', root: projectRoot }],
    defaultProject: 'sample',
    docRoots: [{ id: 'private', path: 'C:\\Users\\example-user\\.ssh' }]
  }))
  await assert.rejects(
    loadProfile({ env: { OMOI_DEVHOST_PROFILE: protectedFile }, cwd: projectRoot }),
    error => error.code === 'PROFILE_INVALID' && /docRoots/u.test(error.message)
  )
})

test('indexPathForRoot preserves the default filename and hashes other normalized roots', async () => {
  const previous = process.env.OMOI_DEV_HOST_STATE_DIR
  process.env.OMOI_DEV_HOST_STATE_DIR = stateDir
  try {
    const defaultRoot = 'C:\\work\\default-project'
    const otherRoot = 'C:\\work\\worktrees\\Feature'
    const normalized = path.win32.resolve(otherRoot).replaceAll('\\', '/').toLowerCase()
    const { createHash } = await import('node:crypto')
    const suffix = createHash('sha256').update(normalized).digest('hex').slice(0, 12)
    assert.equal(path.basename(indexPathForRoot(defaultRoot, 'c:/work/default-project')), 'context-index-v1.json')
    assert.equal(path.basename(indexPathForRoot(otherRoot, defaultRoot)), `context-index-v1-${suffix}.json`)
  } finally {
    if (previous === undefined) delete process.env.OMOI_DEV_HOST_STATE_DIR
    else process.env.OMOI_DEV_HOST_STATE_DIR = previous
  }
})

test('indexPathForRoot compares Windows roots case-insensitively on every host', async () => {
  const previous = process.env.OMOI_DEV_HOST_STATE_DIR
  process.env.OMOI_DEV_HOST_STATE_DIR = stateDir
  try {
    assert.equal(
      path.basename(indexPathForRoot('C:\\work\\default-project', 'c:/work/default-project')),
      'context-index-v1.json'
    )
  } finally {
    if (previous === undefined) delete process.env.OMOI_DEV_HOST_STATE_DIR
    else process.env.OMOI_DEV_HOST_STATE_DIR = previous
  }
})
