const refreshQueues = new Map()
const freshnessCache = new Map()
const FRESHNESS_TTL_MS = 4_000

function stateKey(state) {
  const status = Array.isArray(state?.status)
    ? state.status.join('\n')
    : state?.status ?? null
  return JSON.stringify([state?.headSha ?? null, state?.branch ?? null, status])
}

function withAge(result, checkedAt) {
  return { ...result, ageMs: Math.max(0, Date.now() - checkedAt) }
}

async function signatureOf(readSignature) {
  if (typeof readSignature !== 'function') return null
  try {
    return await readSignature()
  } catch {
    return null
  }
}

async function inspectExclusively({ root, readState, refreshIndex, attempts }) {
  let before = null
  let after = null
  let indexed = null

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    before = await readState()
    try {
      indexed = await refreshIndex({
        validate: true,
        headSha: before.headSha,
        branch: before.branch,
        worktree: root
      })
    } catch (error) {
      after = await readState().catch(() => before)
      return {
        headSha: after.headSha ?? null,
        indexedSha: indexed?.indexedSha ?? null,
        stale: true,
        worktree: root,
        branch: after.branch ?? null,
        behindOriginMain: after.behindOriginMain ?? null,
        refreshError: String(error?.message || error).slice(0, 1000),
        warnings: after.behindOriginMain
          ? ['Local branch is behind origin/main; fetch was not run automatically.']
          : []
      }
    }
    after = await readState()
    if (
      after.headSha &&
      stateKey(before) === stateKey(after) &&
      indexed?.indexedSha === after.headSha
    ) {
      return {
        headSha: after.headSha ?? null,
        indexedSha: indexed.indexedSha ?? null,
        stale: false,
        worktree: root,
        branch: after.branch ?? null,
        behindOriginMain: after.behindOriginMain ?? null,
        warnings: after.behindOriginMain
          ? ['Local branch is behind origin/main; fetch was not run automatically.']
          : []
      }
    }
  }

  return {
    headSha: after?.headSha ?? null,
    indexedSha: indexed?.indexedSha ?? null,
    stale: true,
    worktree: root,
    branch: after?.branch ?? null,
    behindOriginMain: after?.behindOriginMain ?? null,
    warnings: [
      'Git state changed during index refresh; repeat the read to confirm freshness.',
      ...(after?.behindOriginMain
        ? ['Local branch is behind origin/main; fetch was not run automatically.']
        : [])
    ]
  }
}

export async function cachedFreshness({ root, readSignature }) {
  const cached = freshnessCache.get(root)
  if (!cached) return null
  const signature = await signatureOf(readSignature)
  if (signature !== cached.signature) {
    freshnessCache.delete(root)
    return null
  }
  if (Date.now() - cached.checkedAt >= FRESHNESS_TTL_MS) return null
  return withAge(cached.result, cached.checkedAt)
}

export function inspectFreshness({
  root,
  readState,
  refreshIndex,
  readSignature,
  attempts = 2,
  force = false
}) {
  const previous = refreshQueues.get(root) || Promise.resolve()
  const current = previous.catch(() => {}).then(async () => {
    const signature = await signatureOf(readSignature)
    const cached = freshnessCache.get(root)
    if (
      !force &&
      readSignature &&
      cached &&
      signature === cached.signature &&
      Date.now() - cached.checkedAt < FRESHNESS_TTL_MS
    ) {
      return withAge(cached.result, cached.checkedAt)
    }

    const result = await inspectExclusively({
      root,
      readState,
      refreshIndex,
      attempts: Math.max(1, attempts)
    })
    const afterSignature = await signatureOf(readSignature)
    const checkedAt = Date.now()
    freshnessCache.set(root, { result, checkedAt, signature: afterSignature })
    return withAge(result, checkedAt)
  })
  refreshQueues.set(root, current.catch(() => {}))
  return current
}
