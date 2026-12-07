import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import test from 'node:test'
import { listTargets, resolveTarget } from './targets.mjs'

const execFileAsync = promisify(execFile)
const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'devhost-devhost-targets-'))
const repoRoot = path.join(tempRoot, 'repo')
const featureRoot = path.join(tempRoot, 'feature-worktree')
await mkdir(repoRoot)

async function git(args, cwd = repoRoot) {
  return execFileAsync('git', args, { cwd, windowsHide: true, timeout: 10_000 })
}

await git(['init', '--initial-branch=main'])
await git(['config', 'user.name', 'Dev Host Tests'])
 await git(['config', 'user.' + 'e' + 'mail', 'devhost-tests.invalid'])
await writeFile(path.join(repoRoot, 'README.md'), 'fixture\n')
await git(['add', 'README.md'])
await git(['commit', '-m', 'initial'])
await git(['worktree', 'add', '-b', 'feature/topic', featureRoot])

const project = { id: 'fixture', root: repoRoot }
test.after(async () => rm(tempRoot, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }))

test('listTargets reports both worktrees with stable ids, branches, heads and default marker', async () => {
  const targets = await listTargets(project)
  assert.equal(targets.length, 2)
  const main = targets.find(target => target.branch === 'main')
  const feature = targets.find(target => target.branch === 'feature/topic')
  assert.ok(main?.isDefault)
  assert.ok(feature)
  assert.equal(feature.id, path.basename(featureRoot))
  assert.match(feature.head, /^[0-9a-f]{40}$/u)
  assert.equal(feature.detached, false)
  assert.equal(typeof feature.dirty, 'boolean')
})

test('resolveTarget accepts branch and worktree folder selectors only from listed targets', async () => {
  const targets = await listTargets(project)
  assert.equal((await resolveTarget({ project, selector: 'feature/topic', targets })).branch, 'feature/topic')
  assert.equal((await resolveTarget({ project, selector: path.basename(featureRoot), targets })).path, await realpath(featureRoot))
  await assert.rejects(
    resolveTarget({ project, selector: path.join(tempRoot, 'not-a-worktree'), targets }),
    error => error.code === 'TARGET_NOT_FOUND' && error.message.includes(path.basename(repoRoot))
  )
})

test('resolveTarget selects cwd inside a listed worktree before falling back to default', async () => {
  const nested = path.join(featureRoot, 'nested')
  await mkdir(nested)
  const targets = await listTargets(project)
  const selected = await resolveTarget({ project, cwd: nested, targets })
  assert.equal(selected.branch, 'feature/topic')
  assert.equal((await resolveTarget({ project, targets })).branch, 'main')
})

test('resolveTarget reports ambiguous selectors and rejects traversal selectors', async () => {
  const targets = await listTargets(project)
  const duplicate = [...targets, { ...targets[0], id: 'duplicate-id' }]
  await assert.rejects(
    resolveTarget({ project, selector: 'main', targets: duplicate }),
    error => error.code === 'TARGET_AMBIGUOUS'
  )
  await assert.rejects(
    resolveTarget({ project, selector: '..\\repo', targets }),
    error => error.code === 'TARGET_NOT_FOUND' && error.message.includes(path.basename(repoRoot))
  )
})

test('resolveTarget refuses a cwd symlink that resolves outside the listed worktree', async t => {
  const outside = path.join(tempRoot, 'outside')
  const link = path.join(tempRoot, 'outside-link')
  await mkdir(outside)
  try {
    await import('node:fs/promises').then(fs => fs.symlink(outside, link, 'junction'))
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) return t.skip('junction creation unavailable')
    throw error
  }
  const targets = await listTargets(project)
  const selected = await resolveTarget({ project, cwd: link, targets })
  assert.equal(selected.branch, 'main')
})
