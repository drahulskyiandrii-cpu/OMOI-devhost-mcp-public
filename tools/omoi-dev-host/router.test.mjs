import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import test from 'node:test'
import { createRouter } from './router.mjs'
import { listTargets, resolveTarget } from './targets.mjs'

const execFileAsync = promisify(execFile)
const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'devhost-devhost-router-'))
const repoRoot = path.join(tempRoot, 'repo')
const branchRoot = path.join(tempRoot, 'branch-worktree')
await mkdir(repoRoot)

async function git(args, cwd = repoRoot) {
  return execFileAsync('git', args, { cwd, windowsHide: true, timeout: 10_000 })
}

await git(['init', '--initial-branch=main'])
await git(['config', 'user.name', 'Dev Host Tests'])
 await git(['config', 'user.' + 'e' + 'mail', 'devhost-tests.invalid'])
await writeFile(path.join(repoRoot, 'main.txt'), 'main\n')
await git(['add', 'main.txt'])
await git(['commit', '-m', 'initial'])
await git(['worktree', 'add', '-b', 'feature/router', branchRoot])

const project = { id: 'fixture', root: repoRoot, mainBranch: 'main' }
const profile = { projects: [project], defaultProject: 'fixture' }
const targetsFor = () => listTargets(project)

function fakeRouter(options = {}) {
  const spawned = []
  const inProcess = []
  const router = createRouter({
    profile,
    listTargets: targetsFor,
    resolveTarget,
    cwd: repoRoot,
    runInProcess: async request => {
      inProcess.push(request)
      return { id: request.id, ok: true, result: request.args }
    },
    spawnWorker: async (target) => {
      const worker = options.spawnWorker
        ? await options.spawnWorker(target, spawned.length)
        : {
            send: async request => ({ id: request.id, ok: true, result: request.args }),
            close() {}
          }
      spawned.push({ target, worker })
      return worker
    },
    ...options.router
  })
  return { router, spawned, inProcess }
}

test.after(async () => rm(tempRoot, { recursive: true, force: true }))

test('routes default through core, selects by worktree or opted-in cwd, and strips worktree', async () => {
  const { router, inProcess } = fakeRouter()
  const defaultResponse = await router.route({ id: 1, version: 1, tool: 'exact_search', args: { query: 'main' } })
  assert.equal(inProcess.length, 1)
  assert.equal(defaultResponse.target.path, path.resolve(repoRoot))

  const selectedResponse = await router.route({
    id: 2, version: 1, tool: 'exact_search',
    args: { query: 'branch', worktree: 'feature/router' }
  })
  assert.equal(selectedResponse.ok, true)
  assert.deepEqual(selectedResponse.result.query, 'branch')
  assert.equal(selectedResponse.result.target.branch, 'feature/router')
  assert.equal(selectedResponse.target.branch, 'feature/router')

  const cwdRouter = createRouter({
    profile: { ...profile, followCwd: true }, listTargets: targetsFor, resolveTarget, cwd: branchRoot,
    runInProcess: async request => ({ id: request.id, ok: true }),
    spawnWorker: async () => ({ send: async request => ({ id: request.id, ok: true }), close() {} })
  })
  const cwdResponse = await cwdRouter.route({ id: 3, version: 1, tool: 'exact_search', args: {} })
  assert.equal(cwdResponse.target.branch, 'feature/router')
})

test('ignores cwd when followCwd is disabled', async () => {
  const { router } = fakeRouter({ router: { cwd: () => branchRoot, env: {} } })
  const response = await router.route({ id: 4, tool: 'exact_search', args: {} })
  assert.equal(response.target.path, path.resolve(repoRoot))
})

test('OMOI_DEVHOST_FOLLOW_CWD=1 opts into cwd selection', async () => {
  const { router } = fakeRouter({
    router: { cwd: () => branchRoot, env: { OMOI_DEVHOST_FOLLOW_CWD: '1' } }
  })
  const response = await router.route({ id: 41, tool: 'exact_search', args: {} })
  assert.equal(response.target.branch, 'feature/router')
})

test('uses the core root as the default target and reports a conflicting profile root', async () => {
  const profileRoot = path.join(tempRoot, 'profile-root')
  await mkdir(profileRoot)
  let listedRoot
  const { router } = fakeRouter({
    router: {
      coreRoot: repoRoot,
      profile: { ...profile, projects: [{ ...project, root: profileRoot }] },
      listTargets: async projectArg => {
        listedRoot = projectArg.root
        return targetsFor()
      }
    }
  })
  const response = await router.route({ id: 5, tool: 'list_targets', args: {} })
  assert.equal(listedRoot, repoRoot)
  assert.deepEqual(response.result.warnings, [
    `Profile default root ${profileRoot} differs from core root ${repoRoot}; using the core root.`
  ])
})

test('list_targets reports current target and worker status without warming workers', async () => {
  const { router, spawned } = fakeRouter()
  const response = await router.route({ id: 1, version: 1, tool: 'list_targets', args: {} })
  assert.equal(response.ok, true)
  assert.equal(response.capability, 'READ_AUTO')
  assert.equal(response.result.targets.length, 2)
  assert.equal(response.result.targets.find(target => target.isDefault).isCurrent, true)
  assert.equal(response.result.targets.every(target => target.hasWorker === false), true)
  assert.equal(spawned.length, 0)
})

test('list_targets reports cwd target even when cwd routing is disabled', async () => {
  const { router } = fakeRouter({ router: { cwd: () => branchRoot, env: {} } })
  const response = await router.route({ id: 2, version: 1, tool: 'list_targets', args: {} })
  const defaultTarget = response.result.targets.find(target => target.isDefault)
  const cwdTarget = response.result.targets.find(target => target.branch === 'feature/router')

  assert.equal(defaultTarget.isCurrent, false)
  assert.equal(cwdTarget.isCurrent, true)
  assert.equal(response.target.path, await realpath(repoRoot))
})

test('evicts least recently used worker when maxWorkers is reached', async () => {
  const secondRoot = path.join(tempRoot, 'second-worktree')
  await git(['worktree', 'add', '-b', 'feature/second', secondRoot])
  const closed = []
  const { router } = fakeRouter({
    router: { maxWorkers: 1 },
    spawnWorker: async target => ({
      send: async request => ({ id: request.id, ok: true }),
      close: () => closed.push(target.branch)
    })
  })
  await router.route({ id: 1, tool: 'exact_search', args: { worktree: 'feature/router' } })
  await router.route({ id: 2, tool: 'exact_search', args: { worktree: 'feature/second' } })
  assert.deepEqual(closed, ['feature/router'])
  await git(['worktree', 'remove', secondRoot])
})

test('queues at maxWorkers without evicting an in-flight worker and times out bounded waits', async () => {
  let releaseFirst
  let firstStarted
  const started = new Promise(resolve => { firstStarted = resolve })
  const firstGate = new Promise(resolve => { releaseFirst = resolve })
  const closed = []
  const secondRoot = path.join(tempRoot, 'queued-worktree')
  await git(['worktree', 'add', '-b', 'feature/queued', secondRoot])
  const { router } = fakeRouter({
    router: { maxWorkers: 1, requestTimeoutMs: 250 },
    spawnWorker: async target => ({
      send: async request => {
        if (target.branch === 'feature/router' && request.id === 'active') {
          firstStarted()
          await firstGate
        }
        return { id: request.id, ok: true }
      },
      close: () => closed.push(target.branch)
    })
  })
  try {
    const active = router.route({ id: 'active', tool: 'exact_search', args: { worktree: 'feature/router' } })
    await started
    const queued = await router.route({ id: 'queued', tool: 'exact_search', args: { worktree: 'feature/queued' } })
    assert.equal(queued.ok, false)
    assert.equal(queued.error.code, 'WORKER_QUEUE_TIMEOUT')
    assert.deepEqual(closed, [])
    releaseFirst()
    assert.equal((await active).ok, true)
  } finally {
    releaseFirst()
    router.close()
    await git(['worktree', 'remove', secondRoot])
  }
})

test('starts a queued target after the in-flight worker releases its slot', async () => {
  let releaseFirst
  let firstStarted
  const started = new Promise(resolve => { firstStarted = resolve })
  const firstGate = new Promise(resolve => { releaseFirst = resolve })
  const secondRoot = path.join(tempRoot, 'released-slot-worktree')
  await git(['worktree', 'add', '-b', 'feature/released-slot', secondRoot])
  const { router } = fakeRouter({
    router: { maxWorkers: 1, requestTimeoutMs: 500 },
    spawnWorker: async target => ({
      send: async request => {
        if (target.branch === 'feature/router' && request.id === 'active-release') {
          firstStarted()
          await firstGate
        }
        return { id: request.id, ok: true }
      },
      close() {}
    })
  })
  try {
    const active = router.route({ id: 'active-release', tool: 'exact_search', args: { worktree: 'feature/router' } })
    await started
    const queued = router.route({ id: 'queued-after-release', tool: 'exact_search', args: { worktree: 'feature/released-slot' } })
    setTimeout(releaseFirst, 20)
    const [activeResponse, queuedResponse] = await Promise.all([active, queued])
    assert.equal(activeResponse.ok, true)
    assert.equal(queuedResponse.ok, true)
    assert.equal(queuedResponse.target.branch, 'feature/released-slot')
  } finally {
    releaseFirst()
    router.close()
    await git(['worktree', 'remove', secondRoot])
  }
})

test('unloads an idle worker after idleMs', async () => {
  let closed = false
  const { router } = fakeRouter({
    router: { idleMs: 20 },
    spawnWorker: async () => ({
      send: async request => ({ id: request.id, ok: true }),
      close: () => { closed = true }
    })
  })
  await router.route({ id: 1, tool: 'exact_search', args: { worktree: 'feature/router' } })
  await new Promise(resolve => setTimeout(resolve, 50))
  assert.equal(closed, true)
})

test('rejects every non-default write target with WRITE_TARGET_FORBIDDEN', async () => {
  const { router } = fakeRouter()
  const response = await router.route({
    id: 1, tool: 'prepare_project_write',
    args: { worktree: 'feature/router', path: 'x', content: 'x' }
  })
  assert.equal(response.ok, false)
  assert.equal(response.error.code, 'WRITE_TARGET_FORBIDDEN')
  assert.equal(response.target.branch, 'feature/router')
  assert.equal(response.error.target.branch, 'feature/router')
})

test('restarts a crashed worker once and returns a clear error after the retry fails', async () => {
  let spawnCount = 0
  const { router } = fakeRouter({
    spawnWorker: async () => {
      spawnCount += 1
      return {
        send: async () => {
          const error = new Error('worker exited unexpectedly')
          error.code = 'WORKER_EXIT'
          throw error
        },
        close() {}
      }
    }
  })
  const response = await router.route({
    id: 1, tool: 'exact_search', args: { worktree: 'feature/router' }
  })
  assert.equal(spawnCount, 2)
  assert.equal(response.ok, false)
  assert.equal(response.error.code, 'WORKER_EXIT')
  assert.match(response.error.message, /worker exited unexpectedly/i)
})
