import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('Windows subsystem paths match canonical slash-based hints', async () => {
  const state = await mkdtemp(join(tmpdir(), 'devhost-context-paths-'))
  process.env.OMOI_DEV_HOST_STATE_DIR = state
  try {
    const { handleRequest } = await import('./core.mjs')
    const result = await handleRequest({ id: 'path-test', version: 1,
      tool: 'subsystem_context', args: { name: 'dev-workflow' } })
    assert.equal(result.ok, true)
    assert.ok(result.result.files.includes('tools/omoi-dev-host/cli.mjs'))
    assert.ok(result.result.files.every(file => !file.includes('\\')))
  } finally { await rm(state, { recursive: true, force: true }) }
})
