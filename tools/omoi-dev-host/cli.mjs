#!/usr/bin/env node
import { handleRequest, listTools } from './core.mjs'

function parseArgs(raw) {
  if (!raw) return {}
  try {
    return JSON.parse(raw)
  } catch {
    return { name: raw }
  }
}

const [, , tool, rawArgs] = process.argv

if (!tool || tool === '--help' || tool === '-h') {
  console.log(JSON.stringify({
    protocol: 1,
    usage: 'node cli.mjs <tool> [json-args]',
    tools: listTools()
  }, null, 2))
  process.exit(0)
}

const args = parseArgs(rawArgs)
const response = await handleRequest({
  id: 'cli-' + Date.now(),
  version: 1,
  tool,
  args
})

console.log(JSON.stringify(response, null, 2))
process.exit(response.ok ? 0 : 1)
