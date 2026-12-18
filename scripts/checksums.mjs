// Writes release/SHA256SUMS.txt for every file of a release: installers, portable version, source archive,
// update metadata (latest.yml or beta.yml) and block maps. The signature covers all of them.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const files = readdirSync('release').filter((f) => /\.(exe|zip|yml|blockmap)$/.test(f) && !f.startsWith('builder-')).sort()
if (!files.length) {
  console.error('No packaged files found in release/.')
  process.exit(1)
}
const lines = files.map((f) => `${createHash('sha256').update(readFileSync(path.join('release', f))).digest('hex')}  ${f}`)
writeFileSync(path.join('release', 'SHA256SUMS.txt'), lines.join('\n') + '\n')
console.log(lines.join('\n'))
