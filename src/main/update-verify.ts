// Update authenticity. Every release carries SHA256SUMS.txt and SHA256SUMS.txt.sig, an Ed25519 signature
// made with the owner's private key, which never enters Git or GitHub (docs/RELEASING.md). The game holds
// only the public key. An update is downloaded only if the checksum list is signed by that key, and
// installed only if the downloaded file matches the list. Plain Node so that tests can run it.
import { createHash, createPublicKey, verify } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, unlinkSync } from 'node:fs'
import path from 'node:path'

export const SUMS_FILE = 'SHA256SUMS.txt'
export const SIGNATURE_FILE = 'SHA256SUMS.txt.sig'
const MAX_SUMS_BYTES = 64 * 1024

export class UpdateRefused extends Error {}

/** Lines of `sha256sum` output: 64 hex digits, two spaces, a file name without folders. */
export function parseSums(text: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    const m = /^([0-9a-f]{64}) {2}([A-Za-z0-9._-]{1,200})$/.exec(line)
    if (!m) throw new UpdateRefused('The checksum list is malformed.')
    out.set(m[2], m[1])
  }
  return out
}

/** True only for an Ed25519 signature by the given public key (base64 DER SPKI) over these exact bytes. */
export function signatureValid(sums: Buffer, signatureBase64: string, publicKeyBase64: string): boolean {
  try {
    const key = createPublicKey({ key: Buffer.from(publicKeyBase64, 'base64'), format: 'der', type: 'spki' })
    if (key.asymmetricKeyType !== 'ed25519') return false
    const sig = Buffer.from(signatureBase64.trim(), 'base64')
    return sig.length === 64 && verify(null, sums, key, sig)
  } catch { return false }
}

export async function sha256File(file: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer)
  return hash.digest('hex')
}

/** The update source written by electron-builder into resources/app-update.yml. */
export interface UpdateSource { provider: 'github' | 'generic'; owner?: string; repo?: string; url?: string }
export function parseUpdateSource(yml: string): UpdateSource | null {
  const get = (k: string) => new RegExp(`^${k}:\\s*['"]?([^'"\\r\\n]+?)['"]?\\s*$`, 'm').exec(yml)?.[1]
  const provider = get('provider')
  if (provider === 'github' && get('owner') && get('repo')) return { provider, owner: get('owner'), repo: get('repo') }
  if (provider === 'generic' && get('url')) return { provider, url: get('url')!.replace(/\/+$/, '') }
  return null
}

/** Where a file of a release lives. Names are checked so that no other path can be built. */
export function releaseFileUrl(src: UpdateSource, version: string, name: string): string {
  if (!/^\d+\.\d+\.\d+(-[a-z]+\.\d+)?$/.test(version) || !/^[A-Za-z0-9._-]+$/.test(name)) throw new UpdateRefused('Unexpected version or file name.')
  if (src.provider === 'github') return `https://github.com/${src.owner}/${src.repo}/releases/download/v${version}/${name}`
  return `${src.url}/${name}`
}

export type Fetch = (url: string, init?: { signal?: AbortSignal }) => Promise<Response>

async function fetchSmall(fetchFn: Fetch, url: string): Promise<Buffer | null> {
  const r = await fetchFn(url)
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${path.basename(url)}`)
  const body = Buffer.from(await r.arrayBuffer())
  if (body.length > MAX_SUMS_BYTES) throw new UpdateRefused('The checksum list is too large.')
  return body
}

/**
 * Downloads and checks the signed checksum list of a release. Throws UpdateRefused when the
 * release is unsigned or the signature is wrong, so nothing of it is ever downloaded or run.
 */
export async function signedSums(fetchFn: Fetch, src: UpdateSource, version: string, publicKey: string): Promise<Map<string, string>> {
  const sums = await fetchSmall(fetchFn, releaseFileUrl(src, version, SUMS_FILE))
  const sig = await fetchSmall(fetchFn, releaseFileUrl(src, version, SIGNATURE_FILE))
  if (!sums || !sig) throw new UpdateRefused(`Version ${version} is not signed, so StockChess will not install it. Download it from the releases page if you trust it.`)
  if (!signatureValid(sums, sig.toString('utf8'), publicKey)) throw new UpdateRefused(`The signature of version ${version} is not valid. The update was refused.`)
  return parseSums(sums.toString('utf8'))
}

/** Throws unless the file's SHA-256 is the one in the signed list for that name. */
export async function checkFile(file: string, name: string, sums: Map<string, string>): Promise<void> {
  const want = sums.get(name)
  if (!want) throw new UpdateRefused(`${name} is not in the signed checksum list.`)
  if ((await sha256File(file)) !== want) throw new UpdateRefused(`${name} does not match its signed checksum. It was deleted and not installed.`)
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
  const hash = createHash('sha256'); const out = createWriteStream(part)
  const started = Date.now(); let transferred = 0; let last = 0
  try {
    const reader = r.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      hash.update(value); transferred += value.length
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
