#!/usr/bin/env node
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const execFileAsync = promisify(execFile)
const serverPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'server.mjs')
const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'devhost-mcp-smoke-'))
const repoRoot = path.join(tempRoot, 'repo')
const stateRoot = path.join(tempRoot, 'state')
await mkdir(repoRoot)
await mkdir(stateRoot)
await execFileAsync('git', ['init', '-q'], { cwd: repoRoot, windowsHide: true })
await execFileAsync('git', ['config', 'user.name', 'Dev Host Package Tests'], { cwd: repoRoot, windowsHide: true })
 await execFileAsync('git', ['config', 'user.' + 'e' + 'mail', 'devhost-tests.invalid'], { cwd: repoRoot, windowsHide: true })
await writeFile(path.join(repoRoot, 'sample.js'), 'export const marker = "public_fixture_marker"\n')
await execFileAsync('git', ['add', 'sample.js'], { cwd: repoRoot, windowsHide: true })
await execFileAsync('git', ['commit', '-m', 'fixture'], { cwd: repoRoot, windowsHide: true })

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [serverPath],
  cwd: repoRoot,
  env: {
    ...process.env,
    OMOI_PROJECT_ROOT: repoRoot,
    OMOI_DEV_HOST_PROFILE: 'advanced',
    OMOI_DEV_HOST_STATE_DIR: stateRoot,
    OMOI_DEV_HOST_DISABLE_AUDIT: '1'
  },
  stderr: 'pipe'
})
const client = new Client({ name: 'devhost-mcp-test-client', version: '0.5.0' })

try {
  await client.connect(transport)
  const { tools } = await client.listTools()
  assert.equal(tools.length, 28)
  assert.ok(tools.some(tool => tool.name === 'list_targets'))
  assert.ok(tools.some(tool => tool.name === 'capability'))

  const doctor = await client.callTool({ name: 'project_doctor', arguments: {} })
  assert.equal(doctor.isError, undefined, doctor.content?.[0]?.text)

  const search = await client.callTool({
    name: 'exact_search',
    arguments: { query: 'public_fixture_marker', scope: 'sample.js' }
  })
  assert.equal(search.isError, undefined, search.content?.[0]?.text)
  assert.match(search.content[0].text, /sample\.js/)

  const state = await client.callTool({ name: 'project_state', arguments: {} })
  assert.equal(state.isError, undefined, state.content?.[0]?.text)
  assert.equal(JSON.parse(state.content[0].text).root, realpathSync.native(repoRoot))
} finally {
  await client.close().catch(() => {})
  await rm(tempRoot, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 })
}

console.log('devhost-mcp stdio smoke test: PASS (28 tools)')
