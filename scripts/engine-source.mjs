// Builds release/<Engine>-<version>-source.zip: the complete corresponding source of the
// engine binaries we distribute, including the networks compiled into them. Every network
// is written out of each distributed binary and compared with the pinned SHA-256.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
const target = `${process.platform}-${process.arch}`
mkdirSync('release', { recursive: true })

for (const id of readdirSync('engines')) {
  const dir = path.resolve('engines', id)
  const manifest = JSON.parse(readFileSync(path.join(dir, 'engine.json'), 'utf8'))
  if (!existsSync(path.join(dir, 'source'))) throw new Error('Run "npm run engine:fetch" first.')
  const name = `${manifest.name}-${manifest.version}-source`
  const tmp = mkdtempSync(path.join(tmpdir(), 'stockchess-source-'))
  try {
    const root = path.join(tmp, name)
    cpSync(path.join(dir, 'source'), root, { recursive: true })
    cpSync(path.join(dir, 'licence'), root, { recursive: true })
    cpSync(path.join(dir, 'SOURCE.md'), path.join(root, 'SOURCE.md'))
    for (const { file } of manifest.binaries[target]) {
      const files = manifest.networks.map((_, i) => `net${i}.nnue`)
      execFileSync(path.join(dir, 'bin', target, file), { cwd: tmp, input: `export_net ${files.join(' ')}\nquit\n` })
      manifest.networks.forEach((net, i) => {
        const got = sha256(path.join(tmp, files[i]))
        if (got !== net.sha256) throw new Error(`${file} contains a different ${net.file}: ${got}`)
        cpSync(path.join(tmp, files[i]), path.join(root, 'src', net.file))
      })
      console.log(`${file}: networks match`)
    }
    const out = path.resolve('release', `${name}.zip`)
    rmSync(out, { force: true })
    const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar'
    execFileSync(tar, ['-a', '-cf', out, '-C', tmp, name])
    console.log(`${out}\n${sha256(out)}`)
  } finally { rmSync(tmp, { recursive: true, force: true }) }
}
