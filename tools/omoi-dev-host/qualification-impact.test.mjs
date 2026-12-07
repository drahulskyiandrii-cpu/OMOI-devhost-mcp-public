import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

test('qualification impact follows all transitive test dependents and refreshes changed aliases', async () => {
  const root = mkdtempSync(join(tmpdir(), 'devhost-impact-'))
  const state = mkdtempSync(join(tmpdir(), 'devhost-impact-state-'))
  process.env.OMOI_PROJECT_ROOT = root
  process.env.OMOI_DEV_HOST_STATE_DIR = state
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true })
    assert.equal(result.status, 0, result.stderr)
  }
  try {
    git('init', '-q')
    mkdirSync(join(root, 'src'), { recursive: true })
    writeFileSync(join(root, 'src/a.ts'), 'export const value = 1\n')
    writeFileSync(join(root, 'src/b.ts'), "export { value } from '@source'\n")
    writeFileSync(join(root, 'src/other.ts'), 'export const value = 2\n')
    writeFileSync(join(root, 'src/b.test.ts'), "import { value } from './b'\nvoid value\n")
    const config = target => JSON.stringify({ compilerOptions: {
      baseUrl: '.', paths: { '@source': [target] } } })
    writeFileSync(join(root, 'tsconfig.json'), config('src/a.ts'))
    git('add', '.')
    const context = await import('./context-engine.mjs')
    assert.equal(typeof context.qualificationImpact, 'function', 'missing qualification graph API')
    const first = await context.qualificationImpact({ paths: ['src/a.ts'] })
    assert.ok(first.files.includes('src/b.test.ts'))
    assert.deepEqual(first.tests, ['src/b.test.ts'])
    writeFileSync(join(root, 'tsconfig.json'), config('src/other.ts'))
    const changed = await context.qualificationImpact({ paths: ['src/other.ts'] })
    assert.ok(changed.tests.includes('src/b.test.ts'), 'stale resolver discarded new alias')
    const old = await context.qualificationImpact({ paths: ['src/a.ts'] })
    assert.deepEqual(old.tests, [])
    const missing = await context.qualificationImpact({ paths: ['src/new.ts'] })
    assert.deepEqual(missing.missing, ['src/new.ts'])
  } finally {
    rmSync(root, { recursive: true, force: true })
    rmSync(state, { recursive: true, force: true })
  }
})
