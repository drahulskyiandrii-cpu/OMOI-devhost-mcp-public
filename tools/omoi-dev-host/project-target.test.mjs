import assert from 'node:assert/strict'
import { mkdtemp, mkdir, realpath, rm, symlink } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

const projectTargetUrl = new URL('./project-target.mjs', import.meta.url).href

test('importing project-target does not mutate process.env', () => {
  const script = `
    delete process.env.GIT_OPTIONAL_LOCKS
    const before = JSON.stringify(Object.entries(process.env))
    await import(${JSON.stringify(projectTargetUrl)})
    const after = JSON.stringify(Object.entries(process.env))
    if (before !== after) {
      console.error('process.env changed during import')
      process.exitCode = 1
    }
  `
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8',
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '1' }
  })

  assert.equal(result.status, 0, result.stderr || result.stdout)
})

test('resolveProjectRoot defaults to the current working directory', () => {
  const script = `
    const { resolveProjectRoot } = await import(${JSON.stringify(projectTargetUrl)})
    console.log(await resolveProjectRoot())
  `
  const env = { ...process.env }
  delete env.OMOI_PROJECT_ROOT
  delete env.OMOI_PROJECT_BRANCH
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8',
    cwd: process.cwd(),
    env
  })

  assert.equal(result.status, 0, result.stderr || result.stdout)
  assert.equal(result.stdout.trim(), process.cwd())
})

test('resolveProjectRoot canonicalizes configured worktree paths', async () => {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'devhost-project-target-'))
  const projectRoot = path.join(tempRoot, 'project')
  const aliasRoot = path.join(tempRoot, 'project-alias')
  await mkdir(projectRoot)
  try {
    await symlink(projectRoot, aliasRoot, process.platform === 'win32' ? 'junction' : 'dir')
    const { resolveProjectRoot } = await import('./project-target.mjs')

    assert.equal(
      await resolveProjectRoot({ configuredRoot: aliasRoot }),
      await realpath(projectRoot)
    )
  } finally {
    await rm(tempRoot, { recursive: true, force: true })
  }
})
