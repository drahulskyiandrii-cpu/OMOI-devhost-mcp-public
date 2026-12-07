import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const stateDir = await mkdtemp(path.join(os.tmpdir(), 'devhost-audit-test-'))
process.env.OMOI_DEV_HOST_STATE_DIR = stateDir
process.env.OMOI_DEV_HOST_DISABLE_AUDIT = '0'
process.env.OMOI_DEVHOST_CLIENT = 'audit-test-client'

try {
  const { handleRequest } = await import('./core.mjs')
  const result = await handleRequest({
    id: 'audit-success',
    version: 1,
    tool: 'git_status',
    queueMs: 12.6,
    args: { marker: 'request-content-must-not-be-logged' }
  })
  assert.equal(result.ok, true)

  const auditText = await readFile(path.join(stateDir, 'audit.jsonl'), 'utf8')
  const [entry] = auditText.trim().split(/\r?\n/u).map((line) => JSON.parse(line))
  assert.equal(entry.tool, 'git_status')
  assert.equal(entry.ok, true)
  assert.equal(entry.argsFingerprint.length, 16)
  assert.deepEqual(entry.argKeys, ['marker'])
  assert.equal(entry.code, null)
  assert.equal(entry.respChars, JSON.stringify(result).length)
  assert.equal(entry.queueMs, 13)
  assert.equal(entry.client, 'audit-test-client')
  assert.equal(typeof entry.target, 'string')
  assert.ok(entry.target.length > 0)
  assert.doesNotMatch(auditText, /request-content-must-not-be-logged/u)
  assert.doesNotMatch(auditText, /C:\\\\|\/Users\//u)

  const failed = await handleRequest({
    id: 'audit-failure',
    version: 1,
    tool: 'read_range',
    queueMs: -1,
    args: { path: 'missing-audit-fixture-file.txt', start: 1, end: 1 },
    clientInfo: { name: 'initialize-client' }
  })
  assert.equal(failed.ok, false)
  const entries = (await readFile(path.join(stateDir, 'audit.jsonl'), 'utf8'))
    .trim().split(/\r?\n/u).map((line) => JSON.parse(line))
  assert.equal(entries[1].ok, false)
  assert.equal(entries[1].code, 'ENOENT')
  assert.equal(entries[1].queueMs, 0)
  assert.equal(entries[1].client, 'initialize-client')
  assert.equal(entries[1].respChars, JSON.stringify(failed).length)
  assert.doesNotMatch(await readFile(path.join(stateDir, 'audit.jsonl'), 'utf8'), /missing-audit-fixture-file/u)

  const limited = await handleRequest({
    id: 'audit-limit',
    version: 1,
    tool: 'read_range',
    args: { path: 'package.json', start: 1, end: 500 }
  })
  assert.equal(limited.ok, true)
  assert.equal(limited.result.truncated, false)
  const finalEntries = (await readFile(path.join(stateDir, 'audit.jsonl'), 'utf8'))
    .trim().split(/\r?\n/u).map((line) => JSON.parse(line))
  assert.equal(finalEntries[2].ok, true)
  assert.equal(finalEntries[2].code, null)
} finally {
  await rm(stateDir, { recursive: true, force: true })
}

console.log('Dev Host audit: PASS')
