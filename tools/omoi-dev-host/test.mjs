#!/usr/bin/env node
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { realpathSync, rmSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
// Source-level tests must never default to a different installed checkout.
process.env.OMOI_PROJECT_ROOT = path.resolve(here, '../..')
const testStateDir =
  await mkdtemp(
    path.join(
      os.tmpdir(),
      'devhost-test-'
    )
  )

process.env.OMOI_DEV_HOST_STATE_DIR =
  testStateDir
process.env.OMOI_DEV_HOST_DISABLE_AUDIT = '1'
process.once('exit', () => rmSync(testStateDir, { recursive: true, force: true, maxRetries: 3 }))
const {handleRequest, PROJECT_ROOT} = await import('./core.mjs')

const {
  approveProposalLocal
} = await import('./write-policy.mjs')

let passed = 0

async function check(name, fn) {
  try {
    await fn()
    passed += 1
    console.log('PASS:', name)
  } catch (error) {
    console.error('FAIL:', name)
    throw error
  }
}

async function capture(command, args) {
  return await new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: PROJECT_ROOT,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      stdout += chunk
    })
    child.stderr.on('data', (chunk) => {
      stderr += chunk
    })
    child.once('error', reject)
    child.once('close', (code) => {
      if (code !== 0) {
        reject(new Error(`${command} exited ${code}: ${stderr.trim()}`))
        return
      }
      resolve(stdout.trim())
    })
  })
}

await check('project_state returns local Git state', async () => {
  const expectedBranch = await capture('git', ['branch', '--show-current'])
  const expectedHead = await capture('git', ['rev-parse', '--short', 'HEAD'])
  const expectedHeadSha = await capture('git', ['rev-parse', 'HEAD'])
  const result = await handleRequest({ id: 1, version: 1, tool: 'project_state', args: {} })
  assert.equal(result.ok, true)
  assert.equal(result.result.root, realpathSync.native(PROJECT_ROOT))
  assert.equal(result.result.git.branch, expectedBranch)
  assert.equal(result.result.git.head, expectedHead)
  assert.equal(typeof result.result.git.dirty, 'boolean')
  assert.ok(Array.isArray(result.result.git.status))
  assert.match(result.result.git.head, /^[0-9a-f]{7,}$/)
  const { ageMs, ...freshness } = result.freshness
  assert.equal(typeof ageMs, 'number')
  assert.ok(ageMs >= 0)
  assert.deepEqual(freshness, {
    headSha: expectedHeadSha,
    indexedSha: expectedHeadSha,
    stale: false,
    worktree: PROJECT_ROOT,
    branch: expectedBranch,
    behindOriginMain: result.freshness.behindOriginMain,
    warnings: result.freshness.behindOriginMain
      ? ['Local branch is behind origin/main; fetch was not run automatically.']
      : []
  })
})

await check('read_range reads approved project file', async () => {
  const result = await handleRequest({
    id: 2,
    version: 1,
    tool: 'read_range',
    args: { path: 'package.json', start: 1, end: 12 }
  })
  assert.equal(result.ok, true)
  assert.equal(result.freshness.stale, false)
  assert.equal(result.freshness.indexedSha, result.freshness.headSha)
  assert.match(result.result.text, /"name": "devhost-mcp"/i)
})

await check('read_range blocks traversal', async () => {
  const result = await handleRequest({
    id: 3,
    version: 1,
    tool: 'read_range',
    args: { path: '..\\..\\Users\\example-user\\NTUSER.DAT', start: 1, end: 2 }
  })
  assert.equal(result.ok, false)
  assert.match(result.error.message, /escapes approved project root/i)
})

await check('read_range blocks absolute paths', async () => {
  const result = await handleRequest({
    id: 4,
    version: 1,
    tool: 'read_range',
    args: { path: 'C:\\Windows\\win.ini', start: 1, end: 2 }
  })
  assert.equal(result.ok, false)
  assert.match(result.error.message, /absolute paths/i)
})

await check('exact_search searches a scoped package manifest', async () => {
  const result = await handleRequest({
    id: 5,
    version: 1,
    tool: 'exact_search',
    args: { query: 'devhost-mcp', scope: 'package.json' }
  })
  assert.equal(result.ok, true)
  assert.ok(result.result.matches.length > 0)
})

await check('exact_search returns a compact page with continuation metadata', async () => {
  const first = await handleRequest({
    id: '5-page-1',
    version: 1,
    tool: 'exact_search',
    args: {
      query: 'import ',
      scope: 'tools/omoi-dev-host',
      limit: 1
    }
  })

  assert.equal(first.ok, true)
  assert.equal(first.result.offset, 0)
  assert.equal(first.result.limit, 1)
  assert.equal(first.result.returned, 1)
  assert.equal(first.result.matches.length, 1)
  assert.equal(first.result.hasMore, true)
  assert.equal(first.result.nextOffset, 1)
  assert.ok(first.result.capturedMatches > 1)
  assert.equal(
    typeof first.result.totalMatchesExact,
    'boolean'
  )

  const second = await handleRequest({
    id: '5-page-2',
    version: 1,
    tool: 'exact_search',
    args: {
      query: 'import ',
      scope: 'tools/omoi-dev-host',
      limit: 1,
      offset: first.result.nextOffset
    }
  })

  assert.equal(second.ok, true)
  assert.equal(second.result.offset, 1)
  assert.equal(second.result.matches.length, 1)
  assert.notEqual(
    second.result.matches[0],
    first.result.matches[0]
  )
})

await check('git_diff ignores an untracked source fixture', async () => {
  const relativePath = `tools/omoi-dev-host/test-fixture-${process.pid}.mjs`
  const target = path.join(PROJECT_ROOT, relativePath)
  await writeFile(target, 'export const untrackedFixture = true\n', 'utf8')
  try {
    const first = await handleRequest({
      id: '5-diff-page-1',
      version: 1,
      tool: 'git_diff',
      args: {
        path: relativePath,
        limit: 40
      }
    })

    assert.equal(first.ok, true)
    assert.equal(first.result.offset, 0)
    assert.equal(first.result.returnedLines, 0)
    assert.equal(first.result.changedFiles, 0)
    assert.deepEqual(first.result.files, [])
    assert.equal(first.result.hasMore, false)
  } finally {
    await rm(target, { force: true })
  }
})

await check('find_symbol supports semantic and lexical results', async () => {
  const result = await handleRequest({
    id: 6,
    version: 1,
    tool: 'find_symbol',
    args: {
      query: 'resolveProjectRoot',
      scope: 'tools/omoi-dev-host/project-target.mjs',
      precise: true
    }
  })
  assert.equal(result.ok, true)
  assert.ok(['serena-lsp', 'lexical-fallback'].includes(result.result.backend))
  assert.ok(JSON.stringify(result.result.matches).includes('resolveProjectRoot'))
})

await check('find_symbol defaults to indexed source symbols', async () => {
  const result = await handleRequest({
    id: '6-indexed',
    version: 1,
    tool: 'find_symbol',
    args: {
      query: 'resolveProjectRoot',
      scope: 'tools/omoi-dev-host/project-target.mjs'
    }
  })
  assert.equal(result.ok, true)
  assert.equal(result.result.backend, 'index')
  assert.ok(
    result.result.matches.some(
        (item) =>
        item.name === 'resolveProjectRoot' &&
        item.path &&
        item.line > 0
    )
  )
})

await check('find_references returns semantic or lexical results', async () => {
  const result = await handleRequest({
    id: '6b',
    version: 1,
    tool: 'find_references',
    args: {
      query: 'resolveProjectRoot',
      scope: 'tools/omoi-dev-host'
    }
  })
  assert.equal(result.ok, true)
  assert.ok(['serena-lsp', 'lexical-fallback'].includes(result.result.backend))
  if (result.result.backend === 'lexical-fallback') assert.ok(Array.isArray(result.result.matches))
  else {
    assert.ok(result.result.references !== null && typeof result.result.references === 'object')
    assert.equal(result.result.symbol?.name_path, 'resolveProjectRoot')
  }
})

await check('symbol_overview handles optional Serena availability', async () => {
  const result = await handleRequest({
    id: '6c',
    version: 1,
    tool: 'symbol_overview',
    args: {
      path: 'tools/omoi-dev-host/project-target.mjs',
      depth: 1
    }
  })
  if (result.ok) assert.equal(result.result.backend, 'serena-lsp')
  else assert.ok(result.error.message || result.error.code)
})

await check('file_diagnostics handles optional Serena availability', async () => {
  const result = await handleRequest({
    id: '6d',
    version: 1,
    tool: 'file_diagnostics',
    args: {
      path: 'tools/omoi-dev-host/project-target.mjs',
      minSeverity: 2
    }
  })
  if (result.ok) assert.equal(typeof result.result.diagnostics, 'object')
  else assert.ok(result.error.message || result.error.code)
})

await check('project_write_status is approval-required and non-automatic', async () => {
  const result = await handleRequest({
    id: 'write-status',
    version: 1,
    tool: 'project_write_status',
    args: {}
  })
  assert.equal(result.ok, true)
  assert.equal(result.result.mode, 'approval-required')
  assert.equal(result.result.automaticWrites, false)
})

await check('PROJECT_WRITE requires local approval and supports rollback', async () => {
  const relativePath =
    'tools/omoi-dev-host/.write-tier-test.txt'
  const absolutePath =
    path.join(PROJECT_ROOT, relativePath)

  await writeFile(
    absolutePath,
    'before\n',
    'utf8'
  )

  try {
    const prepared = await handleRequest({
      id: 'write-prepare',
      version: 1,
      tool: 'prepare_project_write',
      args: {
        path: relativePath,
        content: 'after\n'
      }
    })

    assert.equal(prepared.ok, true)
    assert.equal(prepared.capability, 'PROJECT_WRITE')
    assert.equal(prepared.result.status, 'pending')
    assert.match(prepared.result.diff, /before/)
    assert.match(prepared.result.diff, /after/)
    assert.equal(
      await readFile(absolutePath, 'utf8'),
      'before\n'
    )

    const denied = await handleRequest({
      id: 'write-denied',
      version: 1,
      tool: 'apply_project_write',
      args: {
        proposalId: prepared.result.id
      }
    })

    assert.equal(denied.ok, false)
    assert.equal(
      denied.error.code,
      'WRITE_APPROVAL_REQUIRED'
    )

    await approveProposalLocal(
      prepared.result.id
    )

    const applied = await handleRequest({
      id: 'write-apply',
      version: 1,
      tool: 'apply_project_write',
      args: {
        proposalId: prepared.result.id
      }
    })

    assert.equal(applied.ok, true)
    assert.equal(applied.result.status, 'applied')
    assert.equal(
      await readFile(absolutePath, 'utf8'),
      'after\n'
    )

    const rolledBack = await handleRequest({
      id: 'write-rollback',
      version: 1,
      tool: 'rollback_project_write',
      args: {
        proposalId: prepared.result.id
      }
    })

    assert.equal(rolledBack.ok, true)
    assert.equal(
      rolledBack.result.status,
      'rolled_back'
    )
    assert.equal(
      await readFile(absolutePath, 'utf8'),
      'before\n'
    )
  } finally {
    await rm(
      absolutePath,
      { force: true }
    )
  }
})

await check('PROJECT_WRITE blocks managed and sensitive paths', async () => {
  for (const blockedPath of [
    '.git/config',
    'node_modules/test.txt',
    '.env',
    '.npmrc',
    'id_ed25519',
    'secret.pem'
  ]) {
    const result = await handleRequest({
      id: 'write-blocked-' + blockedPath,
      version: 1,
      tool: 'prepare_project_write',
      args: {
        path: blockedPath,
        content: 'blocked\n'
      }
    })

    assert.equal(result.ok, false)
    assert.equal(
      result.error.code,
      'WRITE_PATH_BLOCKED'
    )
  }
})

await check('PROJECT_WRITE rejects stale base before apply', async () => {
  const relativePath =
    'tools/omoi-dev-host/.write-tier-stale-test.txt'
  const absolutePath =
    path.join(PROJECT_ROOT, relativePath)

  await writeFile(
    absolutePath,
    'base-a\n',
    'utf8'
  )

  try {
    const prepared = await handleRequest({
      id: 'write-stale-prepare',
      version: 1,
      tool: 'prepare_project_write',
      args: {
        path: relativePath,
        content: 'proposal\n'
      }
    })

    assert.equal(prepared.ok, true)

    await approveProposalLocal(
      prepared.result.id
    )

    await writeFile(
      absolutePath,
      'base-b\n',
      'utf8'
    )

    const result = await handleRequest({
      id: 'write-stale-apply',
      version: 1,
      tool: 'apply_project_write',
      args: {
        proposalId: prepared.result.id
      }
    })

    assert.equal(result.ok, false)
    assert.equal(
      result.error.code,
      'WRITE_BASE_CHANGED'
    )
    assert.equal(
      await readFile(absolutePath, 'utf8'),
      'base-b\n'
    )
  } finally {
    await rm(
      absolutePath,
      { force: true }
    )
  }
})

await check('PROJECT_WRITE create rollback removes only its own created file', async () => {
  const relativePath =
    'tools/omoi-dev-host/.write-tier-create-test.txt'
  const absolutePath =
    path.join(PROJECT_ROOT, relativePath)

  await rm(
    absolutePath,
    { force: true }
  )

  const prepared = await handleRequest({
    id: 'write-create-prepare',
    version: 1,
    tool: 'prepare_project_write',
    args: {
      path: relativePath,
      content: 'created\n'
    }
  })

  assert.equal(prepared.ok, true)
  assert.equal(
    prepared.result.operation,
    'create'
  )

  await approveProposalLocal(
    prepared.result.id
  )

  const applied = await handleRequest({
    id: 'write-create-apply',
    version: 1,
    tool: 'apply_project_write',
    args: {
      proposalId: prepared.result.id
    }
  })

  assert.equal(applied.ok, true)
  assert.equal(
    await readFile(absolutePath, 'utf8'),
    'created\n'
  )

  const rolledBack = await handleRequest({
    id: 'write-create-rollback',
    version: 1,
    tool: 'rollback_project_write',
    args: {
      proposalId: prepared.result.id
    }
  })

  assert.equal(rolledBack.ok, true)

  await assert.rejects(
    readFile(absolutePath, 'utf8'),
    (error) => error?.code === 'ENOENT'
  )
})

await check('context_index_status exposes incremental source index', async () => {
  const result = await handleRequest({
    id: 'context-index-status',
    version: 1,
    tool: 'context_index_status',
    args: {}
  })
  assert.equal(result.ok, true)
  assert.equal(result.capability, 'READ_AUTO')
  assert.ok(result.result.files > 0)
  assert.ok(
    result.result.features.includes(
      'dependency graph'
    )
  )
})

await check('refresh_context_index is an allowlisted VERIFY_AUTO operation', async () => {
  const result = await handleRequest({
    id: 'context-index-refresh',
    version: 1,
    tool: 'refresh_context_index',
    args: {}
  })
  assert.equal(result.ok, true)
  assert.equal(result.capability, 'VERIFY_AUTO')
  assert.ok(result.result.files > 0)
})

await check('context_bundle returns compact package source context', async () => {
  const result = await handleRequest({
    id: 'context-bundle',
    version: 1,
    tool: 'context_bundle',
    args: {
      subsystem: 'dev-workflow',
      symbol: 'resolveProjectRoot',
      tokenBudget: 4000,
      maxFiles: 6
    }
  })
  assert.equal(result.ok, true)
  assert.equal(result.capability, 'READ_AUTO')
  assert.equal(
    result.result.backend,
    'context-engine-v1'
  )
  assert.ok(result.result.contextPack || result.result.contextPackError)
  assert.ok(Array.isArray(result.result.selectedFiles))
})

await check('subsystem_context returns ranked repo map and scoped files', async () => {
  const result = await handleRequest({
    id: 7,
    version: 1,
    tool: 'subsystem_context',
    args: { name: 'dev-workflow' }
  })
  assert.equal(result.ok, true)
  assert.equal(result.result.name, 'dev-workflow')
  assert.ok(result.result.files.length > 0)
  assert.equal(
    result.result.repoMap.backend,
    'context-index-v1'
  )
  assert.ok(
    result.result.repoMap.selected.length > 0
  )
})

await check('unknown tools fail closed', async () => {
  const result = await handleRequest({
    id: 8,
    version: 1,
    tool: 'run_any_powershell',
    args: { command: 'whoami' }
  })
  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'UNKNOWN_TOOL')
})

await check('project_doctor sees required local tools', async () => {
  const result = await handleRequest({
    id: 9,
    version: 1,
    tool: 'project_doctor',
    args: {}
  })
  assert.equal(result.ok, true)
  for (const key of ['node', 'npm', 'git']) {
    assert.ok(result.result.tools[key], key + ' missing from project_doctor')
  }
  for (const key of ['rg', 'repomix', 'astGrep', 'serena']) {
    assert.ok(Object.hasOwn(result.result.tools, key), key + ' missing from project_doctor')
  }
})

await check('verify_subsystem runs only allowlisted verification', async () => {
  const result = await handleRequest({
    id: 10,
    version: 1,
    tool: 'verify_subsystem',
    args: { name: 'dev-workflow' }
  })
  assert.equal(result.ok, true)
  assert.equal(result.result.ok, true)
  assert.ok(result.result.checks.some((item) => item.name === 'typecheck'))
  assert.ok(result.result.checks.some((item) => item.name === 'syntax-check'))
  assert.ok(result.result.checks.some((item) => item.name === 'context-engine'))
})

console.log('Dev Host core: ' + passed + ' PASS')
// Run physical per-file-cap and capture-pagination regressions in the
// canonical dev-host gate, not only as an opt-in standalone QA script.
await import('./exact-search-completeness.test.mjs')
