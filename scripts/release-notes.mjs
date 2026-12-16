// Prints the changelog section of the current version, plus licence information.
import { readFileSync } from 'node:fs'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const changelog = readFileSync('CHANGELOG.md', 'utf8').replace(/\r\n/g, '\n')
const start = changelog.indexOf(`## [${version}]`)
if (start < 0) {
  console.error(`CHANGELOG.md has no section for ${version}.`)
  process.exit(1)
}
const end = changelog.indexOf('\n## [', start + 1)
console.log(changelog.slice(changelog.indexOf('\n', start) + 1, end < 0 ? undefined : end).trim())
console.log(`
### Licence and source

StockChess is licensed under GPL-3.0-or-later; its source is this repository at tag v${version}.
The bundled engine is the unmodified official Stockfish 17.1 build, licensed under GPL-3.0.
Its matching source is installed in \`resources/engines/stockfish-17.1/source\` and is available at
https://github.com/official-stockfish/Stockfish/tree/sf_17.1

Verify your download with \`SHA256SUMS.txt\`.`)
