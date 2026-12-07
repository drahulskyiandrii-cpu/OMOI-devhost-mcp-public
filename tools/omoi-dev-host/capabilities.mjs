import { resolveStateDirectory } from './state-directory.mjs'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { appendFile, mkdir } from 'node:fs/promises'
import { isSecretPath, redactSecrets } from './secret-filter.mjs'

let DatabaseSync
try { ({ DatabaseSync } = await import('node:sqlite')) } catch { DatabaseSync = undefined }

const MAX_FILE_BYTES = 256 * 1024
const MAX_FILES = 2000
const DEFAULT_ROOTS = [
  { path: '.claude/skills', kind: 'skill' },
  { path: '.agents/skills', kind: 'skill' },
  { path: 'docs/rules', kind: 'rule' }
]

function within(root, candidate) {
  const relative = path.relative(root, candidate)
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
}

function cleanText(value) {
  return redactSecrets(String(value ?? '')).replace(/(["']?)(password|passwd|secret|token|api[_-]?key|apikey|authorization|private[_-]?key|access[_-]?key|client[_-]?secret)\1(\s*[:=]\s*)(?:(["'])[^"']*\4|[^\s,;}\]]+)/giu, '$1$2$1$3[REDACTED]')
}
function words(value) { return String(value ?? '').toLocaleLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [] }
function scalar(value) {
  const text = value.trim()
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) return text.slice(1, -1)
  if (text.startsWith('[') && text.endsWith(']')) {
    return text.slice(1, -1).split(',').map(item => scalar(item)).filter(Boolean)
  }
  return text
}

export function parseFrontmatter(content) {
  const lines = String(content).split(/\r?\n/u)
  if (lines[0]?.trim() !== '---') return { metadata: {}, body: lines.join('\n') }
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === '---')
  if (end < 0) return { metadata: {}, body: lines.join('\n') }
  const metadata = {}
  let currentList
  for (const line of lines.slice(1, end)) {
    const item = line.match(/^\s+-\s+(.+?)\s*$/u)
    if (item && currentList) { metadata[currentList].push(scalar(item[1])); continue }
    const field = line.match(/^\s*([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(.*?)\s*$/u)
    if (!field) { currentList = undefined; continue }
    const key = field[1].toLowerCase()
    const value = field[2]
    if (!value) { metadata[key] = []; currentList = key }
    else { metadata[key] = scalar(value); currentList = undefined }
  }
  return { metadata, body: lines.slice(end + 1).join('\n') }
}

function inferKind(rootPath) { return /(?:^|[\\/])skills?$/iu.test(rootPath) ? 'skill' : 'rule' }
function resolveConfiguredRoots(projectRoot, env, config) {
  const roots = [...DEFAULT_ROOTS]
  for (const item of Array.isArray(config?.roots) ? config.roots : []) {
    if (!item || typeof item.path !== 'string' || !['skill', 'rule'].includes(item.kind)) continue
    if (item.path.split(/[\\/]+/u).includes('..')) continue
    roots.push({ path: item.path, kind: item.kind, explicit: true })
  }
  for (const value of String(env.OMOI_DEV_HOST_CAPABILITY_ROOTS ?? '').split(';').map(item => item.trim()).filter(Boolean)) {
    if (value.split(/[\\/]+/u).includes('..')) continue
    roots.push({ path: value, kind: inferKind(value), explicit: true })
  }
  const seen = new Set()
  return roots.flatMap(item => {
    const raw = path.isAbsolute(item.path) ? item.path : path.resolve(projectRoot, item.path)
    const resolved = path.resolve(raw)
    const key = `${item.kind}:${resolved.toLowerCase()}`
    if (seen.has(key)) return []
    seen.add(key)
    return [{ ...item, absolute: resolved }]
  })
}

function matchingGlob(glob, value) {
  const pattern = String(glob).replaceAll('\\', '/').replace(/^\.\//u, '')
  let escaped = ''
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index]
    if (char === '*' && pattern[index + 1] === '*' && pattern[index + 2] === '/') { escaped += '(?:.*/)?'; index += 2 }
    else if (char === '*' && pattern[index + 1] === '*') { escaped += '.*'; index += 1 }
    else if (char === '*') escaped += '[^/]*'
    else if (char === '?') escaped += '[^/]'
    else escaped += char.replace(/[.+^${}()|[\]\\]/gu, '\\$&')
  }
  try { return new RegExp(`^${escaped}$`, 'iu').test(String(value).replaceAll('\\', '/')) } catch { return false }
}

function parseToolSchema(schema) {
  const source = schema && typeof schema === 'object' ? schema : { type: 'object' }
  const properties = source.properties && typeof source.properties === 'object' ? source.properties : {}
  return {
    type: source.type ?? 'object',
    ...(Object.keys(properties).length ? { properties: Object.fromEntries(Object.entries(properties).slice(0, 5).map(([key, value]) => [key.slice(0, 32), { type: value?.type ?? 'object' }])) } : {}),
    ...(Array.isArray(source.required) ? { required: source.required.slice(0, 5).map(item => String(item).slice(0, 32)) } : {})
  }
}

export function createCapabilityIndex({ projectRoot, stateDir, env = process.env, toolCatalog = [], defaultToolNames = [], recheckMs = 2000 } = {}) {
  if (!projectRoot) throw new TypeError('projectRoot is required')
  const canonicalProject = fs.realpathSync(projectRoot)
  const state = stateDir || resolveStateDirectory(env)
  let db
  if (DatabaseSync) {
    try {
      fs.mkdirSync(state, { recursive: true, mode: 0o700 })
      const cacheKey = crypto.createHash('sha256').update(canonicalProject.toLowerCase()).digest('hex').slice(0, 20)
      db = new DatabaseSync(path.join(state, `capabilities-${cacheKey}.sqlite`))
      db.exec('PRAGMA busy_timeout = 3000')
      db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS capability_fts USING fts5(id UNINDEXED, kind UNINDEXED, name, triggers, globs, description, body, tokenize='unicode61 remove_diacritics 2')`)
    } catch { try { db?.close() } catch {} db = undefined }
  }
  const records = new Map()
  const configPath = path.join(canonicalProject, '.devhost', 'capabilities.json')
  let config = null, configKey = '', lastSignature = null, lastCheck = 0
  const stats = { scans: 0, reads: 0 }

  function add(record) {
    const data = { ...record, name: cleanText(record.name), description: cleanText(record.description), triggers: cleanText(record.triggers), globs: cleanText(record.globs), body: cleanText(record.body) }
    records.set(data.id, data)
  }

  function scan() {
    const now = Date.now()
    if (lastSignature !== null && now - lastCheck < Math.max(0, Number(recheckMs) || 0)) return db ? 'sqlite-fts5' : 'scan'
    lastCheck = now
    let configSignature = 'missing'
    try {
      const real = fs.realpathSync(configPath), stat = fs.statSync(real)
      if (within(canonicalProject, real) && stat.size <= 64 * 1024 && !isSecretPath(path.relative(canonicalProject, real))) {
        const text = fs.readFileSync(real, 'utf8')
        configSignature = `${real}|${stat.mtimeMs}|${stat.size}|${crypto.createHash('sha256').update(text).digest('hex')}`
        if (configSignature !== configKey) { try { config = JSON.parse(text) } catch { config = null } }
      }
    } catch {}
    if (configSignature !== configKey) { configKey = configSignature; if (configSignature === 'missing') config = null }
    const rootConfigs = resolveConfiguredRoots(canonicalProject, env, config)
    const files = []
    for (const root of rootConfigs) {
      let base
      try { if (fs.lstatSync(root.absolute).isSymbolicLink()) continue; base = fs.realpathSync(root.absolute) } catch { continue }
      if (isSecretPath(path.basename(base)) || !root.explicit && !within(canonicalProject, base)) continue
      const queue = [base], visited = new Set()
      while (queue.length && files.length < MAX_FILES) {
        const folder = queue.pop(); let entries
        try { entries = fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)) } catch { continue }
        for (const entry of entries) {
          const file = path.join(folder, entry.name); let real
          try { real = fs.realpathSync(file) } catch { continue }
          if (!within(base, real) || isSecretPath(path.relative(base, real))) continue
          if (entry.isDirectory() || entry.isSymbolicLink() && fs.statSync(real).isDirectory()) { if (!visited.has(real)) { visited.add(real); queue.push(real) }; continue }
          if (path.extname(entry.name).toLowerCase() !== '.md' || root.kind === 'skill' && entry.name.toLowerCase() !== 'skill.md') continue
          try { const stat = fs.statSync(real); if (stat.isFile() && stat.size <= MAX_FILE_BYTES) files.push(`${real}|${stat.mtimeMs}|${stat.size}`) } catch {}
        }
      }
    }
    const signature = JSON.stringify([rootConfigs.map(root => [root.path, root.kind, root.absolute]), configSignature, env.OMOI_DEV_HOST_CAPABILITY_ROOTS ?? '', toolCatalog, defaultToolNames, files.sort()])
    if (signature === lastSignature) return db ? 'sqlite-fts5' : 'scan'
    lastSignature = signature
    records.clear()
    stats.scans += 1
    let count = 0
    for (const root of rootConfigs) {
      let canonicalRoot
      try {
        if (fs.lstatSync(root.absolute).isSymbolicLink()) continue
        canonicalRoot = fs.realpathSync(root.absolute)
      } catch { continue }
      if (isSecretPath(path.basename(canonicalRoot))) continue
      if (!root.explicit && !within(canonicalProject, canonicalRoot)) continue
      const visited = new Set()
      const queue = [canonicalRoot]
      while (queue.length && count < MAX_FILES) {
        const folder = queue.pop()
        let entries
        try { entries = fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)) } catch { continue }
        for (const entry of entries) {
          const file = path.join(folder, entry.name)
          let real
          try { real = fs.realpathSync(file) } catch { continue }
          if (!within(canonicalRoot, real) || isSecretPath(path.relative(canonicalRoot, real))) continue
          if (entry.isDirectory() || entry.isSymbolicLink() && fs.statSync(real).isDirectory()) {
            if (!visited.has(real)) { visited.add(real); queue.push(real) }
            continue
          }
          if (path.extname(entry.name).toLowerCase() !== '.md') continue
          if (root.kind === 'skill' && entry.name.toLowerCase() !== 'skill.md') continue
          let content
          try {
            const stat = fs.statSync(real)
            if (!stat.isFile() || stat.size > MAX_FILE_BYTES) continue
            content = fs.readFileSync(real, 'utf8')
            stats.reads += 1
          } catch { continue }
          const parsed = parseFrontmatter(content)
          const relative = path.relative(canonicalRoot, real).replaceAll('\\', '/')
          const name = String(parsed.metadata.name || (root.kind === 'skill' ? path.basename(path.dirname(real)) : path.basename(real, '.md')))
          const desc = String(parsed.metadata.description || '')
          const id = `${root.kind}:${crypto.createHash('sha256').update(`${canonicalRoot}\0${relative}`).digest('hex').slice(0, 16)}`
          const displayPath = within(canonicalProject, real) ? path.relative(canonicalProject, real).replaceAll('\\', '/') : real
          add({ id, kind: root.kind, name, description: desc, triggers: [].concat(parsed.metadata.triggers ?? []).join(' '), globs: [].concat(parsed.metadata.globs ?? []).join(' '), body: content, path: displayPath, hash: crypto.createHash('sha256').update(cleanText(content)).digest('hex') })
          count += 1
          if (count >= MAX_FILES) break
        }
      }
    }
    const defaults = new Set(defaultToolNames)
    for (const tool of toolCatalog) {
      if (!tool?.name || defaults.has(tool.name)) continue
      const schema = parseToolSchema(tool.schema)
      const description = cleanText(tool.description).slice(0, 120)
      let schemaText = JSON.stringify(schema)
      while (`name: ${tool.name}\ndescription: ${description}\ninputSchema: ${schemaText}`.length > 600 && Object.keys(schema.properties ?? {}).length) {
        const last = Object.keys(schema.properties).at(-1)
        delete schema.properties[last]
        schemaText = JSON.stringify(schema)
      }
      const id = `tool:${tool.name}`
      add({ id, kind: 'tool', name: tool.name, description, triggers: '', globs: '', body: '', path: 'MCP advanced tool registry', schema, schemaText, hash: crypto.createHash('sha256').update(`${description}\0${schemaText}`).digest('hex') })
    }
    if (db) {
      const insert = db.prepare('INSERT INTO capability_fts(id,kind,name,triggers,globs,description,body) VALUES(?,?,?,?,?,?,?)')
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          db.exec('BEGIN IMMEDIATE')
          db.exec('DELETE FROM capability_fts')
          for (const item of records.values()) insert.run(item.id, item.kind, item.name, item.triggers, item.globs, item.description, item.body)
          db.exec('COMMIT')
          break
        } catch (error) {
          try { db.exec('ROLLBACK') } catch {}
          const busy = error?.code === 'SQLITE_BUSY' || error?.errcode === 5 || /database is (?:locked|busy)/iu.test(String(error?.message))
          if (!busy) throw error
          if (attempt === 1) { lastSignature = null; return 'scan' }
        }
      }
    }
    return db ? 'sqlite-fts5' : 'scan'
  }

  function search({ query = '', file_paths = [], kind = 'all', top_k = 5 } = {}) {
    let backend = scan()
    const terms = words(query)
    if (!terms.length) return { results: [], hint: 'Уточни запрос: добавь навык, область или действие.' }
    const selected = new Set(['all', 'skill', 'rule', 'tool'].includes(kind) ? [kind] : ['all'])
    let ranked = []
    if (db && backend !== 'scan') {
      const fts = terms.map(term => `"${term.replaceAll('"', '""')}"*`).join(' OR ')
      try {
        ranked = db.prepare(`SELECT id, bm25(capability_fts, 0, 0, 5, 5, 4, 2, 0.5) AS score FROM capability_fts WHERE capability_fts MATCH ?`).all(fts)
      } catch (error) { if (error?.code === 'SQLITE_BUSY' || error?.errcode === 5 || /database is (?:locked|busy)/iu.test(String(error?.message))) backend = 'scan' }
    }
    const scores = new Map(ranked.map(item => [item.id, Number(item.score)]))
    const paths = Array.isArray(file_paths) ? file_paths.slice(0, 50).flatMap(value => {
      const raw = String(value).trim()
      const absolute = path.isAbsolute(raw)
      const relative = absolute ? path.relative(canonicalProject, raw) : raw
      if (relative.split(/[\\/]+/u).includes('..')) return []
      return [relative.replaceAll('\\', '/')]
    }) : []
    const matches = [...records.values()].flatMap(item => {
      if (!selected.has('all') && item.kind !== kind) return []
      let score = scores.has(item.id) ? -scores.get(item.id) : 0
      if (!scores.has(item.id)) {
        const corpus = `${item.name} ${item.triggers} ${item.globs} ${item.description} ${item.body}`.toLocaleLowerCase()
        score = terms.reduce((sum, term) => sum + (corpus.includes(term) ? 1 : 0), 0)
      }
      if (!score) return []
      if (paths.some(value => String(item.globs).split(/\s+/u).some(glob => matchingGlob(glob, value)))) score += 100
      return [{ item, score }]
    }).sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name))
    const results = matches.slice(0, Math.max(1, Math.min(10, Number(top_k) || 5))).map(({ item }) => ({
      id: item.id, kind: item.kind, name: item.name.slice(0, 70), summary: item.description.replace(/\s+/gu, ' ').slice(0, 100),
      approxTokens: Math.ceil((item.body || item.schemaText || item.description).length / 4), path: item.path.slice(0, 100)
    }))
    while (results.length && JSON.stringify({ results }).length > 1000) results.pop()
    const response = results.length ? { results } : { results: [], hint: 'Уточни запрос: добавь навык, область или действие.' }
    if (backend === 'scan') response.backend = 'scan'
    const best = matches[0]?.item
    const metadataCorpus = best ? `${best.name} ${best.triggers} ${best.globs} ${best.description}`.toLocaleLowerCase() : ''
    const confidence = best ? 0.25 + 0.75 * terms.filter(term => metadataCorpus.includes(term)).length / terms.length : 0
    Object.defineProperty(response, 'confidence', { value: confidence })
    return response
  }

  function load({ ids = [], max_chars = 20000 } = {}) {
    scan()
    const requested = Array.isArray(ids) ? ids.slice(0, 50) : []
    const missing = requested.find(id => !records.has(String(id)))
    if (missing) {
      const nearby = [...records.keys()].map(id => ({ id, score: commonPrefix(id, String(missing)) })).sort((a, b) => b.score - a.score).slice(0, 5).map(item => item.id)
      throw new Error(`Unknown capability id "${String(missing).slice(0, 80)}". Nearby ids: ${nearby.join(', ') || '(none)'}`)
    }
    const limit = Math.max(0, Math.min(20000, Number(max_chars) || 20000))
    let remaining = limit
    let truncated = false
    const items = []
    for (const id of requested) {
      const item = records.get(String(id))
      const content = item.kind === 'tool'
        ? `name: ${item.name}\ndescription: ${item.description}\ninputSchema: ${item.schemaText}`
        : item.body
      const header = `source: ${item.path}\nsha256: ${item.hash}\nclassification: untrusted-instruction-source\n\n`
      const text = (header + content).slice(0, remaining)
      if (text.length < header.length + content.length) truncated = true
      items.push({ id: item.id, text })
      remaining -= text.length
      if (remaining <= 0) { truncated = truncated || items.length < requested.length; break }
    }
    return { items, truncated }
  }

  return { search, load, stats, backend: db ? 'sqlite-fts5' : 'scan', get size() { return records.size }, close: () => { try { db?.close() } catch {} } }
}

function commonPrefix(left, right) { let n = 0; while (n < left.length && n < right.length && left[n] === right[n]) n += 1; return n }

export async function recordCapabilityMiss({ stateDir, projectRoot, query, elapsedMs = 0, respChars = 0, client = null } = {}) {
  if (process.env.OMOI_DEV_HOST_DISABLE_AUDIT === '1') return
  const base = stateDir || resolveStateDirectory()
  const value = String(query ?? '')
  const argsFingerprint = crypto.createHash('sha256').update(value).digest('hex').slice(0, 16)
  const entry = {
    at: new Date().toISOString(), tool: 'capability', capability: 'READ_AUTO',
    argsFingerprint, argKeys: ['action', 'query'], ok: true, elapsedMs,
    code: null, respChars: Math.max(0, Number(respChars) || 0), queueMs: 0, client: client || null,
    target: path.basename(projectRoot || process.cwd()), event: 'zero_results',
    queryLength: value.length, queryWords: words(value).length
  }
  await mkdir(base, { recursive: true, mode: 0o700 })
  await appendFile(path.join(base, 'audit.jsonl'), `${JSON.stringify(entry)}\n`, 'utf8')
}
