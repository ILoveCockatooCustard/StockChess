// Prepares a release locally: bumps package.json and moves the Unreleased notes into
// a dated section. It never commits, tags or pushes.
// Usage: npm run version:patch | version:minor | version:major
//        node scripts/bump-version.mjs 0.9.0-beta.1
import { readFileSync, writeFileSync } from 'node:fs'

const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-(?:alpha|beta|rc)\.\d+)?$/
const arg = process.argv[2]
const read = (f) => JSON.parse(readFileSync(f, 'utf8'))
const current = read('package.json').version
const [, major, minor, patch] = current.match(SEMVER).map(Number)
const next = { patch: `${major}.${minor}.${patch + 1}`, minor: `${major}.${minor + 1}.0`, major: `${major + 1}.0.0` }[arg] ?? arg
if (!next || !SEMVER.test(next)) {
  console.error('Give patch, minor, major, or a version such as 0.9.0-beta.1')
  process.exit(1)
}

const changelog = readFileSync('CHANGELOG.md', 'utf8').replace(/\r\n/g, '\n')
// Versions only go up. The one exception is dating a version that has no changelog section yet.
const newer = next.localeCompare(current, 'en', { numeric: true })
const order = next.split('-')[0] === current.split('-')[0] && next.includes('-') !== current.includes('-') ? (current.includes('-') ? 1 : -1) : newer
if (order < 0 || (order === 0 && changelog.includes(`## [${next}]`))) {
  console.error(`${next} is not newer than ${current}.`)
  process.exit(1)
}
const match = changelog.match(/## \[Unreleased\]\n([\s\S]*?)(?=\n## \[|$)/)
if (!match || !match[1].trim()) {
  console.error('CHANGELOG.md has no Unreleased entries. Describe the release first.')
  process.exit(1)
}
const date = new Date().toISOString().slice(0, 10)
writeFileSync('CHANGELOG.md', changelog.replace(match[0], () => `## [Unreleased]\n\n## [${next}] - ${date}\n\n${match[1].trim()}\n`))
for (const file of ['package.json', 'package-lock.json']) {
  const json = read(file)
  json.version = next
  if (json.packages?.['']) json.packages[''].version = next
  writeFileSync(file, JSON.stringify(json, null, 2) + '\n')
}
console.log(`${current} -> ${next}\nReview the changes, commit them, then ask a maintainer to approve the tag v${next}.`)
