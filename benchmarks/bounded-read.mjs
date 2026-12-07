// Reproducible, offline comparison of response sizes for a known line-range task.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { performance } from 'node:perf_hooks'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const exec = promisify(execFile)
const temp = await mkdtemp(path.join(os.tmpdir(), 'devhost-bench-'))
const repo = path.join(temp, 'repo')
const state = path.join(temp, 'state')
const server = fileURLToPath(new URL('../tools/omoi-dev-host-mcp/server.mjs', import.meta.url))
const client = new Client({ name: 'devhost-bounded-read-benchmark', version: '1' })
const totalLines = 2000
const start = 995
const end = 1005
const repeats = 20
const bytes = value => Buffer.byteLength(value, 'utf8')
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1]
const round = value => Math.round(value * 1000) / 1000

try {
  await mkdir(repo)
  await mkdir(state)
  const lines = Array.from({ length: totalLines }, (_, i) =>
    'export const item' + String(i + 1).padStart(4, '0') + ' = "synthetic fixture value ' + String(i + 1).padStart(4, '0') + '";')
  lines[999] = 'export const marker = "public_fixture_marker";'
  const filename = path.join(repo, 'sample.js')
  await writeFile(filename, lines.join('\n') + '\n')
  await exec('git', ['init', '-q'], { cwd: repo })
  await exec('git', ['add', 'sample.js'], { cwd: repo })
  await exec('git', ['-c', 'user.name=DevHost Benchmark', '-c', 'user.email=benchmark@example.invalid', 'commit', '-qm', 'fixture'], { cwd: repo })
  const baseline = await readFile(filename, 'utf8')
  const expected = baseline.split('\n').slice(start - 1, end).join('\n')
  assert.match(expected, /public_fixture_marker/)
  const env = Object.fromEntries(Object.entries(process.env).filter(([key, value]) => typeof value === 'string' && !key.startsWith('OMOI_')))
  Object.assign(env, { OMOI_PROJECT_ROOT: repo, OMOI_DEV_HOST_STATE_DIR: state, OMOI_DEV_HOST_PROFILE: 'advanced', OMOI_DEV_HOST_DISABLE_AUDIT: '1' })
  const transport = new StdioClientTransport({ command: process.execPath, args: [server], cwd: repo, env, stderr: 'pipe' })
  await client.connect(transport)
  const inventory = await client.listTools()
  assert.equal(inventory.tools.length, 28)
  const durations = []
  const payloadSizes = []
  let firstCallMs
  for (let i = 0; i <= repeats; i++) {
    const t = performance.now()
    const result = await client.callTool({ name: 'read_range', arguments: { path: 'sample.js', start, end } })
    const elapsed = performance.now() - t
    assert.ok(!result.isError)
    const payload = JSON.parse(result.content[0].text)
    assert.equal(payload.text, expected)
    assert.equal(payload.truncated, false)
    if (i === 0) firstCallMs = round(elapsed)
    else { durations.push(elapsed); payloadSizes.push(bytes(JSON.stringify(result))) }
  }
  const medianBytes = percentile(payloadSizes, 0.5)
  console.log(JSON.stringify({
    benchmark: 'bounded-read-v1',
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    fixture: { totalLines, start, end },
    repeats,
    oracle: 'all returned source ranges exactly equal the expected range',
    fullFileBytes: bytes(baseline),
    conventionalBoundedTextBytes: bytes(expected),
    mcpResultJsonBytes: { min: Math.min(...payloadSizes), p50: medianBytes, max: Math.max(...payloadSizes) },
    mcpResultBytesReductionVsFullFilePercent: round(100 * (1 - medianBytes / bytes(baseline))),
    firstCallMs,
    warmCallMs: { p50: round(percentile(durations, 0.5)), p95: round(percentile(durations, 0.95)) },
    limitations: 'Synthetic known-range task; byte counts, not model tokens. MCP response JSON includes metadata, but not request, tool schemas, transport framing or model prompts. Full-file baseline is intentionally unbounded; conventional bounded text is shown separately. Timings are local MCP calls only.'
  }, null, 2))
} finally {
  await client.close().catch(() => {})
  await rm(temp, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 })
}
