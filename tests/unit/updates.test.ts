// Update authenticity and downloads, against a local HTTP server.
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  checkFile, downloadVerified, parseSums, parseUpdateSource, releaseFileUrl, signatureValid, signedSums, UpdateRefused, type UpdateSource
} from '../../src/main/update-verify'

const keys = () => { const k = generateKeyPairSync('ed25519'); return { priv: k.privateKey, pub: k.publicKey.export({ type: 'spki', format: 'der' }).toString('base64') } }
const owner = keys(); const attacker = keys()
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex')
const PORTABLE = Buffer.alloc(300_000, 7)
const NAME = 'StockChess-Portable-v0.2.1-x64.exe'
const SUMS = Buffer.from(`${sha(PORTABLE)}  ${NAME}\n${sha(Buffer.from('setup'))}  StockChess-Setup-v0.2.1-x64.exe\n`)
const signed = (b: Buffer, k = owner.priv) => sign(null, b, k).toString('base64')

// Each test serves its own files from /<case>/.
const files: Record<string, Record<string, Buffer | 'cut'>> = {
  good: { 'SHA256SUMS.txt': SUMS, 'SHA256SUMS.txt.sig': Buffer.from(signed(SUMS)), [NAME]: PORTABLE },
  unsigned: { 'SHA256SUMS.txt': SUMS },
  forged: { 'SHA256SUMS.txt': SUMS, 'SHA256SUMS.txt.sig': Buffer.from(signed(SUMS, attacker.priv)) },
  altered: { 'SHA256SUMS.txt': Buffer.from(SUMS.toString() + `${'e'.repeat(64)}  Evil.exe\n`), 'SHA256SUMS.txt.sig': Buffer.from(signed(SUMS)) },
  tampered: { [NAME]: Buffer.concat([PORTABLE.subarray(0, -1), Buffer.from([8])]) },
  cut: { [NAME]: 'cut' }
}
let server: Server; let base = ''
beforeAll(async () => {
  server = createServer((req, res) => {
    const [, set, name] = (req.url ?? '').split('/')
    const body = files[set]?.[name]
    if (!body) { res.writeHead(404).end(); return }
    if (body === 'cut') { res.writeHead(200, { 'content-length': PORTABLE.length }); res.write(PORTABLE.subarray(0, 50_000)); setTimeout(() => res.destroy(), 20); return }
    res.writeHead(200, { 'content-length': body.length }).end(body)
  })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
})
afterAll(() => server.close())
const src = (set: string): UpdateSource => ({ provider: 'generic', url: `${base}/${set}` })
const tmp = () => mkdtempSync(path.join(tmpdir(), 'stockchess-upd-'))

describe('signatures', () => {
  it('accept only the owner\'s key over the exact bytes', () => {
    expect(signatureValid(SUMS, signed(SUMS), owner.pub)).toBe(true)
    expect(signatureValid(SUMS, signed(SUMS, attacker.priv), owner.pub)).toBe(false)
    expect(signatureValid(Buffer.concat([SUMS, Buffer.from(' ')]), signed(SUMS), owner.pub)).toBe(false)
    expect(signatureValid(SUMS, 'not base64 !!', owner.pub)).toBe(false)
    expect(signatureValid(SUMS, signed(SUMS), 'garbage')).toBe(false)
  })
  it('the checksum list is strict', () => {
    expect(parseSums(SUMS.toString()).get(NAME)).toBe(sha(PORTABLE))
    expect(() => parseSums(`${sha(PORTABLE)}  ../evil.exe`)).toThrow(UpdateRefused)
    expect(() => parseSums('hello')).toThrow(UpdateRefused)
  })
})

describe('update sources', () => {
  it('reads electron-builder\'s app-update.yml', () => {
    expect(parseUpdateSource('owner: ILoveCockatooCustard\nrepo: StockChess\nprovider: github\n')).toEqual({ provider: 'github', owner: 'ILoveCockatooCustard', repo: 'StockChess' })
    expect(parseUpdateSource("provider: generic\nurl: 'http://127.0.0.1:8456/'\n")).toEqual({ provider: 'generic', url: 'http://127.0.0.1:8456' })
    expect(parseUpdateSource('provider: s3\n')).toBeNull()
  })
  it('builds release URLs and refuses odd names', () => {
    expect(releaseFileUrl({ provider: 'github', owner: 'o', repo: 'r' }, '0.2.1', 'SHA256SUMS.txt')).toBe('https://github.com/o/r/releases/download/v0.2.1/SHA256SUMS.txt')
    expect(() => releaseFileUrl(src('good'), '0.2.1', '../x')).toThrow(UpdateRefused)
    expect(() => releaseFileUrl(src('good'), '0.2.1/../../x', 'a')).toThrow(UpdateRefused)
  })
})

describe('signed checksum list', () => {
  it('is accepted when signed by the owner', async () => {
    expect((await signedSums(fetch, src('good'), '0.2.1', owner.pub)).get(NAME)).toBe(sha(PORTABLE))
  })
  it.each([['unsigned', /not signed/], ['forged', /not valid/], ['altered', /not valid/]])('a %s release is refused', async (set, msg) => {
    await expect(signedSums(fetch, src(set), '0.2.1', owner.pub)).rejects.toThrow(msg)
    await expect(signedSums(fetch, src(set), '0.2.1', owner.pub)).rejects.toBeInstanceOf(UpdateRefused)
  })
  it('offline is an ordinary error, not a refusal', async () => {
    await expect(signedSums(fetch, { provider: 'generic', url: 'http://127.0.0.1:1' }, '0.2.1', owner.pub)).rejects.not.toBeInstanceOf(UpdateRefused)
  })
})

describe('verified downloads', () => {
  const sums = parseSums(SUMS.toString())
  it('download, report progress and speed, and verify', async () => {
    const dir = tmp(); const seen: number[] = []
    const file = await downloadVerified(fetch, `${base}/good/${NAME}`, dir, NAME, sums, (p) => { seen.push(p.transferred); expect(p.bytesPerSecond).toBeGreaterThan(0) })
    expect(readFileSync(file).equals(PORTABLE)).toBe(true)
    expect(seen.at(-1)).toBe(PORTABLE.length)
    expect(readdirSync(dir)).toEqual([NAME])
  })
  it('a tampered file is deleted and refused', async () => {
    const dir = tmp()
    await expect(downloadVerified(fetch, `${base}/tampered/${NAME}`, dir, NAME, sums, () => {})).rejects.toBeInstanceOf(UpdateRefused)
    expect(readdirSync(dir)).toEqual([])
  })
  it('an interrupted download leaves nothing behind, and a retry works', async () => {
    const dir = tmp()
    await expect(downloadVerified(fetch, `${base}/cut/${NAME}`, dir, NAME, sums, () => {})).rejects.toThrow()
    expect(readdirSync(dir)).toEqual([])
    await downloadVerified(fetch, `${base}/good/${NAME}`, dir, NAME, sums, () => {})
    expect(readdirSync(dir)).toEqual([NAME])
  })
  it('a file not in the signed list is never fetched', async () => {
    await expect(downloadVerified(() => { throw new Error('must not fetch') }, `${base}/good/x.exe`, tmp(), 'x.exe', sums, () => {})).rejects.toBeInstanceOf(UpdateRefused)
  })
  it('checkFile compares with the signed list before installing', async () => {
    const dir = tmp(); const f = path.join(dir, 'StockChess-Setup-v0.2.1-x64.exe')
    writeFileSync(f, 'setup'); await checkFile(f, 'StockChess-Setup-v0.2.1-x64.exe', sums)
    writeFileSync(f, 'setup!'); await expect(checkFile(f, 'StockChess-Setup-v0.2.1-x64.exe', sums)).rejects.toBeInstanceOf(UpdateRefused)
    expect(existsSync(f)).toBe(true) // the caller deletes it
  })
})

describe('release signing script', () => {
  it('the public key in the repository is a valid Ed25519 key, and no private key is in it', () => {
    const pub = readFileSync('build/update-public-key.txt', 'utf8').trim()
    expect(Buffer.from(pub, 'base64')).toHaveLength(44)
    expect(signatureValid(SUMS, signed(SUMS), pub)).toBe(false)
  })
})
