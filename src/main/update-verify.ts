// Update authenticity. Every release carries SHA256SUMS.txt and SHA256SUMS.txt.sig. The signature is an
// Ed25519 signature, made with the owner's private key, over a fixed label, the exact version and the
// checksum list of every downloadable file (signedMessage). The private key never enters Git or GitHub
// (docs/RELEASING.md); the game holds only the public keys. Plain Node so that tests can run it.
//
// What this guarantees, given an honest key:
//  - a release is accepted only for the version it was signed for, so old signed releases cannot be
//    replayed under a new version number, and versions must be newer than the installed one
//  - the installer, the portable file and the update metadata (latest.yml) are the ones that were signed
//  - nothing larger than the limits below is downloaded
import { createHash, createPublicKey, verify } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, unlinkSync } from 'node:fs'
import path from 'node:path'

export const SUMS_FILE = 'SHA256SUMS.txt'
export const SIGNATURE_FILE = 'SHA256SUMS.txt.sig'
const MAX_SMALL_BYTES = 64 * 1024
/** The real files are about 240 MB. */
export const MAX_DOWNLOAD_BYTES = 1024 * 1024 * 1024
export const MAX_NOTES_CHARS = 20_000
const VERSION = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})(?:-(alpha|beta|rc)\.(\d{1,4}))?$/

export class UpdateRefused extends Error {}

// ---------- versions and names ----------
export const validVersion = (v: string): boolean => VERSION.test(v)
const parts = (v: string) => { const m = VERSION.exec(v)!; return { nums: [+m[1], +m[2], +m[3]], pre: m[4] ? { tag: m[4], n: +m[5] } : null } }
const PRE_ORDER = ['alpha', 'beta', 'rc']
/** Semantic version order, for the formats StockChess releases use. */
export function compareVersions(a: string, b: string): number {
  const x = parts(a); const y = parts(b)
  for (let i = 0; i < 3; i++) if (x.nums[i] !== y.nums[i]) return x.nums[i] - y.nums[i]
  if (!x.pre || !y.pre) return (x.pre ? -1 : 0) - (y.pre ? -1 : 0)
  return PRE_ORDER.indexOf(x.pre.tag) - PRE_ORDER.indexOf(y.pre.tag) || x.pre.n - y.pre.n
}
const isPre = (v: string) => v.startsWith('0.') || v.includes('-')

/**
 * Null if the candidate may be offered, else the reason. Only newer versions; on the Stable channel,
 * a prerelease only while the installed version is itself a prerelease (StockChess is in alpha).
 */
export function updateRefusal(current: string, candidate: string, channel: 'stable' | 'beta'): string | null {
  if (!validVersion(candidate)) return `Version "${candidate.slice(0, 30)}" is not a StockChess version.`
  if (validVersion(current) && compareVersions(candidate, current) <= 0) return `Version ${candidate} is not newer than ${current}.`
  if (channel === 'stable' && candidate.includes('-') && !isPre(current)) return `Version ${candidate} is a test version, and you are on the Stable channel.`
  return null
}

export const installerName = (v: string) => `StockChess-Setup-v${v}-x64.exe`
export const portableName = (v: string) => `StockChess-Portable-v${v}-x64.exe`
/** electron-builder names the update metadata after the prerelease tag: beta.yml for 1.0.0-beta.1. */
export const metadataName = (v: string) => `${VERSION.exec(v)?.[4] ?? 'latest'}.yml`

// ---------- signatures ----------
/** The exact bytes that are signed. The label keeps these signatures from meaning anything else. */
export const signedMessage = (version: string, sums: Buffer): Buffer => Buffer.concat([Buffer.from(`StockChess update signature 1\nversion ${version}\n`), sums])

/** Trusted public keys, one per line (base64 DER SPKI). Two during a key rotation. Lines starting with # are comments. */
export const parseKeys = (text: string): string[] => text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))

/** True only for an Ed25519 signature by one of the keys over these exact bytes. */
export function signatureValid(message: Buffer, signatureBase64: string, publicKeys: string[]): boolean {
  const sig = Buffer.from(signatureBase64.trim(), 'base64')
  if (sig.length !== 64) return false
  return publicKeys.some((k) => {
    try {
      const key = createPublicKey({ key: Buffer.from(k, 'base64'), format: 'der', type: 'spki' })
      return key.asymmetricKeyType === 'ed25519' && verify(null, message, key, sig)
    } catch { return false }
  })
}

/** Lines of `sha256sum` output: 64 hex digits, two spaces, a file name without folders. */
export function parseSums(text: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    const m = /^([0-9a-f]{64}) {2}([A-Za-z0-9._-]{1,200})$/.exec(line)
    if (!m) throw new UpdateRefused('The checksum list is malformed.')
    if (out.has(m[2])) throw new UpdateRefused(`The checksum list names ${m[2]} twice.`)
    out.set(m[2], m[1])
  }
  return out
}

export async function sha256File(file: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer)
  return hash.digest('hex')
}

// ---------- where releases live ----------
/** The update source written by electron-builder into resources/app-update.yml. */
export interface UpdateSource { provider: 'github' | 'generic'; owner?: string; repo?: string; url?: string }
export function parseUpdateSource(yml: string): UpdateSource | null {
  const get = (k: string) => new RegExp(`^${k}:\\s*['"]?([^'"\\r\\n]+?)['"]?\\s*$`, 'm').exec(yml)?.[1]
  const name = /^[A-Za-z0-9_.-]{1,100}$/
  const provider = get('provider'); const owner = get('owner'); const repo = get('repo'); const url = get('url')
  if (provider === 'github' && owner && repo && name.test(owner) && name.test(repo)) return { provider, owner, repo }
  if (provider === 'generic' && url && /^https?:\/\/[^\s]+$/.test(url)) return { provider, url: url.replace(/\/+$/, '') }
  return null
}

/** Where a file of a release lives. Names are checked so that no other path can be built. */
export function releaseFileUrl(src: UpdateSource, version: string, name: string): string {
  if (!validVersion(version) || !/^[A-Za-z0-9._-]+$/.test(name) || name.includes('..')) throw new UpdateRefused('Unexpected version or file name.')
  if (src.provider === 'github') return `https://github.com/${src.owner}/${src.repo}/releases/download/v${version}/${name}`
  return `${src.url}/${name}`
}

export type Fetch = (url: string, init?: { signal?: AbortSignal }) => Promise<Response>

async function fetchSmall(fetchFn: Fetch, url: string): Promise<Buffer | null> {
  const r = await fetchFn(url)
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${path.basename(url)}`)
  if (Number(r.headers.get('content-length') ?? 0) > MAX_SMALL_BYTES) throw new UpdateRefused(`${path.basename(url)} is too large.`)
  const body = Buffer.from(await r.arrayBuffer())
  if (body.length > MAX_SMALL_BYTES) throw new UpdateRefused(`${path.basename(url)} is too large.`)
  return body
}

/**
 * Downloads the checksum list of a version and checks that it is signed for exactly that version, and
 * that it covers the installer, the portable file and the update metadata. Throws UpdateRefused when
 * the release is unsigned or the signature is wrong, so nothing of it is downloaded or run.
 */
export async function signedSums(fetchFn: Fetch, src: UpdateSource, version: string, publicKeys: string[]): Promise<Map<string, string>> {
  if (!validVersion(version)) throw new UpdateRefused('Unexpected version.')
  const sums = await fetchSmall(fetchFn, releaseFileUrl(src, version, SUMS_FILE))
  const sig = await fetchSmall(fetchFn, releaseFileUrl(src, version, SIGNATURE_FILE))
  if (!sums || !sig) throw new UpdateRefused(`Version ${version} is not signed, so StockChess will not install it. Download it from the releases page if you trust it.`)
  if (!signatureValid(signedMessage(version, sums), sig.toString('utf8'), publicKeys)) throw new UpdateRefused(`The signature of version ${version} is not valid. The update was refused.`)
  const list = parseSums(sums.toString('utf8'))
  for (const name of [installerName(version), portableName(version), metadataName(version)])
    if (!list.has(name)) throw new UpdateRefused(`The signed checksum list of version ${version} does not cover ${name}.`)
  return list
}

/** What electron-updater read from the update metadata, to compare with the signed copy. */
export interface UpdateMetadata { version: string; path: string; sha512: string }

/**
 * Fetches the update metadata itself, checks it against the signed list, and confirms that what
 * electron-updater is about to download is exactly what it names.
 */
export async function checkMetadata(fetchFn: Fetch, src: UpdateSource, sums: Map<string, string>, seen: UpdateMetadata): Promise<void> {
  const name = metadataName(seen.version)
  const yml = await fetchSmall(fetchFn, releaseFileUrl(src, seen.version, name))
  if (!yml || createHash('sha256').update(yml).digest('hex') !== sums.get(name)) throw new UpdateRefused(`The update information of version ${seen.version} does not match its signature.`)
  const text = yml.toString('utf8')
  const field = (k: string) => new RegExp(`^${k}:\\s*['"]?([^'"\\r\\n]+?)['"]?\\s*$`, 'm').exec(text)?.[1]
  if (field('version') !== seen.version || field('path') !== installerName(seen.version) || field('sha512') !== seen.sha512 || seen.path !== installerName(seen.version))
    throw new UpdateRefused(`The update information of version ${seen.version} does not match what was downloaded.`)
}

/** Throws unless the file's SHA-256 is the one in the signed list for that name. */
export async function checkFile(file: string, name: string, sums: Map<string, string>): Promise<void> {
  const want = sums.get(name)
  if (!want) throw new UpdateRefused(`${name} is not in the signed checksum list.`)
  if ((await sha256File(file)) !== want) throw new UpdateRefused(`${name} does not match its signed checksum. It was deleted and not installed.`)
}

export const cleanNotes = (notes: string): string => {
  const plain = notes.replace(/<[^>]*>/g, '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]/g, '').trim()
  return plain.length > MAX_NOTES_CHARS ? `${plain.slice(0, MAX_NOTES_CHARS)}…` : plain
}

export interface Progress { transferred: number; total: number; bytesPerSecond: number }

/**
 * Downloads one release file to `dir`, checking it against the signed list as it arrives.
 * Writes to a .part file first, so an interrupted download never looks complete.
 */
export async function downloadVerified(fetchFn: Fetch, url: string, dir: string, name: string, sums: Map<string, string>, onProgress: (p: Progress) => void, signal?: AbortSignal): Promise<string> {
  const want = sums.get(name)
  if (!want) throw new UpdateRefused(`${name} is not in the signed checksum list.`)
  mkdirSync(dir, { recursive: true })
  const final = path.join(dir, name); const part = `${final}.part`
  if (existsSync(part)) unlinkSync(part)
  const r = await fetchFn(url, { signal })
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status} for ${name}`)
  const total = Number(r.headers.get('content-length') ?? 0)
  if (total > MAX_DOWNLOAD_BYTES) throw new UpdateRefused(`${name} is larger than any StockChess release.`)
  const hash = createHash('sha256'); const out = createWriteStream(part)
  const started = Date.now(); let transferred = 0; let last = 0
  try {
    const reader = r.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      transferred += value.length
      if (transferred > MAX_DOWNLOAD_BYTES) { await reader.cancel(); throw new UpdateRefused(`${name} is larger than any StockChess release.`) }
      hash.update(value)
      if (!out.write(value)) await new Promise<void>((ok) => out.once('drain', () => ok()))
      const now = Date.now()
      if (now - last > 200) { last = now; onProgress({ transferred, total, bytesPerSecond: transferred / Math.max(0.001, (now - started) / 1000) }) }
    }
    await new Promise<void>((ok, fail) => out.end((e?: Error | null) => (e ? fail(e) : ok())))
  } catch (e) {
    out.destroy(); if (existsSync(part)) unlinkSync(part)
    throw e
  }
  if (total && transferred !== total) { unlinkSync(part); throw new Error('The download was interrupted. Try again.') }
  if (hash.digest('hex') !== want) { unlinkSync(part); throw new UpdateRefused(`${name} does not match its signed checksum. It was deleted.`) }
  if (existsSync(final)) unlinkSync(final)
  renameSync(part, final)
  onProgress({ transferred, total: total || transferred, bytesPerSecond: transferred / Math.max(0.001, (Date.now() - started) / 1000) })
  return final
}
