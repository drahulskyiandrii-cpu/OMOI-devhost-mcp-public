#!/usr/bin/env node
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'devhost-context-test-'))
const projectRoot = path.join(tempRoot, 'project')
const stateRoot = path.join(tempRoot, 'state')
await mkdir(path.join(projectRoot, 'src'), { recursive: true })
await mkdir(path.join(projectRoot, 'test'), { recursive: true })
await mkdir(stateRoot)
await writeFile(path.join(projectRoot, 'src', 'feature.ts'), 'export class Greeting { greet() { return "hello" } }\n')
await writeFile(path.join(projectRoot, 'src', 'consumer.ts'), 'import { Greeting } from "./feature.js"\nexport const greeting = new Greeting()\n')
await writeFile(path.join(projectRoot, 'test', 'feature.test.ts'), 'import { Greeting } from "../src/feature.js"\nexport const sample = new Greeting()\n')
await execFileAsync('git', ['init', '-q'], { cwd: projectRoot, windowsHide: true })
await execFileAsync('git', ['config', 'user.name', 'Dev Host Tests'], { cwd: projectRoot, windowsHide: true })
 await execFileAsync('git', ['config', 'user.' + 'e' + 'mail', 'devhost-tests.invalid'], { cwd: projectRoot, windowsHide: true })
await execFileAsync('git', ['add', '.'], { cwd: projectRoot, windowsHide: true })
await execFileAsync('git', ['commit', '-m', 'initial fixture'], { cwd: projectRoot, windowsHide: true })
const { stdout: baseShaRaw } = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: projectRoot, windowsHide: true })
const baseSha = baseShaRaw.trim()

process.env.OMOI_PROJECT_ROOT = projectRoot
process.env.OMOI_DEV_HOST_STATE_DIR = stateRoot
const context = await import('./context-engine.mjs')
let passed = 0

async function check(name, fn) {
  await fn()
  passed += 1
  console.log('PASS:', name)
}

try {
  await check('cold and warm refresh index tracked JS/TS fixtures', async () => {
    const cold = await context.refreshContextIndex({ force: true })
    assert.equal(cold.files, 3)
    assert.equal(cold.parsed, cold.hashed)
    assert.equal(cold.parsed, 3)
    assert.match(cold.cachePath, /context-index-v1\.json$/)
    assert.equal((await context.refreshContextIndex()).cache, 'memory-hit')
  })

  await check('repo_map ranks the referenced fixture class within budget', async () => {
    const result = await context.repoMap({ query: 'Greeting', mentionedIdents: ['Greeting'], tokenBudget: 1000 })
    assert.ok(result.estimatedTokens <= 1000)
    assert.equal(result.selected[0]?.file, 'src/feature.ts')
    assert.match(result.map, /Greeting/)
  })

  await check('impact and related-tests follow fixture imports', async () => {
    const impact = await context.impactContext({ symbol: 'Greeting', depth: 2, tokenBudget: 800 })
    assert.ok(impact.seeds.includes('src/feature.ts'))
    assert.ok(impact.dependents.length > 0)
    const related = await context.relatedTests({ symbol: 'Greeting' })
    assert.ok(related.tests.some(item => item.file === 'test/feature.test.ts'))
  })

  await check('related-tests still finds indexed tests when ripgrep is unavailable', async () => {
    const previousPath = process.env.PATH
    process.env.PATH = ''
    try {
      const related = await context.relatedTests({ symbol: 'Greeting' })
      assert.ok(related.tests.some(item => item.file === 'test/feature.test.ts'))
      assert.equal(related.backend, 'context-index-v1')
    } finally {
      if (previousPath === undefined) delete process.env.PATH
      else process.env.PATH = previousPath
    }
  })

  await check('structural_search reports availability or a clear missing-tool error', async () => {
    const query = { kind: 'class_declaration', language: 'ts', scope: 'src', maxMatches: 3 }
    try {
      const result = await context.structuralSearch(query)
      assert.equal(result.backend, 'ast-grep')
      assert.ok(Array.isArray(result.matches))
      assert.ok(Number.isInteger(result.totalMatches))
    } catch (error) {
      assert.match(error.message, /ast-grep is required for structural_search but is unavailable/)
    }
  })

  await check('structural_search gives a clear error when ast-grep is absent', async () => {
    const probe = path.join(tempRoot, 'missing-ast-grep.mjs')
    const contextModule = new URL('./context-engine.mjs', import.meta.url).href
    await writeFile(probe, `
      import { structuralSearch } from ${JSON.stringify(contextModule)}
      if (process.platform === 'win32') {
        process.execPath = ${JSON.stringify(path.join(tempRoot, 'missing-node.exe'))}
      }
      try {
        await structuralSearch({ kind: 'class_declaration', language: 'ts', scope: 'src' })
        throw new Error('expected structural_search to report the missing tool')
      } catch (error) {
        if (!/ast-grep is required for structural_search but is unavailable/.test(error.message)) throw error
        process.stdout.write(error.message)
      }
    `)
    const { stdout } = await execFileAsync(process.execPath, [probe], {
      cwd: projectRoot,
      windowsHide: true,
      env: {
        ...process.env,
        PATH: '',
        OMOI_PROJECT_ROOT: projectRoot,
        OMOI_DEV_HOST_STATE_DIR: stateRoot,
        OMOI_GLOBAL_NPM_ROOT: path.join(tempRoot, 'missing-global-tools')
      }
    })
    assert.match(stdout, /ast-grep is required for structural_search but is unavailable/)
  })

  await check('changed_symbols maps a fixture commit to its symbol', async () => {
    await writeFile(path.join(projectRoot, 'src', 'feature.ts'), 'export class Greeting { greet() { return "welcome" } }\n')
    await execFileAsync('git', ['add', 'src/feature.ts'], { cwd: projectRoot, windowsHide: true })
    await execFileAsync('git', ['commit', '-m', 'update fixture symbol'], { cwd: projectRoot, windowsHide: true })
    const changed = await context.changedSymbols({ base: baseSha, target: 'HEAD' })
    assert.equal(changed.changedFiles, 1)
    assert.ok(changed.changedSymbols > 0)
    assert.ok(changed.files.some(file => file.symbols.some(symbol => symbol.name === 'Greeting')))
  })

  await check('context_bundle returns bounded fixture context without optional tools', async () => {
    const result = await context.contextBundle({ symbol: 'Greeting', query: 'Greeting', tokenBudget: 2000, maxFiles: 3 })
    assert.equal(result.backend, 'context-engine-v1')
    assert.ok(result.repoMap.estimatedTokens <= 1000)
    assert.ok(result.selectedFiles.includes('src/feature.ts'))
  })

  await check('context tools reject paths outside the indexed project', async () => {
    await assert.rejects(context.structuralSearch({ kind: 'class_declaration', language: 'ts', scope: 'C:\\Windows' }), /Absolute paths are not accepted/)
    await assert.rejects(context.buildContextPack({ paths: ['../outside.ts'] }), /Indexed source path not found/)
    await assert.rejects(context.changedSymbols({ base: '--no-index', target: 'HEAD' }), /not a safe Git ref/)
  })
} finally {
  await rm(tempRoot, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 })
}

console.log(`Dev Host context engine: ${passed}/9 PASS`)
