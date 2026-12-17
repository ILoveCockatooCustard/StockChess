// Prints the release notes of the current version, plus licence information.
// Uses docs/releases/v<version>.md, or the changelog section if that file does not exist.
import { existsSync, readFileSync } from 'node:fs'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const file = `docs/releases/v${version}.md`

function fromChangelog() {
  const changelog = readFileSync('CHANGELOG.md', 'utf8').replace(/\r\n/g, '\n')
  const start = changelog.indexOf(`## [${version}]`)
  if (start < 0) {
    console.error(`CHANGELOG.md has no section for ${version}.`)
    process.exit(1)
  }
  const end = changelog.indexOf('\n## [', start + 1)
  return `${changelog.slice(changelog.indexOf('\n', start) + 1, end < 0 ? undefined : end).trim()}\n\nVerify your download with \`SHA256SUMS.txt\`.`
}

console.log(existsSync(file) ? readFileSync(file, 'utf8').trim() : fromChangelog())
console.log(`
## Licence and source

StockChess is licensed under GPL-3.0-or-later. Its source is this repository at tag v${version}.
The included engine is the unmodified official Stockfish 17.1 build, licensed under GPL-3.0. Its complete
source is attached as \`Stockfish-17.1-source.zip\` and is also in the
[official repository](https://github.com/official-stockfish/Stockfish/tree/sf_17.1).`)
