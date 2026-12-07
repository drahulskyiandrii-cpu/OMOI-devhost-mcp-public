import { execFile } from 'node:child_process'
import { realpath } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

async function canonicalIfPresent(value) {
  const resolved = path.resolve(value)
  try {
    return await realpath(resolved)
  } catch (error) {
    if (error?.code === 'ENOENT') return resolved
    throw error
  }
}

export async function listGitWorktrees(root) {
  const { stdout } = await execFileAsync('git', ['worktree', 'list', '--porcelain'], {
    cwd: root,
    windowsHide: true,
    timeout: 10_000,
    maxBuffer: 1024 * 1024,
    // Read-only Git calls must not refresh the index: an index.lock once stalled reads for 2.5 hours.
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', NO_COLOR: '1' }
  })
  const worktrees = []
  let current = null
  for (const line of stdout.split(/\r?\n/u)) {
    if (line.startsWith('worktree ')) {
      if (current) worktrees.push(current)
      current = { path: line.slice('worktree '.length), branch: null, head: null, detached: false }
    } else if (line.startsWith('HEAD ') && current) {
      current.head = line.slice('HEAD '.length)
    } else if (line.startsWith('branch ') && current) {
      current.branch = line.slice('branch '.length).replace(/^refs\/heads\//u, '')
    } else if (line === 'detached' && current) {
      current.detached = true
    } else if (!line && current) {
      worktrees.push(current)
      current = null
    }
  }
  if (current) worktrees.push(current)
  return worktrees
}

export async function resolveProjectRoot({
  configuredRoot = process.env.OMOI_PROJECT_ROOT || process.cwd(),
  branch = process.env.OMOI_PROJECT_BRANCH || '',
  listWorktrees = listGitWorktrees
} = {}) {
  const root = await canonicalIfPresent(configuredRoot || process.cwd())
  const requestedBranch = String(branch).replace(/^refs\/heads\//u, '').trim()
  if (!requestedBranch) return root
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/u.test(requestedBranch) || requestedBranch.includes('..')) {
    throw new Error('OMOI_PROJECT_BRANCH is not a safe local branch name')
  }
  const worktrees = await listWorktrees(root)
  const match = worktrees.find(item => item.branch === requestedBranch)
  if (!match) throw new Error('No worktree is checked out for branch: ' + requestedBranch)
  return canonicalIfPresent(match.path)
}
