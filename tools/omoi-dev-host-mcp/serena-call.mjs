#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const ALLOWED = new Set([
  'find_symbol',
  'find_referencing_symbols',
  'find_references',
  'get_symbols_overview',
  'get_diagnostics_for_file'
])

const projectRoot =
  path.resolve(
  process.env.OMOI_PROJECT_ROOT || process.cwd()
  )

const serenaExe =
  process.env.OMOI_SERENA_EXE ||
  path.join(
    process.env.USERPROFILE ||
      os.homedir(),
    '.local',
    'bin',
    process.platform === 'win32'
      ? 'serena.exe'
      : 'serena'
  )

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) {
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function parseTextContent(result) {
  const textParts = (result?.content || [])
    .filter((item) => item?.type === 'text')
    .map((item) => String(item.text || ''))

  if (textParts.length === 1) {
    try {
      return JSON.parse(textParts[0])
    } catch {
      return textParts[0]
    }
  }

  return textParts
}

const input = JSON.parse(await readStdin())
const tool = String(input?.tool || '')
const args = input?.args ?? {}

if (!ALLOWED.has(tool)) {
  throw new Error(
    'Serena helper tool is not allowed: ' +
      tool
  )
}

if (
  !args ||
  typeof args !== 'object' ||
  Array.isArray(args)
) {
  throw new Error(
    'Serena helper args must be an object'
  )
}

const transport =
  new StdioClientTransport({
    command: serenaExe,
    args: [
      'start-mcp-server',
      '--project',
      projectRoot,
      '--context',
      'ide-assistant',
      '--transport',
      'stdio',
      '--enable-web-dashboard',
      'false',
      '--open-web-dashboard',
      'false',
      '--enable-gui-log-window',
      'false',
      '--log-level',
      'ERROR'
    ],
    env: {
      ...process.env,
      OMOI_PROJECT_ROOT:
        projectRoot,
      PYTHONUTF8: '1'
    },
    stderr: 'pipe'
  })

// One total bounded SDK budget covers both MCP initialize AND callTool;
// SDK's independent default 60s request timers prematurely dropped valid
// Serena cold TypeScript indexes even while Main's 120s guard was active.
const configuredBudget=Number(process.env.OMOI_SERENA_SDK_TIMEOUT_MS)
const sdkBudget=Number.isSafeInteger(configuredBudget)&&configuredBudget>=1000&&configuredBudget<=115000
  ?configuredBudget:55000
const sdkDeadline=Date.now()+sdkBudget
const sdkOptions=()=>({timeout:Math.max(1000,sdkDeadline-Date.now())})

const client =
  new Client({
    name:
  'devhost-mcp-serena',
    version: '0.1.0'
  })

try {
  await client.connect(transport,sdkOptions())

  const callTool = async (name, arguments_) => {
    const result = await client.callTool({
      name,
      arguments: arguments_
    },undefined,sdkOptions())
    if (result?.isError) {
      throw new Error(String(parseTextContent(result) || 'Serena tool failed'))
    }
    return parseTextContent(result)
  }

  let result
  if (tool === 'find_references') {
    const query = String(args.query || '')
    const scope = String(args.scope || 'src')
    const symbols = await callTool('find_symbol', {
      name_path_pattern: query,
      relative_path: scope,
      include_body: false,
      include_info: false,
      substring_matching: false,
      max_matches: 40,
      max_answer_chars: 30_000
    })
    const candidates = Array.isArray(symbols)
      ? symbols.filter(item => item && item.kind !== 'File' && item.relative_path)
      : []
    const symbol = candidates.find(item => item.name_path === query) ||
      candidates.find(item => String(item.name_path).endsWith('/' + query)) ||
      candidates[0] || null
    if (!symbol) throw new Error('Serena found no symbol to reference')

    const relativePath = String(args.path || symbol.relative_path).replaceAll('\\', '/')
    if (path.isAbsolute(relativePath) || path.win32.isAbsolute(relativePath) ||
        path.posix.isAbsolute(relativePath) ||
        relativePath.split(/[\\/]+/u).some(segment => segment === '..')) {
      throw new Error('Serena returned an unsafe reference path')
    }
    const resolved = path.resolve(projectRoot, relativePath)
    const rel = path.relative(projectRoot, resolved)
    if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) {
      throw new Error('Serena returned a reference path outside the project')
    }
    const references = await callTool('find_referencing_symbols', {
      name_path: symbol.name_path,
      relative_path: relativePath,
      max_answer_chars: 60_000
    })
    result = { symbol, references }
  } else {
    result = await callTool(tool, args)
  }

  process.stdout.write(
    JSON.stringify({
      ok: true,
      tool,
      result
    })
  )
} finally {
  await client.close().catch(
    () => {}
  )
}
