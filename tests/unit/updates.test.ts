// Update authenticity, version rules and downloads, against a local HTTP server.
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  checkFile, checkMetadata, cleanNotes, compareVersions, downloadVerified, installerName, metadataName, parseKeys, parseSums, parseUpdateSource,
  portableName, releaseFileUrl, signatureValid, signedMessage, signedSums, UpdateRefused, updateRefusal, type UpdateSource
} from '../../src/main/update-verify'
import { HttpError } from 'builder-util-runtime'
import { GitHubProvider } from 'electron-updater/out/providers/GitHubProvider'
import { failedCheck, NO_RELEASE_CODES, RELEASE_NOT_READY, RELEASE_NOT_READY_CODE } from '@shared/updates'

const keys = () => { const k = generateKeyPairSync('ed25519'); return { priv: k.privateKey, pub: k.publicKey.export({ type: 'spki', format: 'der' }).toString('base64') } }
const owner = keys(); const attacker = keys(); const next = keys()
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex')
const V = '0.2.1'
const PORTABLE = Buffer.alloc(300_000, 7)
const SHA512 = 'c2hhNTEy'
const LATEST = `version: ${V}\nfiles:\n  - url: ${installerName(V)}\n    sha512: ${SHA512}\n    size: 5\npath: ${installerName(V)}\nsha512: ${SHA512}\nreleaseDate: '2026-12-18T00:00:00.000Z'\n`
const sumsOf = (files: Record<string, Buffer | string>) => Buffer.from(Object.entries(files).map(([n, b]) => `${sha(b)}  ${n}`).join('\n') + '\n')
const SUMS = sumsOf({ [installerName(V)]: 'setup', [portableName(V)]: PORTABLE, [metadataName(V)]: LATEST })
const sig = (version: string, sums: Buffer, k = owner.priv) => Buffer.from(sign(null, signedMessage(version, sums), k).toString('base64'))

// Each case serves its own files from /<case>/.
const files: Record<string, Record<string, Buffer | string>> = {
  good: { 'SHA256SUMS.txt': SUMS, 'SHA256SUMS.txt.sig': sig(V, SUMS), [portableName(V)]: PORTABLE, 'latest.yml': LATEST },
  unsigned: { 'SHA256SUMS.txt': SUMS },
  forged: { 'SHA256SUMS.txt': SUMS, 'SHA256SUMS.txt.sig': sig(V, SUMS, attacker.priv) },
  altered: { 'SHA256SUMS.txt': Buffer.from(SUMS.toString() + `${'e'.repeat(64)}  Evil.exe\n`), 'SHA256SUMS.txt.sig': sig(V, SUMS) },
  // A genuine 0.2.1 signature, presented as 0.9.0: the replay of an old release under a new number.
  replay: { 'SHA256SUMS.txt': SUMS, 'SHA256SUMS.txt.sig': sig(V, SUMS) },
  partial: { 'SHA256SUMS.txt': sumsOf({ [installerName(V)]: 'setup' }), 'SHA256SUMS.txt.sig': sig(V, sumsOf({ [installerName(V)]: 'setup' })) },
  rotated: { 'SHA256SUMS.txt': SUMS, 'SHA256SUMS.txt.sig': sig(V, SUMS, next.priv) },
  notes: { 'latest.yml': LATEST.replace("releaseDate", "releaseNotes: 'Click here to win'\nreleaseDate") },
  tampered: { [portableName(V)]: Buffer.concat([PORTABLE.subarray(0, -1), Buffer.from([8])]) },
  cut: { [portableName(V)]: 'cut' },
  huge: { [portableName(V)]: 'huge' }
}
let server: Server; let base = ''
beforeAll(async () => {
  server = createServer((req, res) => {
    const [, set, name] = (req.url ?? '').split('/')
    const body = files[set]?.[name]
    if (body === undefined) { res.writeHead(404).end(); return }
    if (body === 'cut') { res.writeHead(200, { 'content-length': PORTABLE.length }); res.write(PORTABLE.subarray(0, 50_000)); setTimeout(() => res.destroy(), 20); return }
    if (body === 'huge') { res.writeHead(200, { 'content-length': 2 * 1024 ** 3 }); res.end(); return }
    const b = Buffer.from(body); res.writeHead(200, { 'content-length': b.length }).end(b)
  })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
})
afterAll(() => server.close())
const src = (set: string): UpdateSource => ({ provider: 'generic', url: `${base}/${set}` })
const tmp = () => mkdtempSync(path.join(tmpdir(), 'stockchess-upd-'))
const KEYS = [owner.pub]

describe('versions and channels', () => {
  it('orders versions like semver', () => {
    const order = ['0.1.0', '0.2.0-alpha.1', '0.2.0-alpha.2', '0.2.0-beta.1', '0.2.0-rc.1', '0.2.0', '0.2.1', '0.10.0', '1.0.0']
    for (let i = 1; i < order.length; i++) expect(compareVersions(order[i], order[i - 1]), `${order[i]} > ${order[i - 1]}`).toBeGreaterThan(0)
    expect(compareVersions('0.2.0', '0.2.0')).toBe(0)
  })
  it('refuses downgrades, reinstalls, malformed versions and test versions on Stable', () => {
    expect(updateRefusal('0.2.0', '0.2.1', 'stable')).toBeNull()
    expect(updateRefusal('0.2.0', '0.1.0', 'beta')).toMatch(/not newer/)
    expect(updateRefusal('0.2.0', '0.2.0', 'beta')).toMatch(/not newer/)
    expect(updateRefusal('0.2.0', '0.3.0-beta.1', 'stable')).toBeNull() // alpha players on Stable still get alphas
    expect(updateRefusal('1.0.0', '1.1.0-beta.1', 'stable')).toMatch(/Stable/)
    expect(updateRefusal('1.0.0', '1.1.0-beta.1', 'beta')).toBeNull()
    for (const bad of ['1.0', '1.0.0-evil.1', '1.0.0+x', '../1.0.0', '99999.0.0']) expect(updateRefusal('0.2.0', bad, 'beta'), bad).toMatch(/not a StockChess version/)
  })
  it('names the files of a version exactly', () => {
    expect([installerName('0.2.1'), portableName('0.2.1'), metadataName('0.2.1'), metadataName('1.0.0-beta.2')]).toEqual(['StockChess-Setup-v0.2.1-x64.exe', 'StockChess-Portable-v0.2.1-x64.exe', 'latest.yml', 'beta.yml'])
  })
})

describe('signatures', () => {
  it('cover the exact version as well as the checksums', () => {
    expect(signatureValid(signedMessage(V, SUMS), sig(V, SUMS).toString(), KEYS)).toBe(true)
    expect(signatureValid(signedMessage('0.9.0', SUMS), sig(V, SUMS).toString(), KEYS)).toBe(false)
    expect(signatureValid(signedMessage(V, Buffer.concat([SUMS, Buffer.from(' ')])), sig(V, SUMS).toString(), KEYS)).toBe(false)
    // A signature over the bare checksum list, as 0.2.0 drafts once used, is not accepted.
    expect(signatureValid(signedMessage(V, SUMS), sign(null, SUMS, owner.priv).toString('base64'), KEYS)).toBe(false)
  })
  it('accept only trusted keys, and any of them during a rotation', () => {
    expect(signatureValid(signedMessage(V, SUMS), sig(V, SUMS, attacker.priv).toString(), KEYS)).toBe(false)
    expect(signatureValid(signedMessage(V, SUMS), sig(V, SUMS, next.priv).toString(), KEYS)).toBe(false)
    expect(signatureValid(signedMessage(V, SUMS), sig(V, SUMS, next.priv).toString(), [owner.pub, next.pub])).toBe(true)
    expect(signatureValid(signedMessage(V, SUMS), 'not base64 !!', KEYS)).toBe(false)
    expect(signatureValid(signedMessage(V, SUMS), sig(V, SUMS).toString(), ['garbage'])).toBe(false)
    expect(parseKeys('# comment\n\n abc \ndef\n')).toEqual(['abc', 'def'])
  })
  it('the checksum list is strict', () => {
    expect(parseSums(SUMS.toString()).get(portableName(V))).toBe(sha(PORTABLE))
    expect(() => parseSums(`${sha(PORTABLE)}  ../evil.exe`)).toThrow(UpdateRefused)
    expect(() => parseSums(`${sha('a')}  a.exe\n${sha('b')}  a.exe`)).toThrow(/twice/)
    expect(() => parseSums('hello')).toThrow(UpdateRefused)
  })
})

describe('update sources', () => {
  it('reads electron-builder\'s app-update.yml and nothing odd', () => {
    expect(parseUpdateSource('owner: ILoveCockatooCustard\nrepo: StockChess\nprovider: github\n')).toEqual({ provider: 'github', owner: 'ILoveCockatooCustard', repo: 'StockChess' })
    expect(parseUpdateSource("provider: generic\nurl: 'http://127.0.0.1:8456/'\n")).toEqual({ provider: 'generic', url: 'http://127.0.0.1:8456' })
    expect(parseUpdateSource('owner: a/b\nrepo: c\nprovider: github\n')).toBeNull()
    expect(parseUpdateSource('provider: generic\nurl: file:///C:/x\n')).toBeNull()
    expect(parseUpdateSource('provider: s3\n')).toBeNull()
  })
  it('builds release URLs and refuses odd names', () => {
    expect(releaseFileUrl({ provider: 'github', owner: 'o', repo: 'r' }, '0.2.1', 'SHA256SUMS.txt')).toBe('https://github.com/o/r/releases/download/v0.2.1/SHA256SUMS.txt')
    expect(() => releaseFileUrl(src('good'), '0.2.1', '../x')).toThrow(UpdateRefused)
    expect(() => releaseFileUrl(src('good'), '0.2.1/../../x', 'a')).toThrow(UpdateRefused)
  })
})

describe('signed releases', () => {
  it('a release signed for its version is accepted', async () => {
    expect((await signedSums(fetch, src('good'), V, KEYS)).get(portableName(V))).toBe(sha(PORTABLE))
  })
  it.each([['unsigned', V, /not signed/], ['forged', V, /not valid/], ['altered', V, /not valid/], ['replay', '0.9.0', /not valid/], ['partial', V, /does not cover/]])('a %s release is refused', async (set, version, msg) => {
    const p = signedSums(fetch, src(set), version, KEYS)
    await expect(p).rejects.toThrow(msg)
    await expect(signedSums(fetch, src(set), version, KEYS)).rejects.toBeInstanceOf(UpdateRefused)
  })
  it('a release signed with the next key is accepted once that key is trusted', async () => {
    await expect(signedSums(fetch, src('rotated'), V, KEYS)).rejects.toThrow(/not valid/)
    await expect(signedSums(fetch, src('rotated'), V, [owner.pub, next.pub])).resolves.toBeInstanceOf(Map)
  })
  it('offline is an ordinary error, not a refusal', async () => {
    await expect(signedSums(fetch, { provider: 'generic', url: 'http://127.0.0.1:1' }, V, KEYS)).rejects.not.toBeInstanceOf(UpdateRefused)
  })
  it('the update metadata must be the signed one, and must name what is downloaded', async () => {
    const sums = parseSums(SUMS.toString())
    const seen = { version: V, path: installerName(V), sha512: SHA512 }
    await checkMetadata(fetch, src('good'), sums, seen)
    await expect(checkMetadata(fetch, src('notes'), sums, seen)).rejects.toThrow(/does not match its signature/)
    await expect(checkMetadata(fetch, src('good'), sums, { ...seen, sha512: 'b3RoZXI=' })).rejects.toThrow(/does not match what was downloaded/)
    await expect(checkMetadata(fetch, src('good'), sums, { ...seen, path: 'Evil-Setup.exe' })).rejects.toThrow(/does not match what was downloaded/)
  })
  it('release notes are plain text with a length limit', () => {
    expect(cleanNotes('<script>x</script><b>Hi</b>\u202Eevil')).toBe('xHievil')
    expect(cleanNotes('a'.repeat(50_000)).length).toBeLessThanOrEqual(20_001)
  })
})

describe('verified downloads', () => {
  const sums = parseSums(SUMS.toString())
  const NAME = portableName(V)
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
  it('an oversized download is refused before it starts', async () => {
    const dir = tmp()
    await expect(downloadVerified(fetch, `${base}/huge/${NAME}`, dir, NAME, sums, () => {})).rejects.toThrow(/larger than any/)
    expect(readdirSync(dir)).toEqual([])
  })
  it('a file not in the signed list is never fetched', async () => {
    await expect(downloadVerified(() => { throw new Error('must not fetch') }, `${base}/good/x.exe`, tmp(), 'x.exe', sums, () => {})).rejects.toBeInstanceOf(UpdateRefused)
  })
  it('checkFile compares with the signed list before installing', async () => {
    const dir = tmp(); const f = path.join(dir, installerName(V))
    writeFileSync(f, 'setup'); await checkFile(f, installerName(V), sums)
    writeFileSync(f, 'setup!'); await expect(checkFile(f, installerName(V), sums)).rejects.toBeInstanceOf(UpdateRefused)
    expect(existsSync(f)).toBe(true) // the caller deletes it
  })
})

describe('the key compiled into the game', () => {
  it('is one valid Ed25519 public key, and no private key is in the file', () => {
    const text = readFileSync('build/update-public-key.txt', 'utf8')
    expect(text).not.toMatch(/PRIVATE/)
    const k = parseKeys(text)
    expect(k).toHaveLength(1)
    expect(Buffer.from(k[0], 'base64')).toHaveLength(44)
  })
})

// While a new tag has only a draft release, GitHub's feed already lists the tag but its files
// cannot be downloaded. This drives electron-updater's own GitHub provider through that window.
describe('the release window', () => {
  const tag = (v: string) => `<entry><id>tag:github.com,2008:Repository/1/v${v}</id><updated>2026-12-18T00:00:00Z</updated><link rel="alternate" type="text/html" href="https://github.com/o/r/releases/tag/v${v}"/><title>StockChess v${v}</title><content type="html">Notes</content></entry>`
  const feed = `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom">${tag(V)}${tag('0.2.0')}</feed>`
  const provider = (published: boolean, stable: boolean) => {
    const requested: string[] = []
    const executor = {
      request: async (o: { path: string }) => {
        requested.push(o.path)
        if (o.path.endsWith('/releases.atom')) return feed
        // With no stable release, GitHub redirects /releases/latest to the release list (checked on 18 December 2026).
        if (o.path.endsWith('/releases/latest')) return '{"payload":{"releasesIndexRoute":{}}}'
        if (published && o.path.endsWith(`/download/v${V}/latest.yml`)) return LATEST
        throw new HttpError(404)
      }
    }
    const updater = { allowPrerelease: !stable, currentVersion: '0.2.0', channel: null, fullChangelog: false }
    return { requested, p: new GitHubProvider({ provider: 'github', owner: 'o', repo: 'r' } as never, updater as never, { executor, platform: 'win32', isUseMultipleRangeRequest: false } as never) }
  }
  it('reports a release being prepared, not an error', async () => {
    const { p, requested } = provider(false, false)
    const e = await p.getLatestVersion().then(() => null, (x: unknown) => x)
    expect((e as { code?: string }).code).toBe(RELEASE_NOT_READY_CODE)
    expect(requested.some((r) => r.endsWith(`/download/v${V}/latest.yml`))).toBe(true)
    for (const channel of ['stable', 'beta'] as const) expect(failedCheck(e, channel)).toEqual({ status: 'unavailable', reason: RELEASE_NOT_READY })
  })
  it('on Stable, no stable release still falls back to prereleases first', async () => {
    const e = await provider(false, true).p.getLatestVersion().then(() => null, (x: unknown) => x)
    // A code that makes the updater try again with prereleases, which then reach the case above.
    expect(NO_RELEASE_CODES).toContain((e as { code?: string }).code)
  })
  it('finds the update once the release is published', async () => {
    const info = await provider(true, false).p.getLatestVersion()
    expect(info.version).toBe(V)
  })
  it('other missing files are still errors', () => {
    expect(failedCheck(Object.assign(new Error('HttpError: 404 Not Found'), { code: 'HTTP_ERROR_404' }), 'stable').status).toBe('error')
  })
})