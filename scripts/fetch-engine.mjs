// Downloads the official engine builds listed in engines/*/engine.json, verifies
// their pinned SHA-256 and unpacks the binary, licence and matching source code.
// Usage: node scripts/fetch-engine.mjs [platform-arch] [--from <dir with zips>]
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, copyFileSync, cpSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const fromIdx = args.indexOf('--from')
const fromDir = fromIdx >= 0 ? args[fromIdx + 1] : null
const target = args.find((a) => /^(win32|linux|darwin)-/.test(a)) ?? `${process.platform}-${process.arch}`

async function obtain(url) {
  const name = path.basename(new URL(url).pathname)
  if (fromDir && existsSync(path.join(fromDir, name))) return readFileSync(path.join(fromDir, name))
  console.log(`  downloading ${url}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Download failed: ${res.status} ${url}`)
  return Buffer.from(await res.arrayBuffer())
}

const enginesDir = path.join(root, 'engines')
for (const id of readdirSync(enginesDir)) {
  const dir = path.join(enginesDir, id)
  const manifestPath = path.join(dir, 'engine.json')
  if (!existsSync(manifestPath)) continue
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const builds = manifest.binaries[target]
  if (!builds) {
    console.error(`${id}: no binaries configured for ${target}. Add them to ${manifestPath}.`)
    process.exitCode = 1
    continue
  }
  for (const build of builds) {
    const out = path.join(dir, 'bin', target, build.file)
    if (existsSync(out) && existsSync(path.join(dir, 'source'))) {
      console.log(`${id}: ${build.file} already present`)
      continue
    }
    const data = await obtain(build.url)
    const hash = createHash('sha256').update(data).digest('hex')
    if (hash !== build.sha256) throw new Error(`Checksum mismatch for ${build.url}\n expected ${build.sha256}\n got      ${hash}`)
    const tmp = mkdtempSync(path.join(tmpdir(), 'stockchess-engine-'))
    try {
      const archive = path.join(tmp, path.basename(new URL(build.url).pathname))
      writeFileSync(archive, data)
      // bsdtar ships with Windows 10+ and macOS and reads both zip and tar.
      const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar'
      execFileSync(tar, ['-xf', archive, '-C', tmp])
      const unpacked = path.join(tmp, 'stockfish')
      mkdirSync(path.dirname(out), { recursive: true })
      copyFileSync(path.join(unpacked, build.file), out)
      mkdirSync(path.join(dir, 'licence'), { recursive: true })
      for (const f of ['Copying.txt', 'AUTHORS', 'README.md']) copyFileSync(path.join(unpacked, f), path.join(dir, 'licence', f))
      cpSync(path.join(unpacked, 'src'), path.join(dir, 'source', 'src'), { recursive: true })
      cpSync(path.join(unpacked, 'scripts'), path.join(dir, 'source', 'scripts'), { recursive: true })
      console.log(`${id}: ${build.file} verified and installed`)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  }
}
