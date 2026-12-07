#!/usr/bin/env node
import { resolveStateDirectory } from './state-directory.mjs'
import { realpathSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

function percentile(values, fraction) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  if (!sorted.length) return null
  const rank = Math.max(1, Math.ceil(fraction * sorted.length))
  return sorted[rank - 1]
}

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  if (!sorted.length) return null
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2
}

function stats(records) {
  const calls = records.length
  const failed = records.filter((record) => record.ok === false)
  const durations = records.map((record) => Number(record.elapsedMs)).filter(Number.isFinite)
  const responseSizes = records.map((record) => Number(record.respChars)).filter(Number.isFinite)
  const clients = new Map()
  const errorCodes = new Map()
  for (const record of records) {
    const client = typeof record.client === 'string' && record.client.trim()
      ? record.client.trim()
      : '(unknown)'
    clients.set(client, (clients.get(client) || 0) + 1)
    if (record.ok === false && typeof record.code === 'string' && record.code) {
      errorCodes.set(record.code, (errorCodes.get(record.code) || 0) + 1)
    }
  }
  const topErrorCodes = [...errorCodes.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
  return {
    calls,
    errors: failed.length,
    errorPercent: calls ? Math.round((failed.length / calls) * 1000) / 10 : 0,
    medianMs: median(durations),
    p95Ms: percentile(durations, 0.95),
    meanRespChars: responseSizes.length
      ? Math.round(responseSizes.reduce((sum, size) => sum + size, 0) / responseSizes.length)
      : null,
    topErrorCodes,
    clients: Object.fromEntries(clients)
  }
}

function latency(records, tool) {
  const values = records
    .filter((record) => record.tool === tool)
    .map((record) => Number(record.elapsedMs))
    .filter(Number.isFinite)
  return { p50Ms: median(values), p95Ms: percentile(values, 0.95) }
}

function goalSummary(records) {
  const failed = records.filter((record) => record.ok === false).length
  const knownClients = new Set(records.map((record) => record.client)
    .filter((client) => typeof client === 'string' && client.trim()))
  return {
    calls: records.length,
    errorPercent: records.length ? Math.round((failed / records.length) * 1000) / 10 : 0,
    readRange: latency(records, 'read_range'),
    exactSearch: latency(records, 'exact_search'),
    findSymbol: latency(records, 'find_symbol'),
    uniqueClients: knownClients.size
  }
}

export function summarizeAudit(inputRecords, { since, invalidLines = 0 } = {}) {
  const records = inputRecords.filter((record) => {
    if (!record || typeof record !== 'object' || typeof record.tool !== 'string') return false
    if (!since) return true
    const date = String(record.at || '').slice(0, 10)
    return /^\d{4}-\d{2}-\d{2}$/u.test(date) && date >= since
  })
  const grouped = new Map()
  const byTarget = new Map()
  for (const record of records) {
    if (!grouped.has(record.tool)) grouped.set(record.tool, [])
    grouped.get(record.tool).push(record)
    const target = typeof record.target === 'string' && record.target.trim()
      ? record.target.trim()
      : '(unknown)'
    if (!byTarget.has(target)) byTarget.set(target, [])
    byTarget.get(target).push(record)
  }
  const tools = Object.fromEntries([...grouped.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([tool, items]) => [tool, stats(items)]))
  const targets = Object.fromEntries([...byTarget.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([target, items]) => [target, goalSummary(items)]))
  return {
    since: since || null,
    invalidLines,
    totalCalls: records.length,
    goals: goalSummary(records),
    tools,
    targets
  }
}

function seconds(value) {
  return value == null ? '—' : (value / 1000).toFixed(2)
}

function clientBreakdown(clients) {
  return Object.entries(clients)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([client, count]) => `${client}: ${count}`)
    .join(', ') || '—'
}

function errorBreakdown(codes) {
  return codes.map(([code, count]) => `${code} (${count})`).join(', ') || '—'
}

export function renderMarkdown(report) {
  const lines = [
    `# Dev Host audit report${report.since ? ` (since ${report.since})` : ''}`,
    '',
    '| Tool | Calls | Errors | Median (s) | p95 (s) | Mean respChars | Top error codes | Clients |',
    '|---|---:|---:|---:|---:|---:|---|---|'
  ]
  for (const [tool, item] of Object.entries(report.tools)) {
    lines.push(`| ${tool} | ${item.calls} | ${item.errorPercent.toFixed(1)}% | ${seconds(item.medianMs)} | ${seconds(item.p95Ms)} | ${item.meanRespChars ?? '—'} | ${errorBreakdown(item.topErrorCodes)} | ${clientBreakdown(item.clients)} |`)
  }
  const goals = report.goals
  lines.push(
    '',
    '## Goal summary',
    '',
    `- Overall errors: ${goals.errorPercent.toFixed(1)}% (target <2%; ${goals.calls} calls)`,
    `- Invalid audit lines: ${report.invalidLines ?? 0}`,
    `- read_range p50/p95: ${seconds(goals.readRange.p50Ms)} / ${seconds(goals.readRange.p95Ms)} s`,
    `- exact_search p50/p95: ${seconds(goals.exactSearch.p50Ms)} / ${seconds(goals.exactSearch.p95Ms)} s`,
    `- find_symbol p95: ${seconds(goals.findSymbol.p95Ms)} s`,
    `- Unique clients: ${goals.uniqueClients}`,
    '',
    '## By target',
    '',
    '| Target | Calls | Errors | read_range p50/p95 (s) | exact_search p50/p95 (s) | find_symbol p95 (s) | Unique clients |',
    '|---|---:|---:|---:|---:|---:|---:|'
  )
  for (const [target, item] of Object.entries(report.targets)) {
    lines.push(`| ${target} | ${item.calls} | ${item.errorPercent.toFixed(1)}% | ${seconds(item.readRange.p50Ms)} / ${seconds(item.readRange.p95Ms)} | ${seconds(item.exactSearch.p50Ms)} / ${seconds(item.exactSearch.p95Ms)} | ${seconds(item.findSymbol.p95Ms)} | ${item.uniqueClients} |`)
  }
  return lines.join('\n') + '\n'
}

function defaultAuditFile() {
  const base = resolveStateDirectory()
  return path.join(base, 'audit.jsonl')
}

export function parseArgs(args) {
  const options = { file: defaultAuditFile(), since: null, json: false }
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (arg === '--json') options.json = true
    else if (arg === '--file') {
      if (!args[index + 1]) throw new Error('--file requires a path')
      options.file = args[++index]
    } else if (arg === '--since') {
      const value = args[++index]
      if (!value || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) {
        throw new Error('--since must be YYYY-MM-DD')
      }
      options.since = value
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }
  return options
}

async function main(args) {
  const options = parseArgs(args)
  const content = await readFile(options.file, 'utf8')
  let invalidLines = 0
  const records = []
  for (const line of content.split(/\r?\n/u)) {
    if (!line.trim()) continue
    try {
      records.push(JSON.parse(line))
    } catch {
      invalidLines += 1
    }
  }
  const report = summarizeAudit(records, { since: options.since, invalidLines })
  process.stdout.write(options.json
    ? JSON.stringify(report, null, 2) + '\n'
    : renderMarkdown(report))
}

if (process.argv[1]) {
  try {
    const invokedPath = realpathSync(process.argv[1])
    const modulePath = realpathSync(fileURLToPath(import.meta.url))
    const normalize = (value) => process.platform === 'win32' ? value.toLowerCase() : value
    if (normalize(invokedPath) === normalize(modulePath)) {
      main(process.argv.slice(2)).catch((error) => {
        process.stderr.write(`${error.message}\n`)
        process.exitCode = 1
      })
    }
  } catch {
    // Missing or unresolved argv[1] means this module was not directly invoked.
  }
}
