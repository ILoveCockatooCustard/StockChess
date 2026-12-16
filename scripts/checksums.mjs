// Writes release/SHA256SUMS.txt for the distributable files.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const files = readdirSync('release').filter((f) => /\.(exe|zip)$/.test(f)).sort()
if (!files.length) {
  console.error('No packaged files found in release/.')
  process.exit(1)
}
const lines = files.map((f) => `${createHash('sha256').update(readFileSync(path.join('release', f))).digest('hex')}  ${f}`)
writeFileSync(path.join('release', 'SHA256SUMS.txt'), lines.join('\n') + '\n')
console.log(lines.join('\n'))
