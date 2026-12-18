// Signs a release's SHA256SUMS.txt with the owner's private key, after checking every file it lists.
// Run it on the files downloaded from the draft release, then upload SHA256SUMS.txt.sig to the draft.
// Usage: node scripts/sign-release.mjs <folder> [private key file]
//        node scripts/sign-release.mjs --verify <folder>
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const args = process.argv.slice(2)
const verifyOnly = args[0] === '--verify'
const folder = path.resolve(verifyOnly ? args[1] : args[0] ?? '')
const keyFile = path.resolve(args[1] && !verifyOnly ? args[1] : path.join(homedir(), '.stockchess-signing', 'update-signing-key.pem'))
const fail = (m) => { console.error(m); process.exit(1) }

const sumsFile = path.join(folder, 'SHA256SUMS.txt')
if (!existsSync(sumsFile)) fail(`No SHA256SUMS.txt in ${folder}`)
const sums = readFileSync(sumsFile)
const lines = sums.toString('utf8').split(/\r?\n/).filter(Boolean)
if (!lines.length) fail('SHA256SUMS.txt is empty.')
for (const line of lines) {
  const m = /^([0-9a-f]{64}) {2}([A-Za-z0-9._-]+)$/.exec(line)
  if (!m) fail(`Malformed line: ${line}`)
  const file = path.join(folder, m[2])
  if (!existsSync(file)) fail(`${m[2]} is listed but missing. Download every file of the release first.`)
  const got = createHash('sha256').update(readFileSync(file)).digest('hex')
  if (got !== m[1]) fail(`${m[2]} does not match SHA256SUMS.txt. Do not sign this release.`)
  console.log(`ok  ${m[2]}`)
}

const publicKey = createPublicKey({ key: Buffer.from(readFileSync('build/update-public-key.txt', 'utf8').trim(), 'base64'), format: 'der', type: 'spki' })
const sigFile = `${sumsFile}.sig`
if (!verifyOnly) {
  if (!existsSync(keyFile)) fail(`No private key at ${keyFile}`)
  const privateKey = createPrivateKey(readFileSync(keyFile))
  if (!createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).equals(publicKey.export({ type: 'spki', format: 'der' })))
    fail('This private key does not belong to the public key in build/update-public-key.txt.')
  writeFileSync(sigFile, sign(null, sums, privateKey).toString('base64') + '\n')
  console.log(`Wrote ${sigFile}. Upload it to the draft release.`)
}
if (!existsSync(sigFile)) fail('No SHA256SUMS.txt.sig')
const ok = verify(null, sums, publicKey, Buffer.from(readFileSync(sigFile, 'utf8').trim(), 'base64'))
if (!ok) fail('The signature is NOT valid for the public key in the game.')
console.log('Signature valid for the public key compiled into the game.')
