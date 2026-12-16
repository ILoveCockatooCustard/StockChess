// Fails unless the release tag equals "v" + the version in package.json.
import { readFileSync } from 'node:fs'

const tag = process.argv[2] ?? process.env.GITHUB_REF_NAME
const expected = `v${JSON.parse(readFileSync('package.json', 'utf8')).version}`
if (tag !== expected) {
  console.error(`Tag ${tag} does not match package.json (${expected}).`)
  process.exit(1)
}
console.log(`Tag ${tag} matches package.json.`)
