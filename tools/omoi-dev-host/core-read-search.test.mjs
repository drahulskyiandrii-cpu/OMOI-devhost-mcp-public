import assert from 'node:assert/strict'
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const stateDir = await mkdtemp(path.join(os.tmpdir(), 'devhost-devhost-read-search-'))
process.env.OMOI_PROJECT_ROOT = PROJECT_ROOT
process.env.OMOI_DEV_HOST_STATE_DIR = stateDir
process.env.OMOI_DEV_HOST_DISABLE_AUDIT = '1'
const { handleRequest, listTools } = await import('./core.mjs')
  const fixtureDir = await mkdtemp(path.join(PROJECT_ROOT, 'tools', 'omoi-dev-host', '.read-search-'))
const longLines = Array.from({ length: 420 }, (_, i) => `line-${i + 1}`)
const longFile = path.join(fixtureDir, 'long-fixture.txt')
const searchFile = path.join(fixtureDir, 'search-fixture.txt')
await writeFile(longFile, longLines.join('\n') + '\n', 'utf8')
await writeFile(searchFile, ['before', 'needle one', 'middle', 'needle two', 'after'].join('\n') + '\n', 'utf8')
const rel = (file) => path.relative(PROJECT_ROOT, file).split(path.sep).join('/')
let id = 0

async function call(tool, args) {
  return handleRequest({ id: `read-search-${++id}`, version: 1, tool, args })
}

try {
  await test('read_range caps requests at 400 lines and returns a resume marker', async () => {
    const response = await call('read_range', { path: rel(longFile), start: 1, end: 420 })
    assert.equal(response.ok, true, JSON.stringify(response.error))
    assert.equal(response.result.text.split('\n').length, 400)
    assert.equal(response.result.truncated, true)
    assert.equal(response.result.nextStart, 401)
    assert.equal(response.result.end, 400)
  })

  await test('missing read_range path suggests up to three close existing paths', async () => {
    const response = await call('read_range', { path: 'tools/omoi-dev-host/coree.mjs' })
    assert.equal(response.ok, false)
    assert.match(response.error.message, /core\.mjs/u)
    const suggestions = response.error.message.split('Closest existing paths: ')[1] ?? ''
    assert.ok(suggestions.split(', ').filter(Boolean).length <= 3)
  })

  await test('missing read_range path does not suggest secret files', async () => {
    const secretFile = path.join(fixtureDir, 'credentials.pem')
    await writeFile(secretFile, 'synthetic credential fixture', 'utf8')
    const response = await call('read_range', { path: rel(path.join(fixtureDir, 'credentials.pe')) })
    assert.equal(response.ok, false)
    assert.doesNotMatch(response.error.message, /credentials\.pem/u)
  })

  await test('missing read_range path does not suggest files from an external symlink', async (t) => {
    const outsideDir = await mkdtemp(path.join(os.tmpdir(), 'devhost-devhost-outside-'))
    const linkDir = path.join(fixtureDir, 'external-link')
    try {
      try {
        await symlink(outsideDir, linkDir, 'junction')
      } catch (error) {
        if (['EPERM', 'EACCES', 'ENOTSUP', 'UNKNOWN'].includes(error?.code)) {
          t.skip(`symlink creation unavailable: ${error.code}`)
          return
        }
        throw error
      }
      await writeFile(path.join(outsideDir, 'nearby-fixture.txt'), 'external fixture', 'utf8')
      const response = await call('read_range', { path: rel(path.join(linkDir, 'nearby-fixtur.txt')) })
      assert.equal(response.ok, false)
      assert.doesNotMatch(response.error.message, /nearby-fixture\.txt/u)
    } finally {
      await rm(linkDir, { recursive: true, force: true })
      await rm(outsideDir, { recursive: true, force: true })
    }
  })

  await test('exact_search includes requested context lines around each match', async () => {
    const response = await call('exact_search', {
      query: 'needle', scope: rel(searchFile), context: 1, maxPerFile: 10
    })
    assert.equal(response.ok, true, JSON.stringify(response.error))
    assert.equal(response.result.matches.length, 2)
    assert.match(response.result.matches[0], /before\n2:needle one\n3:middle/u)
    assert.match(response.result.matches[1], /middle\n4:needle two\n5:after/u)
  })

  await test('read_ranges reads up to eight ranges in one READ_AUTO tool call', async () => {
    assert.ok(listTools().some((tool) => tool.name === 'read_ranges' && tool.capability === 'READ_AUTO'))
    const response = await call('read_ranges', {
      ranges: [
        { path: rel(longFile), start: 1, end: 420 },
        { path: rel(searchFile), start: 2, end: 3 }
      ]
    })
    assert.equal(response.ok, true, JSON.stringify(response.error))
    assert.equal(response.result.length, 2)
    assert.equal(response.result[0].truncated, true)
    assert.equal(response.result[0].nextStart, 401)
    assert.equal(response.result[1].text, 'needle one\nmiddle')
    const tooMany = await call('read_ranges', { ranges: Array(9).fill({ path: rel(searchFile), start: 1, end: 1 }) })
    assert.equal(tooMany.ok, false)
  })

  await test('max_chars bounds text for read_range and read_ranges and marks truncation', async () => {
    const one = await call('read_range', { path: rel(longFile), start: 1, end: 5, max_chars: 8 })
    assert.equal(one.ok, true, JSON.stringify(one.error))
    assert.ok(one.result.text.length <= 8)
    assert.equal(one.result.truncated, true)

    const many = await call('read_ranges', {
      ranges: [
        { path: rel(searchFile), start: 1, end: 5 },
        { path: rel(searchFile), start: 1, end: 5 }
      ], max_chars: 12
    })
    assert.equal(many.ok, true, JSON.stringify(many.error))
    assert.ok(many.result.reduce((sum, range) => sum + range.text.length, 0) <= 12)
    assert.ok(many.result.some((range) => range.truncated))
  })

  await test('max_chars does not split an emoji surrogate pair', async () => {
    const emojiFile = path.join(fixtureDir, 'emoji-fixture.txt')
    await writeFile(emojiFile, 'A😀B', 'utf8')
    const response = await call('read_range', { path: rel(emojiFile), max_chars: 2 })
    assert.equal(response.ok, true, JSON.stringify(response.error))
    assert.equal(response.result.text, 'A')
    assert.equal(response.result.truncated, true)
    assert.equal(response.result.text.isWellFormed(), true)
  })

  await test('max_chars bounds exact_search match text and marks truncation', async () => {
    const response = await call('exact_search', {
      query: 'needle', scope: rel(searchFile), maxPerFile: 10, max_chars: 6
    })
    assert.equal(response.ok, true, JSON.stringify(response.error))
    assert.ok(response.result.matches.join('').length <= 6)
    assert.equal(response.result.truncated, true)
  })
} finally {
  await rm(fixtureDir, { recursive: true, force: true })
  await rm(stateDir, { recursive: true, force: true })
}
