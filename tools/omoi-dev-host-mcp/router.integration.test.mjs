import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import test from 'node:test'

const execFileAsync = promisify(execFile)
const here = path.dirname(fileURLToPath(import.meta.url))
const serverPath = path.join(here, 'server.mjs')
const originalTools = [
  'project_state', 'project_doctor', 'subsystem_context', 'exact_search',
  'find_symbol', 'find_references', 'symbol_overview', 'file_diagnostics',
  'context_index_status', 'refresh_context_index', 'repo_map', 'changed_symbols',
  'impact_context', 'related_tests', 'structural_search', 'build_context_pack',
  'context_bundle', 'project_write_status', 'prepare_project_write',
  'apply_project_write', 'rollback_project_write', 'read_range', 'read_ranges', 'git_status',
  'git_diff', 'verify_subsystem', 'list_targets', 'capability'
]

test('server routes exact_search to the selected worktree and preserves tool compatibility', async () => {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
  const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js')

  const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'devhost-devhost-router-mcp-'))
  const repoRoot = path.join(tempRoot, 'repo-main')
  const branchRoot = path.join(tempRoot, 'repo-feature')
  const stateRoot = path.join(tempRoot, 'state')
  await mkdir(repoRoot)
  await mkdir(stateRoot)

  async function git(args, cwd = repoRoot) {
    return execFileAsync('git', args, { cwd, windowsHide: true, timeout: 10_000 })
  }

  let client
  try {
    await git(['init', '--initial-branch=main'])
    await git(['config', 'user.name', 'Dev Host MCP Tests'])
 await git(['config', 'user.' + 'e' + 'mail', 'devhost-mcp-tests.invalid'])
    await writeFile(path.join(repoRoot, 'only-main.js'), 'const marker = "router_marker_main_7c51"\n')
    await git(['add', 'only-main.js'])
    await git(['commit', '-m', 'main fixture'])
    await git(['worktree', 'add', '-b', 'feature/router-test', branchRoot])
    await writeFile(path.join(branchRoot, 'only-feature.js'), 'const marker = "router_marker_feature_7c51"\n')

    const childEnv = Object.fromEntries(
      Object.entries(process.env).filter(([, value]) => typeof value === 'string')
    )
    Object.assign(childEnv, {
      OMOI_PROJECT_ROOT: repoRoot,
      OMOI_DEV_HOST_STATE_DIR: stateRoot,
      OMOI_DEV_HOST_DISABLE_AUDIT: '1',
      GIT_OPTIONAL_LOCKS: '0'
    })
    delete childEnv.OMOI_PROJECT_BRANCH
    delete childEnv.OMOI_DEVHOST_FOLLOW_CWD
    delete childEnv.OMOI_DEVHOST_PROFILE
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [serverPath],
      cwd: branchRoot,
      env: childEnv,
      stderr: 'pipe'
    })
    client = new Client({ name: 'devhost-router-test', version: '1.0.0' })
    await client.connect(transport)

    const listed = await client.listTools()
    const names = new Set(listed.tools.map(tool => tool.name))
    for (const name of originalTools) assert.ok(names.has(name), `${name} missing`)
    assert.ok(names.has('list_targets'))
    const diagnosticsTool = listed.tools.find(tool => tool.name === 'file_diagnostics')
    assert.equal(diagnosticsTool.inputSchema.properties.worktree.type, 'string')
    assert.equal(listed.tools.find(tool => tool.name === 'find_symbol').inputSchema.properties.precise.type, 'boolean')
    assert.equal(listed.tools.find(tool => tool.name === 'exact_search').inputSchema.properties.context.maximum, 5)

    const mainSearch = await client.callTool({
      name: 'exact_search', arguments: { query: 'router_marker_main_7c51', scope: 'only-main.js' }
    })
    assert.equal(mainSearch.isError, undefined)
    assert.match(mainSearch.content[0].text, /only-main\.js/)
    assert.doesNotMatch(mainSearch.content[0].text, /only-feature\.js/)

    const featureSearch = await client.callTool({
      name: 'exact_search', arguments: {
        query: 'router_marker_feature_7c51', scope: 'only-feature.js', worktree: 'feature/router-test'
      }
    })
    assert.equal(featureSearch.isError, undefined)
    assert.match(featureSearch.content[0].text, /only-feature\.js/)

    const featureRanges = await client.callTool({
      name: 'read_ranges',
      arguments: {
        ranges: [{ path: 'only-feature.js', start: 1, end: 1 }],
        max_chars: 50,
        worktree: 'feature/router-test'
      }
    })
    assert.equal(featureRanges.isError, undefined, featureRanges.content?.[0]?.text)
    assert.match(featureRanges.content[0].text, /router_marker_feature_7c51/)

    const targetList = await client.callTool({ name: 'list_targets', arguments: {} })
    assert.equal(targetList.isError, undefined)
    assert.match(targetList.content[0].text, /feature\/router-test/)

    await client.close()
    const followCwdTransport = new StdioClientTransport({
      command: process.execPath,
      args: [serverPath],
      cwd: branchRoot,
      env: { ...childEnv, OMOI_DEVHOST_FOLLOW_CWD: '1' },
      stderr: 'pipe'
    })
    client = new Client({ name: 'devhost-router-cwd-test', version: '1.0.0' })
    await client.connect(followCwdTransport)
    const cwdSearch = await client.callTool({
      name: 'exact_search',
      arguments: { query: 'router_marker_feature_7c51', scope: 'only-feature.js' }
    })
    assert.equal(cwdSearch.isError, undefined)
    assert.match(cwdSearch.content[0].text, /only-feature\.js/)
  } finally {
    await client?.close().catch(() => {})
    await rm(tempRoot, { recursive: true, force: true })
  }
})
