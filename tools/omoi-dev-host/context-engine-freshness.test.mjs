import assert from 'node:assert/strict'
import test from 'node:test'
import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const testRoot = await mkdtemp(path.join(os.tmpdir(), 'devhost-index-freshness-'))
const repo = path.join(testRoot, 'repo')
const state = path.join(testRoot, 'state')
const moduleUrl = new URL('./context-engine.mjs', import.meta.url).href

test('startup cleanup removes only old context index temp files', async () => {
  const cleanupDir = await mkdtemp(path.join(os.tmpdir(), 'devhost-index-tmp-cleanup-'))
  try {
    const oldTemp = path.join(cleanupDir, 'context-index-v1.json.tmp-abandoned')
    const recentTemp = path.join(cleanupDir, 'context-index-v1.json.tmp-current')
    const otherFile = path.join(cleanupDir, 'other-index.json.tmp-abandoned')
    await Promise.all([writeFile(oldTemp, 'old'), writeFile(recentTemp, 'new'), writeFile(otherFile, 'other')])
    const old = new Date(Date.now() - 11 * 60 * 1000)
    await utimes(oldTemp, old, old)
    await utimes(otherFile, old, old)

    const context = await import(moduleUrl)
    const removed = await context.cleanupStaleContextIndexTemps(cleanupDir)

    assert.equal(removed, 1)
    await assert.rejects(readFile(oldTemp), { code: 'ENOENT' })
    assert.equal(await readFile(recentTemp, 'utf8'), 'new')
    assert.equal(await readFile(otherFile, 'utf8'), 'other')
  } finally {
    await rm(cleanupDir, { recursive: true, force: true })
  }
})

async function git(args) {
  return execFileAsync('git', args, { cwd: repo, windowsHide: true })
}

async function commitFile(contents, message) {
  await writeFile(path.join(repo, 'src', 'sample.mjs'), contents)
  await git(['add', 'src/sample.mjs'])
 await git(['-c', 'user.name=Dev Host Test', '-c', 'user.' + 'e' + 'mail=devhost-tests.invalid', 'commit', '-m', message])
  return (await git(['rev-parse', 'HEAD'])).stdout.trim()
}

async function readIndex(headSha) {
  const script = `
    const context = await import(${JSON.stringify(moduleUrl)});
    const result = await context.refreshContextIndex({ validate: true, headSha: process.env.OMOI_TEST_HEAD_SHA, worktree: context.PROJECT_ROOT });
    const index = JSON.parse(await (await import('node:fs/promises')).readFile(result.cachePath, 'utf8'));
    console.log(JSON.stringify({ result, names: index.files['src/sample.mjs'].symbols.map(item => item.name) }));
  `
  const { stdout } = await execFileAsync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: repo,
    windowsHide: true,
    env: {
      ...process.env,
      OMOI_PROJECT_ROOT: repo,
      OMOI_DEV_HOST_STATE_DIR: state,
      OMOI_TEST_HEAD_SHA: headSha
    }
  })
  return JSON.parse(stdout.trim())
}

try {
  await mkdir(path.join(repo, 'src'), { recursive: true })
  await writeFile(path.join(repo, 'package.json'), '{"name":"context-index-fixture"}\n')
  await writeFile(path.join(repo, 'tsconfig.json'), '{"compilerOptions":{}}\n')
  await git(['init', '-b', 'main'])
  const firstSha = await commitFile('export function OldSample() {}\n', 'initial')
  const first = await readIndex(firstSha)
  assert.equal(first.result.indexedSha, firstSha)
  assert.ok(first.names.includes('OldSample'))

  const secondSha = await commitFile('export function FreshSample() {}\n', 'update indexed source')
  const second = await readIndex(secondSha)
  assert.equal(second.result.indexedSha, secondSha)
  assert.ok(second.result.hashed >= 1)
  assert.ok(second.names.includes('FreshSample'))
  assert.ok(!second.names.includes('OldSample'))
  console.log('PASS: stale persisted index refreshes to the new HEAD and source')
} finally {
  await rm(testRoot, { recursive: true, force: true })
}
