import os from 'node:os'
import path from 'node:path'

// A shared, user-local default for all server, CLI, index and profile entry points.
export function resolveStateDirectory(env = process.env, { platform = process.platform, home = os.homedir() } = {}) {
  if (env.OMOI_DEV_HOST_STATE_DIR) return env.OMOI_DEV_HOST_STATE_DIR
  if (platform === 'win32') {
    const local = env.LOCALAPPDATA || path.win32.join(home, 'AppData', 'Local')
    return path.win32.join(local, 'devhost-mcp')
  }
  if (platform === 'darwin') return path.posix.join(home, 'Library', 'Application Support', 'devhost-mcp')
  const base = env.XDG_STATE_HOME && path.posix.isAbsolute(env.XDG_STATE_HOME)
    ? env.XDG_STATE_HOME : path.posix.join(home, '.local', 'state')
  return path.posix.join(base, 'devhost-mcp')
}
