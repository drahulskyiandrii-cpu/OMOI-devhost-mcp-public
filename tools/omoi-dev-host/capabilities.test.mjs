import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { readFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createCapabilityIndex, parseFrontmatter, recordCapabilityMiss } from './capabilities.mjs'

const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'devhost-capabilities-'))
const projectRoot = path.join(tempRoot, 'project')
const externalRoot = path.join(tempRoot, 'external')
const stateDir = path.join(tempRoot, 'state')
const indexes = []
const secretValues = ['mango-abcdefghijklmnop', 'orchid-abcdefghijklmnop', 'cedar-abcdefghijklmnop']
const testSecret = ['sk', '-', 'abcdefghijklmnop', 'qrstuvwxyz123456'].join('')
await mkdir(path.join(projectRoot, '.agents', 'skills', 'deploy-helper'), { recursive: true })
await mkdir(path.join(projectRoot, 'docs', 'rules'), { recursive: true })
await mkdir(externalRoot, { recursive: true })
await writeFile(path.join(projectRoot, '.agents', 'skills', 'deploy-helper', 'SKILL.md'), [
  '---',
  'name: Safe Deploy',
  'description: Deploy a service with a controlled rollout.',
  'triggers: [выкатка, релиз, deploy, rollout]',
  '---',
  'Use the deployment checklist and confirm service health.',
  `api_key=${testSecret}`,
  `"password": "${secretValues[0]}"`,
  `'api_key': '${secretValues[1]}'`,
  `token = ${secretValues[2]}`
].join('\n'))
await writeFile(path.join(projectRoot, 'docs', 'rules', 'database.md'), [
  '---',
  'name: Database migration rule',
  'description: Keep database changes reversible.',
  'triggers:',
  '  - migration',
  '  - миграция',
  'globs: [src/db/**, migrations/**]',
  '---',
  'Add a rollback path for every schema change.'
].join('\n'))
await writeFile(path.join(projectRoot, '.agents', 'skills', 'deploy-helper', 'private.md'),
  `api_key=${testSecret}`)
await writeFile(path.join(projectRoot, 'docs', 'rules', 'plain-token.md'), 'The word token appears here without any value.')
await writeFile(path.join(externalRoot, 'outside.md'), 'name: Outside\nnot in the default roots')

test.after(async () => { for (const index of indexes) index.close(); await rm(tempRoot, { recursive: true, force: true }) })

function makeIndex(options = {}) {
  const index = createCapabilityIndex({ projectRoot, stateDir: path.join(stateDir, `case-${indexes.length}`), ...options })
  indexes.push(index)
  return index
}

test('frontmatter parser supports scalar, inline list, and block list values', () => {
  const parsed = parseFrontmatter('---\nname: Example\ntriggers: [one, "two words"]\nglobs:\n  - src/**\n---\nBody')
  assert.deepEqual(parsed.metadata, { name: 'Example', triggers: ['one', 'two words'], globs: ['src/**'] })
  assert.equal(parsed.body, 'Body')
})

test('search ranks Russian skill triggers and file globs while bounding output', async () => {
  const index = makeIndex()
  const skill = await index.search({ query: 'выкатка', top_k: 5 })
  assert.equal(skill.results[0].name, 'Safe Deploy')
  assert.equal(skill.results[0].kind, 'skill')
  const rule = await index.search({ query: 'database', file_paths: ['src/db/schema.sql'] })
  assert.equal(rule.results[0].name, 'Database migration rule')
  const compact = await index.search({ query: 'deploy релиз migration schema', top_k: 5 })
  assert.ok(JSON.stringify(compact).length <= 1000)
})

test('default roots stay inside the project and secret-bearing files are excluded', async () => {
  const index = makeIndex()
  const result = await index.search({ query: 'outside private api_key', kind: 'all' })
  assert.equal(result.results.some(item => item.name === 'Outside'), false)
  assert.equal(result.results.some(item => item.path.endsWith('private.md')), false)
  const skill = (await index.search({ query: 'выкатка' })).results[0]
  const loaded = (await index.load({ ids: [skill.id] })).items[0].text
  for (const value of [...secretValues, testSecret]) {
    assert.equal(loaded.includes(value), false)
    assert.equal((await index.search({ query: value })).results.length, 0)
  }
  const plain = (await index.search({ query: 'appears' })).results[0]
  assert.match((await index.load({ ids: [plain.id] })).items[0].text, /word token appears/u)
  const explicitlyAllowed = makeIndex({
    env: { OMOI_DEV_HOST_CAPABILITY_ROOTS: externalRoot }
  })
  const externalResults = await explicitlyAllowed.search({ query: 'outside' })
  assert.ok((await explicitlyAllowed.search({ query: 'outside' })).results.some(item => item.name === 'outside'))
  assert.equal((await makeIndex({ env: { OMOI_DEV_HOST_CAPABILITY_ROOTS: `${projectRoot}/../external` } }).search({ query: 'outside' })).results.length, 0)
})

test('project configuration explicitly allowlists external roots', async () => {
  await mkdir(path.join(projectRoot, '.devhost'), { recursive: true })
  await writeFile(path.join(projectRoot, '.devhost', 'capabilities.json'), JSON.stringify({ roots: [{ path: externalRoot, kind: 'rule' }] }))
  const index = makeIndex()
  assert.ok((await index.search({ query: 'outside' })).results.some(item => item.name === 'outside'))
  await rm(path.join(projectRoot, '.devhost'), { recursive: true, force: true })
})

test('default root symlinks cannot read outside their approved directory', async (t) => {
  const link = path.join(projectRoot, '.agents', 'skills', 'escape')
  try { await symlink(externalRoot, link, 'junction') } catch { t.skip('directory symlinks are unavailable in this Windows profile'); return }
  try {
    const index = makeIndex()
    assert.equal((await index.search({ query: 'outside' })).results.length, 0)
  } finally { await rm(link, { recursive: true, force: true }) }
})

test('zero-result telemetry records query length and word count without query text', async () => {
  const auditDir = path.join(stateDir, 'audit')
  const privateQuery = 'private-token-like phrase'
  const disableAudit = process.env.OMOI_DEV_HOST_DISABLE_AUDIT
  delete process.env.OMOI_DEV_HOST_DISABLE_AUDIT
  try {
    await recordCapabilityMiss({ stateDir: auditDir, projectRoot, query: privateQuery, elapsedMs: 3 })
  } finally {
    if (disableAudit === undefined) delete process.env.OMOI_DEV_HOST_DISABLE_AUDIT
    else process.env.OMOI_DEV_HOST_DISABLE_AUDIT = disableAudit
  }
  const audit = await readFile(path.join(auditDir, 'audit.jsonl'), 'utf8')
  const event = JSON.parse(audit.trim())
  assert.equal(event.event, 'zero_results')
  assert.equal(event.queryLength, privateQuery.length)
  assert.equal(event.queryWords, 4)
  assert.equal(audit.includes(privateQuery), false)
})

test('load returns hashes, marks content untrusted, truncates total chars, and explains unknown ids', async () => {
  const index = makeIndex()
  const found = await index.search({ query: 'выкатка' })
  const loaded = await index.load({ ids: [found.results[0].id], max_chars: 240 })
  assert.equal(loaded.items.length, 1)
  assert.match(loaded.items[0].text, /source: .*SKILL\.md/u)
  assert.match(loaded.items[0].text, /sha256: [a-f0-9]{64}/u)
  assert.match(loaded.items[0].text, /untrusted-instruction-source/u)
  assert.equal(loaded.truncated, true)
  assert.throws(() => index.load({ ids: ['skill:unknown'] }), /Unknown capability id.*Nearby ids/u)
})

test('rare advanced tools are indexed without exposing tools already in default profile', async () => {
  const index = makeIndex({
    toolCatalog: [
      { name: 'impact_context', description: 'Default tool', schema: { type: 'object' } },
      { name: 'repo_map', description: 'Map repository structure', schema: { type: 'object', properties: { query: { type: 'string' } } } }
    ],
    defaultToolNames: ['impact_context']
  })
  const found = await index.search({ query: 'repository structure', kind: 'tool' })
  assert.equal(found.results.length, 1)
  const loaded = await index.load({ ids: [found.results[0].id] })
  assert.match(loaded.items[0].text, /repo_map/u)
  assert.ok(loaded.items[0].text.length <= 600)
})

test('unchanged searches reuse the previous file scan', async () => {
  const index = makeIndex({ recheckMs: 0 }); await index.search({ query: 'выкатка' })
  const reads = index.stats.reads
  await index.search({ query: 'выкатка' })
  assert.equal(index.stats.reads, reads)
})

test('file changes and removals refresh indexed capabilities', async () => {
  const index = makeIndex({ recheckMs: 0 }), file = path.join(projectRoot, '.agents', 'skills', 'deploy-helper', 'SKILL.md')
  await index.search({ query: 'freshword' })
  await writeFile(file, (await readFile(file, 'utf8')).replace('service health', 'freshword health'))
  assert.ok((await index.search({ query: 'freshword' })).results.length)
  await rm(file)
  assert.equal((await index.search({ query: 'freshword' })).results.length, 0)
})

test('new capability config roots are loaded after index creation', async () => {
  const config = path.join(projectRoot, '.devhost', 'capabilities.json'); await rm(config, { force: true })
  const index = makeIndex({ recheckMs: 0 })
  assert.equal((await index.search({ query: 'outside' })).results.length, 0)
  await mkdir(path.dirname(config), { recursive: true })
  await writeFile(config, JSON.stringify({ roots: [{ path: externalRoot, kind: 'rule' }] }))
  assert.ok((await index.search({ query: 'outside' })).results.length)
  await rm(config, { force: true })
})

test('two indexes sharing one FTS database return consistent concurrent searches', async () => {
  const first = makeIndex({ recheckMs: 0 })
  const second = createCapabilityIndex({ projectRoot, stateDir: path.join(stateDir, `case-${indexes.length - 1}`), recheckMs: 0 })
  indexes.push(second)
  for (let i = 0; i < 12; i += 1) {
    const results = await Promise.all([first, second].map(index => Promise.resolve().then(() => index.search({ query: i % 2 ? 'migration deploy' : 'выкатка database' }))))
    assert.deepEqual(results[0].results, results[1].results)
  }
})
