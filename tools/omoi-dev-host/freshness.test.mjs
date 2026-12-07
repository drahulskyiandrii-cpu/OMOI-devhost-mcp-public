import assert from 'node:assert/strict'
import test from 'node:test'
import path from 'node:path'
import { inspectFreshness } from './freshness.mjs'
import { resolveProjectRoot } from './project-target.mjs'

test('refreshes a stale index before reporting fresh source state', async () => {
  let indexedSha = 'old'
  const freshness = await inspectFreshness({
    root: 'C:/repo/worktree',
    readState: async () => ({ headSha: 'new', branch: 'feature', status: '' }),
    refreshIndex: async ({ headSha }) => { indexedSha = headSha; return { indexedSha } },
    readIndex: async () => ({ indexedSha, worktree: 'C:/repo/worktree' })
  })

  assert.equal(freshness.headSha, 'new')
  assert.equal(freshness.indexedSha, 'new')
  assert.equal(freshness.stale, false)
  assert.equal(freshness.worktree, 'C:/repo/worktree')
})

test('rechecks git state when HEAD changes during refresh', async () => {
  let headSha = 'before'
  let indexedSha = null
  let refreshes = 0
  const freshness = await inspectFreshness({
    root: '/repo',
    readState: async () => ({ headSha, branch: 'main', status: '' }),
    refreshIndex: async ({ headSha: requestedSha }) => {
      refreshes += 1
      indexedSha = requestedSha
      if (refreshes === 1) headSha = 'after'
      return { indexedSha }
    },
    readIndex: async () => ({ indexedSha, worktree: '/repo' })
  })

  assert.equal(refreshes, 2)
  assert.equal(freshness.headSha, 'after')
  assert.equal(freshness.indexedSha, 'after')
  assert.equal(freshness.stale, false)
})

test('marks freshness stale when git keeps moving during bounded retries', async () => {
  let head = 0
  const freshness = await inspectFreshness({
    root: '/repo',
    attempts: 2,
    readState: async () => ({ headSha: String(head++), branch: 'main', status: '' }),
    refreshIndex: async () => ({ indexedSha: null }),
    readIndex: async () => ({ indexedSha: null, worktree: '/repo' })
  })

  assert.equal(freshness.stale, true)
})

test('serializes concurrent freshness checks for one worktree', async () => {
  let active = 0
  let maxActive = 0
  const check = () => inspectFreshness({
    root: '/repo',
    readState: async () => ({ headSha: 'same', branch: 'main', status: '' }),
    refreshIndex: async () => {
      active += 1
      maxActive = Math.max(maxActive, active)
      await new Promise(resolve => setTimeout(resolve, 10))
      active -= 1
      return { indexedSha: 'same' }
    },
    readIndex: async () => ({ indexedSha: 'same', worktree: '/repo' })
  })

  await Promise.all([check(), check(), check()])
  assert.equal(maxActive, 1)
})

test('reuses a freshness result for four seconds without running git again', async () => {
  let reads = 0
  let refreshes = 0
  const options = {
    root: '/repo/cache',
    readState: async () => { reads += 1; return { headSha: 'same', branch: 'main', status: '' } },
    readSignature: async () => 'head:1',
    refreshIndex: async ({ headSha }) => { refreshes += 1; return { indexedSha: headSha } }
  }

  const first = await inspectFreshness(options)
  const second = await inspectFreshness(options)

  assert.equal(reads, 2)
  assert.equal(refreshes, 1)
  assert.equal(first.ageMs, 0)
  assert.ok(second.ageMs >= 0 && second.ageMs < 4000)
})

test('invalidates cached freshness when the git HEAD signature changes', async () => {
  let signature = 'head:1'
  let reads = 0
  let refreshes = 0
  const options = {
    root: '/repo/head-change',
    readState: async () => { reads += 1; return { headSha: 'same', branch: 'main', status: '' } },
    readSignature: async () => signature,
    refreshIndex: async ({ headSha }) => { refreshes += 1; return { indexedSha: headSha } }
  }

  await inspectFreshness(options)
  signature = 'head:2'
  await inspectFreshness(options)

  assert.equal(reads, 4)
  assert.equal(refreshes, 2)
})

test('force bypasses a cached freshness result for writes and explicit index refreshes', async () => {
  let reads = 0
  let refreshes = 0
  const options = {
    root: '/repo/forced',
    readState: async () => { reads += 1; return { headSha: 'same', branch: 'main', status: '' } },
    readSignature: async () => 'head:1',
    refreshIndex: async ({ headSha }) => { refreshes += 1; return { indexedSha: headSha } }
  }

  await inspectFreshness(options)
  await inspectFreshness({ ...options, force: true })

  assert.equal(reads, 4)
  assert.equal(refreshes, 2)
})

test('selects an explicitly requested local branch worktree', async () => {
  const root = await resolveProjectRoot({
    configuredRoot: '/repo',
    branch: 'feature/index-sync',
    listWorktrees: async () => [
      { path: '/repo', branch: 'main' },
      { path: '/repo-feature', branch: 'feature/index-sync' }
    ]
  })
  assert.equal(root, path.resolve('/repo-feature'))
})

test('rejects an explicit branch without a checked-out worktree', async () => {
  await assert.rejects(
    resolveProjectRoot({
      configuredRoot: '/repo',
      branch: 'not-checked-out',
      listWorktrees: async () => [{ path: '/repo', branch: 'main' }]
    }),
    /No worktree is checked out for branch/
  )
})
