// Signs a release, after checking it. Run it on every file downloaded from the draft release, then
// upload SHA256SUMS.txt.sig to the draft. The signature covers a fixed label, the exact version and the
// checksum list, which must name every downloadable file (src/main/update-verify.ts, signedMessage).
// Usage: node scripts/sign-release.mjs <folder> [private key file]
//        node scripts/sign-release.mjs --verify <folder>
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const args = process.argv.slice(2)
const verifyOnly = args[0] === '--verify'
const folder = path.resolve(verifyOnly ? args[1] ?? '' : args[0] ?? '')
const keyFile = path.resolve(!verifyOnly && args[1] ? args[1] : path.join(homedir(), '.stockchess-signing', 'update-signing-key.pem'))
const fail = (m) => { console.error(`REFUSED: ${m}`); process.exit(1) }

const VERSION = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})(?:-(alpha|beta|rc)\.(\d{1,4}))?$/
const sumsFile = path.join(folder, 'SHA256SUMS.txt')
if (!existsSync(sumsFile)) fail(`No SHA256SUMS.txt in ${folder}`)

// The version comes from the release's own update metadata, and every file name must agree with it.
const metadata = readdirSync(folder).filter((f) => /^(latest|alpha|beta|rc)\.yml$/.test(f))
if (metadata.length !== 1) fail(`Expected one update metadata file (latest.yml), found ${metadata.join(', ') || 'none'}.`)
const version = /^version:\s*['"]?([^'"\r\n]+?)['"]?\s*$/m.exec(readFileSync(path.join(folder, metadata[0]), 'utf8'))?.[1] ?? ''
if (!VERSION.test(version)) fail(`The version in ${metadata[0]} is not valid: ${version}`)
if (metadata[0] !== `${VERSION.exec(version)[4] ?? 'latest'}.yml`) fail(`${metadata[0]} does not fit version ${version}.`)
const pkg = existsSync('package.json') ? JSON.parse(readFileSync('package.json', 'utf8')).version : version
if (pkg !== version) console.warn(`Note: package.json here is ${pkg}, the release is ${version}.`)

const sums = readFileSync(sumsFile)
const listed = new Map()
for (const line of sums.toString('utf8').split(/\r?\n/).filter(Boolean)) {
  const m = /^([0-9a-f]{64}) {2}([A-Za-z0-9._-]+)$/.exec(line)
  if (!m) fail(`Malformed line: ${line}`)
  if (listed.has(m[2])) fail(`${m[2]} is listed twice.`)
  listed.set(m[2], m[1])
}
// Every downloadable file must be listed and correct. LICENSE and notices are copies of files in the repository.
const assets = readdirSync(folder).filter((f) => /\.(exe|zip|yml|blockmap)$/.test(f) && !f.startsWith('builder-'))
for (const f of assets) if (!listed.has(f)) fail(`${f} is in the release but not in SHA256SUMS.txt.`)
for (const f of [`StockChess-Setup-v${version}-x64.exe`, `StockChess-Portable-v${version}-x64.exe`, metadata[0]]) if (!listed.has(f)) fail(`${f} is missing from SHA256SUMS.txt.`)
for (const [name, hash] of listed) {
  const file = path.join(folder, name)
  if (!existsSync(file)) fail(`${name} is listed but missing. Download every file of the release first.`)
  if (/\.(exe|blockmap)$/.test(name) && !name.includes(`-v${version}-`)) fail(`${name} does not carry version ${version}.`)
  if (createHash('sha256').update(readFileSync(file)).digest('hex') !== hash) fail(`${name} does not match SHA256SUMS.txt. Do not sign this release.`)
  console.log(`ok  ${name}`)
}

const message = Buffer.concat([Buffer.from(`StockChess update signature 1\nversion ${version}\n`), sums])
const trusted = readFileSync('build/update-public-key.txt', 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  .map((k) => createPublicKey({ key: Buffer.from(k, 'base64'), format: 'der', type: 'spki' }))
const sigFile = `${sumsFile}.sig`
if (!verifyOnly) {
  if (!existsSync(keyFile)) fail(`No private key at ${keyFile}`)
  const privateKey = createPrivateKey(readFileSync(keyFile))
  const own = createPublicKey(privateKey).export({ type: 'spki', format: 'der' })
  if (!trusted.some((k) => k.export({ type: 'spki', format: 'der' }).equals(own))) fail('This private key does not belong to any public key in build/update-public-key.txt.')
  writeFileSync(sigFile, sign(null, message, privateKey).toString('base64') + '\n')
  console.log(`Wrote ${sigFile}. Upload it to the draft release.`)
}
if (!existsSync(sigFile)) fail('No SHA256SUMS.txt.sig')
const signature = Buffer.from(readFileSync(sigFile, 'utf8').trim(), 'base64')
if (!trusted.some((k) => verify(null, message, k, signature))) fail(`The signature is NOT valid for version ${version} and the keys in the game.`)
console.log(`Signature valid for version ${version} and the keys compiled into the game.`)
