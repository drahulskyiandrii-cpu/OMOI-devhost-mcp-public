import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const WORKER_TIMEOUT_MS = 120_000
const WRITE_TOOLS = new Set([
  'prepare_project_write',
  'apply_project_write',
  'rollback_project_write'
])

function routerError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function errorResponse(request, error, target = null) {
  const metadata = target ? targetMetadata(target) : null
  return {
    id: request?.id ?? null,
    ok: false,
    version: 1,
    tool: String(request?.tool || ''),
    ...(metadata ? { target: metadata } : {}),
    error: {
      code: error?.code || 'ROUTER_FAILED',
      message: String(error?.message || error).slice(0, 4000),
      ...(metadata ? { target: metadata } : {})
    }
  }
}

function targetMetadata(target) {
  return { id: target.id, path: target.path, branch: target.branch ?? null }
}

function responseWithTarget(response, target) {
  const metadata = targetMetadata(target)
  if (response?.ok === false) {
    return {
      ...response,
      target: metadata,
      error: { ...response.error, target: metadata }
    }
  }
  const result = response?.result
  return {
    ...response,
    target: metadata,
    ...(result && typeof result === 'object' && !Array.isArray(result)
      ? { result: { ...result, target: metadata } }
      : {})
  }
}

function normalizePath(value) {
  const resolved = path.resolve(String(value || ''))
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function defaultProjectFor(profile) {
  const project = profile?.projects?.find(item => item.id === profile.defaultProject)
  if (!project) throw new TypeError('PROFILE_DEFAULT_PROJECT_REQUIRED')
  return project
}

function createProcessWorker(target, { defaultRoot }) {
  const workerPath = fileURLToPath(new URL('./target-worker.mjs', import.meta.url))
  const child = fork(workerPath, [], {
    cwd: target.path,
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    env: {
      ...process.env,
      OMOI_PROJECT_ROOT: target.path,
      OMOI_PROJECT_BRANCH: '',
      OMOI_DEV_HOST_STATE_DIR: process.env.OMOI_DEV_HOST_STATE_DIR || '',
      OMOI_DEVHOST_WORKER: '1',
      OMOI_DEVHOST_DEFAULT_ROOT: defaultRoot,
      GIT_OPTIONAL_LOCKS: '0'
    }
  })
  const pending = new Map()
  let closed = false

  const failPending = error => {
    for (const { reject, timer } of pending.values()) {
      clearTimeout(timer)
      reject(error)
    }
    pending.clear()
  }

  child.on('message', message => {
    const item = pending.get(message?.id)
    if (!item) return
    pending.delete(message.id)
    clearTimeout(item.timer)
    item.resolve(message.response)
  })
  child.on('error', error => {
    const failure = routerError('WORKER_EXIT', `Target worker failed: ${error.message}`)
    failPending(failure)
  })
  child.on('exit', (code, signal) => {
    closed = true
    const failure = routerError(
      'WORKER_EXIT',
      `Target worker exited (code ${code ?? 'null'}${signal ? `, signal ${signal}` : ''})`
    )
    failPending(failure)
  })

  return {
    send(request, timeoutMs = WORKER_TIMEOUT_MS) {
      if (closed || !child.connected) {
        return Promise.reject(routerError('WORKER_EXIT', 'Target worker is not connected'))
      }
      const id = randomUUID()
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id)
          reject(routerError('WORKER_TIMEOUT', `Target worker request timed out after ${timeoutMs} ms`))
        }, timeoutMs)
        pending.set(id, { resolve, reject, timer })
        child.send({ id, request }, error => {
          if (!error) return
          const item = pending.get(id)
          if (!item) return
          pending.delete(id)
          clearTimeout(item.timer)
          reject(routerError('WORKER_EXIT', `Could not send request to target worker: ${error.message}`))
        })
      })
    },
    close() {
      if (closed) return
      closed = true
      failPending(routerError('WORKER_EXIT', 'Target worker was closed'))
      try { child.disconnect() } catch {}
      try { child.kill() } catch {}
    }
  }
}

export function createRouter({
  profile,
  listTargets,
  resolveTarget,
  runInProcess,
  spawnWorker = createProcessWorker,
  maxWorkers = 3,
  idleMs = 600_000,
  cwd = process.cwd,
  env = process.env,
  coreRoot,
  requestTimeoutMs = WORKER_TIMEOUT_MS
} = {}) {
  if (typeof listTargets !== 'function') throw new TypeError('LIST_TARGETS_REQUIRED')
  if (typeof resolveTarget !== 'function') throw new TypeError('RESOLVE_TARGET_REQUIRED')
  if (typeof runInProcess !== 'function') throw new TypeError('RUN_IN_PROCESS_REQUIRED')
  if (typeof spawnWorker !== 'function') throw new TypeError('SPAWN_WORKER_REQUIRED')
  if (!Number.isInteger(maxWorkers) || maxWorkers < 1) throw new TypeError('MAX_WORKERS_INVALID')
  if (!Number.isFinite(idleMs) || idleMs < 1) throw new TypeError('IDLE_MS_INVALID')

  const profileProject = defaultProjectFor(profile)
  const project = coreRoot ? { ...profileProject, root: path.resolve(coreRoot) } : profileProject
  const profileRootWarning = coreRoot && normalizePath(profileProject.root) !== normalizePath(coreRoot)
    ? `Profile default root ${profileProject.root} differs from core root ${coreRoot}; using the core root.`
    : null
  const workerEntries = new Map()
  const capacityWaiters = new Set()
  let workerCreationTail = Promise.resolve()

  function notifyCapacity() {
    for (const notify of capacityWaiters) notify()
  }

  function waitForCapacity(timeoutMs) {
    return new Promise(resolve => {
      let settled = false
      const finish = available => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        capacityWaiters.delete(notify)
        resolve(available)
      }
      const notify = () => finish(true)
      const timer = setTimeout(() => finish(false), timeoutMs)
      capacityWaiters.add(notify)
    })
  }

  function closeEntry(key, entry) {
    workerEntries.delete(key)
    try { entry.worker.close?.() } catch {}
    notifyCapacity()
  }

  function sweepIdle(now = Date.now()) {
    for (const [key, entry] of workerEntries) {
      if (now - entry.lastUsed >= idleMs && entry.inFlight === 0) closeEntry(key, entry)
    }
  }

  const sweepTimer = setInterval(() => sweepIdle(), Math.min(idleMs, 1000))
  sweepTimer.unref?.()

  async function getWorkerExclusively(target) {
    const key = normalizePath(target.path)
    let entry = workerEntries.get(key)
    if (entry) {
      workerEntries.delete(key)
      entry.lastUsed = Date.now()
      workerEntries.set(key, entry)
      entry.inFlight += 1
      return entry
    }

    sweepIdle()
    const deadline = Date.now() + requestTimeoutMs
    while (workerEntries.size >= maxWorkers) {
      const idle = [...workerEntries.entries()].find(([, candidate]) => candidate.inFlight === 0)
      if (idle) {
        closeEntry(idle[0], idle[1])
        continue
      }
      const remaining = deadline - Date.now()
      if (remaining <= 0 || !await waitForCapacity(remaining)) {
        throw routerError('WORKER_QUEUE_TIMEOUT', `Timed out waiting for a worker slot after ${requestTimeoutMs} ms`)
      }
    }

    const worker = await spawnWorker(target, { defaultRoot: project.root })
    entry = { target, worker, lastUsed: Date.now(), inFlight: 1 }
    workerEntries.set(key, entry)
    return entry
  }

  function getWorker(target) {
    const task = workerCreationTail.then(() => getWorkerExclusively(target))
    workerCreationTail = task.catch(() => {})
    return task
  }

  async function callWorker(target, request) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const key = normalizePath(target.path)
      const entry = await getWorker(target)
      try {
        const response = await entry.worker.send(request, requestTimeoutMs)
        entry.lastUsed = Date.now()
        return responseWithTarget(response, target)
      } catch (error) {
        closeEntry(key, entry)
        if (attempt === 0 && error?.code === 'WORKER_EXIT') continue
        throw error
      } finally {
        entry.inFlight = Math.max(0, entry.inFlight - 1)
        entry.lastUsed = Date.now()
        notifyCapacity()
      }
    }
    throw routerError('WORKER_EXIT', 'Target worker failed after one restart attempt')
  }

  async function route(request) {
    const args = request?.args && typeof request.args === 'object' ? request.args : {}
    const { worktree, ...coreArgs } = args
    const coreRequest = { ...request, args: coreArgs }
    let selectedTarget = null
    try {
      const clientCwd = typeof cwd === 'function' ? await cwd(request) : cwd
      const followCwd = profile.followCwd === true || env.OMOI_DEVHOST_FOLLOW_CWD === '1'
      const discoverTargets = request?.tool === 'list_targets' || Boolean(worktree) || followCwd
      const targets = discoverTargets
        ? await listTargets(project)
        : [{
            id: path.basename(project.root),
            path: project.root,
            branch: null,
            head: null,
            detached: false,
            isDefault: true,
            dirty: null
          }]
      const target = discoverTargets
        ? await resolveTarget({ project, selector: worktree, cwd: followCwd ? clientCwd : undefined, targets })
        : targets[0]
      selectedTarget = target

      if (request?.tool === 'list_targets') {
        const currentTarget = await resolveTarget({ project, cwd: clientCwd, targets })
        const current = normalizePath(currentTarget.path)
        const result = targets.map(item => ({
          ...item,
          hasWorker: workerEntries.has(normalizePath(item.path)),
          isCurrent: normalizePath(item.path) === current
        }))
        return responseWithTarget({
          id: request?.id ?? null,
          ok: true,
          version: 1,
          tool: 'list_targets',
          capability: 'READ_AUTO',
          elapsedMs: 0,
          result: {
            targets: result,
            ...(profileRootWarning ? { warnings: [profileRootWarning] } : {})
          }
        }, target)
      }

      if (WRITE_TOOLS.has(request?.tool) && !target.isDefault) {
        return errorResponse(request, routerError(
          'WRITE_TARGET_FORBIDDEN',
          'Project writes are allowed only for the default target.'
        ), target)
      }

      if (target.isDefault) {
        const response = await runInProcess(coreRequest)
        return responseWithTarget(response, target)
      }

      return await callWorker(target, coreRequest)
    } catch (error) {
      return errorResponse(request, error, selectedTarget)
    }
  }

  return {
    route,
    close() {
      clearInterval(sweepTimer)
      for (const [key, entry] of workerEntries) closeEntry(key, entry)
    },
    getWorkerCount: () => workerEntries.size
  }
}
