import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const stateDir = await mkdtemp(path.join(os.tmpdir(), 'devhost-devhost-find-symbol-'))
process.env.OMOI_PROJECT_ROOT = PROJECT_ROOT
process.env.OMOI_DEV_HOST_STATE_DIR = stateDir
process.env.OMOI_DEV_HOST_DISABLE_AUDIT = '1'
process.env.OMOI_SERENA_EXE = path.join(stateDir, 'serena-must-not-run.exe')
process.env.OMOI_SERENA_TIMEOUT_MS = '5000'

const { handleRequest } = await import('./core.mjs')
let id = 0

async function findSymbol(args) {
  return handleRequest({
    id: `find-symbol-${++id}`,
    version: 1,
    tool: 'find_symbol',
    args
  })
}

try {
  await test('find_symbol defaults to indexed symbols without starting Serena', async () => {
    const response = await findSymbol({
      query: 'handleRequest',
      scope: 'tools/omoi-dev-host/core.mjs'
    })

    assert.equal(response.ok, true, JSON.stringify(response.error))
    assert.equal(response.result.backend, 'index')
    assert.ok(response.result.matches.some(match =>
      match.name === 'handleRequest' &&
      match.path === 'tools/omoi-dev-host/core.mjs' &&
      match.line > 0 &&
      match.kind === 'function'
    ))
  })

  await test('find_symbol index matching is case insensitive and accepts prefixes', async () => {
    const response = await findSymbol({
      query: 'HANDLEREQ',
      scope: 'tools/omoi-dev-host/core.mjs'
    })

    assert.equal(response.ok, true, JSON.stringify(response.error))
    assert.equal(response.result.backend, 'index')
    assert.ok(response.result.matches.some(match => match.name === 'handleRequest'))
  })

  await test('find_symbol index scope matching is case insensitive on Windows', {
    skip: process.platform !== 'win32'
  }, async () => {
    const response = await findSymbol({
      query: 'handleRequest',
      scope: 'TOOLS/OMOI-DEV-HOST/CORE.MJS'
    })

    assert.equal(response.ok, true, JSON.stringify(response.error))
    assert.equal(response.result.backend, 'index')
    assert.ok(response.result.matches.some(match =>
      match.name === 'handleRequest' &&
      match.path === 'tools/omoi-dev-host/core.mjs'
    ))
  })

  await test('find_symbol index matching accepts case insensitive substrings', async () => {
    const response = await findSymbol({
      query: 'ANDLEREQ',
      scope: 'tools/omoi-dev-host/core.mjs'
    })

    assert.equal(response.ok, true, JSON.stringify(response.error))
    assert.equal(response.result.backend, 'index')
    assert.ok(response.result.matches.some(match => match.name === 'handleRequest'))
  })

  await test('precise find_symbol keeps the Serena path and fallback behavior', async () => {
    const response = await findSymbol({
      query: 'handleRequest',
      scope: 'tools/omoi-dev-host/core.mjs',
      precise: true
    })

    assert.equal(response.ok, true, JSON.stringify(response.error))
    assert.equal(response.result.backend, 'lexical-fallback')
    assert.match(response.result.fallbackReason, /serena|spawn|enoent/i)
  })
} finally {
  await rm(stateDir, { recursive: true, force: true })
}
