// Fails unless the release tag equals "v" + the version in package.json and the changelog has a dated section for it.
// With --prerelease it prints true or false: 0.x versions and alpha, beta and rc versions are prereleases.
import { readFileSync } from 'node:fs'

const args = process.argv.slice(2)
const tag = args.find((a) => !a.startsWith('--')) ?? process.env.GITHUB_REF_NAME
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
if (tag !== `v${version}`) {
  console.error(`Tag ${tag} does not match package.json (v${version}).`)
  process.exit(1)
}
const changelog = readFileSync('CHANGELOG.md', 'utf8').split(/\r?\n/)
if (!changelog.some((l) => l.startsWith(`## [${version}] - `))) {
  console.error(`CHANGELOG.md has no dated section for ${version}. Run scripts/bump-version.mjs first.`)
  process.exit(1)
}
console.log(args.includes('--prerelease') ? version.startsWith('0.') || version.includes('-') : `Tag ${tag} matches package.json and the changelog.`)
