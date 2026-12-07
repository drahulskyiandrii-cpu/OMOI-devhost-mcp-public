import assert from 'node:assert/strict'
import { parseArgs, summarizeAudit, renderMarkdown } from './report.mjs'

const fixture = [
  { at: '2026-11-08T10:00:00Z', tool: 'read_range', ok: true, elapsedMs: 100, respChars: 100, code: null, client: 'alpha', target: 'feature/a' },
  { at: '2026-11-08T10:00:01Z', tool: 'read_range', ok: false, elapsedMs: 300, respChars: 30, code: 'NOT_FOUND', client: 'beta', target: 'feature/a' },
  { at: '2026-11-08T10:00:02Z', tool: 'read_range', ok: true, elapsedMs: 200, respChars: 200, client: 'alpha', target: 'feature/b' },
  { at: '2026-11-08T10:00:03Z', tool: 'exact_search', ok: true, elapsedMs: 500, respChars: 400, code: null, client: 'alpha', target: 'feature/a' },
  { at: '2026-11-08T10:00:04Z', tool: 'find_symbol', ok: true, elapsedMs: 900, respChars: 300, code: null, client: 'alpha', target: 'feature/a' },
  { at: '2026-11-07T23:59:59Z', tool: 'read_range', ok: true, elapsedMs: 1 }
]

const report = summarizeAudit(fixture, { since: '2026-11-08' })
assert.equal(report.tools.read_range.calls, 3)
assert.equal(report.tools.read_range.errorPercent, 33.3)
assert.equal(report.tools.read_range.medianMs, 200)
assert.equal(report.tools.read_range.p95Ms, 300)
assert.equal(report.tools.read_range.meanRespChars, 110)
assert.deepEqual(report.tools.read_range.topErrorCodes, [['NOT_FOUND', 1]])
assert.deepEqual(report.tools.read_range.clients, { alpha: 2, beta: 1 })
assert.equal(report.goals.readRange.p50Ms, 200)
assert.equal(report.goals.readRange.p95Ms, 300)
assert.equal(report.goals.exactSearch.p50Ms, 500)
assert.equal(report.goals.findSymbol.p95Ms, 900)
assert.equal(report.goals.uniqueClients, 2)

const specialKeys = summarizeAudit([
  { at: '2026-11-08T10:00:00Z', tool: 'read_range', ok: true, client: '__proto__', target: '__proto__' },
  { at: '2026-11-08T10:00:01Z', tool: 'read_range', ok: false, code: '__proto__', client: 'constructor', target: 'constructor' }
])
assert.equal(specialKeys.tools.read_range.clients.__proto__, 1)
assert.equal(specialKeys.tools.read_range.clients.constructor, 1)
assert.deepEqual(specialKeys.tools.read_range.topErrorCodes, [['__proto__', 1]])
assert.equal(specialKeys.targets.__proto__.calls, 1)
assert.equal(specialKeys.targets.constructor.calls, 1)

const markdown = renderMarkdown(report)
assert.match(markdown, /\| read_range \| 3 \| 33\.3%/u)
assert.match(markdown, /NOT_FOUND/u)
assert.match(markdown, /feature\/a/u)
assert.deepEqual(parseArgs(['--file', 'audit.jsonl', '--since', '2026-11-08', '--json']), {
  file: 'audit.jsonl', since: '2026-11-08', json: true
})

const legacy = summarizeAudit([
  { at: '2026-11-06T08:00:00Z', tool: 'read_range', ok: true, elapsedMs: 700 }
])
assert.equal(legacy.tools.read_range.calls, 1)
assert.equal(legacy.tools.read_range.meanRespChars, null)
assert.deepEqual(legacy.tools.read_range.clients, { '(unknown)': 1 })
assert.equal(legacy.goals.uniqueClients, 0)

console.log('Dev Host report fixture: PASS')
