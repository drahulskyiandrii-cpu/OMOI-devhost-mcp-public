/* eslint-disable @typescript-eslint/explicit-function-return-type */
import path from 'node:path'

const REDACTED = '<REDACTED_SECRET>'
const SECRET_EXTENSIONS = new Set(['.pem', '.key', '.pfx', '.p12', '.kdbx', '.asc', '.ovpn', '.cer', '.crt'])

export function isSecretPath(value) {
  const normalized = String(value ?? '').replaceAll('\\', '/').replace(/\/{2,}/g, '/')
  const segments = normalized.split('/').filter(Boolean)
  const lowerSegments = segments.map(part => part.toLowerCase())
  const base = (segments.at(-1) ?? '').toLowerCase()
  const appDataIndex = lowerSegments.indexOf('appdata')
  const underLocalTemp = appDataIndex >= 0 &&
    lowerSegments[appDataIndex + 1] === 'local' &&
    lowerSegments[appDataIndex + 2] === 'temp'
  if (lowerSegments.some(part => part === '.git' || part === '.ssh' || part === '.gnupg')) return true
  if (appDataIndex >= 0 && !underLocalTemp) return true
  if (base.startsWith('.env') || ['.npmrc', '.pypirc', '.netrc', 'credentials.json'].includes(base)) return true
  if (/^secrets?\./.test(base) || /^id_(?:rsa|dsa|ecdsa|ed25519)/.test(base)) return true
  return SECRET_EXTENSIONS.has(path.posix.extname(base))
}

export function redactSecrets(value) {
  return String(value ?? '')
    .replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----/gi, REDACTED)
    .replace(/\b(?:sk-|ghp_|github_pat_|glpat-|xox[a-zA-Z0-9_-]*|AIza|AKIA)[A-Za-z0-9_-]{8,}\b/g, REDACTED)
    .replace(/\bBearer\s+[A-Za-z0-9._~+\-/]+=*/gi, `Bearer ${REDACTED}`)
    .replace(/(https?:\/\/)[^\s/@:]+:[^\s/@]+@/gi, `$1${REDACTED}@`)
    .replace(/\b(api[_-]?key|secret|token|password)\s*([=:])\s*("[^"]*"|'[^']*'|[^\s,;]+)/gi, (match, key, separator, raw) => {
      const unquoted = raw.replace(/^['"]|['"]$/g, '')
      return unquoted.length >= 16 ? `${key}${separator}${REDACTED}` : match
    })
}
