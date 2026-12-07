import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveStateDirectory } from './state-directory.mjs'

test('state directory uses explicit override and a consistent user-local default', () => {
  const linux = { platform: 'linux', home: '/home/example' }
  assert.equal(resolveStateDirectory({ OMOI_DEV_HOST_STATE_DIR: '/custom/state' }, linux), '/custom/state')
  assert.equal(resolveStateDirectory({}, linux), '/home/example/.local/state/devhost-mcp')
  assert.equal(resolveStateDirectory({ XDG_STATE_HOME: '/custom/xdg' }, linux), '/custom/xdg/devhost-mcp')
  assert.equal(resolveStateDirectory({ XDG_STATE_HOME: 'relative' }, linux), '/home/example/.local/state/devhost-mcp')
  assert.equal(resolveStateDirectory({}, { platform: 'darwin', home: '/Users/example' }), '/Users/example/Library/Application Support/devhost-mcp')
  const win = { platform: 'win32', home: 'C:/Users/example' }
  assert.equal(resolveStateDirectory({}, win).replaceAll(String.fromCharCode(92), '/'), 'C:/Users/example/AppData/Local/devhost-mcp')
  assert.equal(resolveStateDirectory({ LOCALAPPDATA: 'D:/Local' }, win).replaceAll(String.fromCharCode(92), '/'), 'D:/Local/devhost-mcp')
})
