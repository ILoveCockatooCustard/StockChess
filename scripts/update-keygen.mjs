// Creates the release signing key pair once. The private key stays outside the repository;
// the public key is written to build/update-public-key.txt and compiled into the game.
// Usage: node scripts/update-keygen.mjs [private key file]
import { generateKeyPairSync } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const file = path.resolve(process.argv[2] ?? path.join(homedir(), '.stockchess-signing', 'update-signing-key.pem'))
if (file.startsWith(path.resolve('.') + path.sep)) {
  console.error('Keep the private key outside the repository.')
  process.exit(1)
}
if (existsSync(file)) {
  console.error(`${file} already exists. A new key would stop installed games from accepting updates.`)
  process.exit(1)
}
const { publicKey, privateKey } = generateKeyPairSync('ed25519')
mkdirSync(path.dirname(file), { recursive: true })
writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' })
const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64')
// A rotation needs both keys, so a new key is added to an existing list rather than replacing it.
const list = 'build/update-public-key.txt'
if (existsSync(list)) appendFileSync(list, `${pub}\n`)
else writeFileSync(list, `# Public keys that StockChess accepts for signed updates, one per line. See docs/RELEASING.md.\n# During a key rotation two keys are listed. Never put a private key here.\n${pub}\n`)
console.log(`Private key: ${file}\nBack it up somewhere safe and private. Never commit or upload it.\nPublic key added to build/update-public-key.txt: ${pub}`)
