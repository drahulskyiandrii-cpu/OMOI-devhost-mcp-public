import test from 'node:test'
import assert from 'node:assert/strict'
import { isSecretPath, redactSecrets } from './secret-filter.mjs'

const syntheticValue = (...parts) => parts.join('')
const keyValue = syntheticValue('abcdefgh', 'ijklmnop')
const shortToken = syntheticValue('sk-', 'abcde', 'fghij', 'klmno')
const githubToken = syntheticValue('ghp_', 'abcdefgh', 'ijklmnop')
const githubPat = syntheticValue('github_', 'pat_', 'abcdefgh', 'ijklmnop')
const gitlabToken = syntheticValue('glpat-', 'abcdefgh', 'ijklmnop')
const xoxToken = syntheticValue('xoxb-', '1234567890', '-abcdef')
const googleToken = syntheticValue('AIza', '1234567890', '1234567890')
const awsToken = syntheticValue('AKIA', '12345678', '90123456')
const bearerToken = syntheticValue('abcdefghijkl', 'mnop')
const privateKeyMarker = syntheticValue('-----BEGIN ', 'PRIVATE KEY-----')
const pgpKeyMarker = syntheticValue('-----BEGIN PGP ', 'PRIVATE KEY BLOCK-----')
const privateKeyEnd = syntheticValue('-----END ', 'PRIVATE KEY-----')
const pgpKeyEnd = syntheticValue('-----END PGP ', 'PRIVATE KEY BLOCK-----')
  const credentialUrl = syntheticValue('https://alice:', 'supersecret', '@invalid/path')
const apiKeyAssignment = syntheticValue('api_', 'key=', keyValue)
const secretAssignment = syntheticValue('secret: ', keyValue)
const tokenAssignment = syntheticValue('token=', keyValue)
const passwordAssignment = syntheticValue('password: ', keyValue)

test('secret paths cover credentials, keys, private directories, and git metadata', () => {
  for (const path of [
    '.env', '.env.local', 'server.pem', 'private.key', 'client.pfx', 'archive.p12',
    'vault.kdbx', 'pub.asc', 'vpn.ovpn', 'cert.cer', 'cert.crt', 'id_rsa',
    'id_dsa_work', 'id_ecdsa', 'id_ed25519', '.npmrc', '.pypirc', '.netrc',
    'credentials.json', 'secrets.yaml', '.git/config', '.ssh/id_ed25519',
    'AppData/Roaming/private.txt',
  ]) assert.equal(isSecretPath(path), true, path)
  for (const path of ['README.md', 'docs/secretary.md', 'appdata-notes.txt', 'src/key-value.mjs']) {
    assert.equal(isSecretPath(path), false, path)
  }
})

test('temporary checkout paths under Local AppData are not treated as profile secrets', () => {
  assert.equal(isSecretPath('C:/Users/example/AppData/Local/Temp/devhost-mcp/README.md'), false)
})

test('redactSecrets masks common token formats, credentials, and long secret assignments', () => {
  const source = [
    [privateKeyMarker, 'abc', privateKeyEnd].join('\n'),
    [pgpKeyMarker, 'abc', pgpKeyEnd].join('\n'),
    [shortToken, githubToken, githubPat].join(' '),
    [gitlabToken, xoxToken, googleToken, awsToken].join(' '),
    ['Authorization: Bearer ', bearerToken].join(''),
    credentialUrl,
    [apiKeyAssignment, secretAssignment, tokenAssignment, passwordAssignment].join(' '),
  ].join('\n')
  const result = redactSecrets(source)
  const exposedFixturePattern = new RegExp([
    'BEGIN ', 'PRIVATE KEY|', 'sk-|', 'ghp_|', 'github_', 'pat_|', 'glpat-|',
    'xoxb-|', 'AIza|', 'AKIA|', 'Bearer ', ['abcdefghijkl', 'mnop|'].join(''), 'alice:super|', 'api_', 'key=', keyValue,
  ].join(''), 'i')
  assert.doesNotMatch(result, exposedFixturePattern)
  assert.ok((result.match(/<REDACTED_SECRET>/g) ?? []).length >= 8)
})
