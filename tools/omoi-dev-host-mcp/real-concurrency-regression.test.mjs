#!/usr/bin/env node
// Permanent regression: real MCP concurrency, atomic failure cleanup, and ctime-based imports.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { mkdtemp, mkdir, readFile, readdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const exec = promisify(execFile)
const here = path.dirname(fileURLToPath(import.meta.url))
const temp = await mkdtemp(path.join(os.tmpdir(), 'devhost-real-mcp-concurrency-'))
const root = path.join(temp, 'fixture')
const state = path.join(temp, 'direct-state')
const mcpState = path.join(temp, 'mcp-state')
const consumer = path.join(root, 'src', 'consumer.ts')
let client
let transport

try {
  await mkdir(path.join(root, 'src'), { recursive: true })
  await mkdir(state)
  await mkdir(mcpState)
  await writeFile(consumer, "import { marker } from './first'\nexport const use = marker\n")
  await writeFile(path.join(root, 'src', 'first.ts'), 'export const marker = 1\n')
  await writeFile(path.join(root, 'src', 'third.ts'), 'export const marker = 3\n')
  for (let i = 0; i < 40; i++) {
    await writeFile(path.join(root, 'src', 'extra-' + i + '.ts'), 'export const n' + i + ' = ' + i + '\n')
  }
  await exec('git', ['init', '-q'], { cwd: root, windowsHide: true })
  await exec('git', ['add', 'src'], { cwd: root, windowsHide: true })

  // Deliberate rename failure: target is a directory, not a JSON file.
  // Two failures must not leave temporary files or poison later refreshes.
  process.env.OMOI_PROJECT_ROOT = root
  process.env.OMOI_DEV_HOST_STATE_DIR = state
  const context = await import('../omoi-dev-host/context-engine.mjs')
  const target = path.join(state, 'context-index-v1.json')
  await mkdir(target)
  const failures = await Promise.allSettled([
    context.refreshContextIndex({ force: true }),
    context.refreshContextIndex({ force: true })
  ])
  assert.ok(failures.every(x => x.status === 'rejected'), 'expected two rename errors')
  assert.deepEqual((await readdir(state)).filter(x => x.includes('.tmp-')), [])
  await rename(target, target + '.blocked')

  // NTFS stores fractional milliseconds, but Node utimes rounds to whole milliseconds.
  // Normalize the fixture before taking its baseline so mtime equality is exact.
  const initial = await stat(consumer)
  await utimes(consumer, initial.atime, new Date(Math.floor(initial.mtimeMs)))
  const first = await context.refreshContextIndex({ force: true })
  assert.equal(first.hashed, 43)
  const firstIndex = JSON.parse(await readFile(target, 'utf8'))
  assert.deepEqual(firstIndex.files['src/consumer.ts'].resolvedImports, ['src/first.ts'])

  const before = await stat(consumer)
  // Same byte count and restored mtime; ctime must force a new parse + graph.
  await new Promise(resolve => setTimeout(resolve, 35))
  await writeFile(consumer, "import { marker } from './third'\nexport const use = marker\n")
  await utimes(consumer, before.atime, before.mtime)
  const after = await stat(consumer)
  assert.equal(after.size, before.size)
  assert.equal(after.mtimeMs, before.mtimeMs, 'fixture must preserve mtime')
  assert.notEqual(after.ctimeMs, before.ctimeMs, 'fixture must change ctime')
  const refreshed = await context.refreshContextIndex({ validate: true })
  assert.equal(refreshed.hashed, 1, 'the changed source must be rehashed')
  const updated = JSON.parse(await readFile(target, 'utf8'))
  assert.deepEqual(updated.files['src/consumer.ts'].resolvedImports, ['src/third.ts'])
  assert.equal(updated.files['src/consumer.ts'].ctimeMs, after.ctimeMs)
  console.log('PASS direct failed-write cleanup, queue recovery and same-size/mtime ctime graph refresh')

  // Real MCP stdio transport; the 16 calls all share one persistent server process.
  transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(here, 'server.mjs')],
    cwd: here,
    env: { ...process.env, OMOI_PROJECT_ROOT: root, OMOI_DEV_HOST_STATE_DIR: mcpState },
    stderr: 'pipe'
  })
  client = new Client({ name: 'devhost-concurrency-regression', version: '1.0' })
  await client.connect(transport)
  const names = (await client.listTools()).tools.map(tool => tool.name)
  assert.ok(names.includes('context_index_status'))
  const cold = await Promise.all(Array.from({ length: 16 }, () =>
    client.callTool({ name: 'context_index_status', arguments: {} })
  ))
  for (const value of cold) {
    assert.ok(!value.isError, JSON.stringify(value).slice(0, 500))
    assert.equal(JSON.parse(value.content[0].text).root, realpathSync.native(root))
  }
  assert.deepEqual((await readdir(mcpState)).filter(x => x.includes('.tmp-')), [])
  // force:true remains two distinct operations (not a silent singleflight).
  const forced = await Promise.all(Array.from({ length: 2 }, () =>
    client.callTool({ name: 'refresh_context_index', arguments: { force: true } })
  ))
  assert.ok(forced.every(x => !x.isError))
  console.log('PASS 16 concurrent real MCP status + 2 independent force:true updates')
} finally {
  if (client) await client.close().catch(() => {})
  else if (transport) await transport.close().catch(() => {})
  await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}
