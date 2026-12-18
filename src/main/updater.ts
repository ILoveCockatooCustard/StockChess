// In-game updates through electron-updater and GitHub Releases.
//
//  check     latest.yml from the chosen channel, then the release's signed checksum list
//  download  installed: electron-updater fetches the installer (it checks the SHA-512 in latest.yml);
//            portable: the new portable file is downloaded to the save folder for manual replacement
//  verify    the file must match the checksum list signed with the owner's key (update-verify.ts)
//  install   only on the player's request, never during a match, and only after verifying again
//
// Nothing is installed when the game quits, and an unsigned or altered update is deleted, not run.
import { app, net, shell, type WebContents } from 'electron'
import { existsSync, readFileSync, unlinkSync } from 'node:fs'
import path from 'node:path'
import electronUpdater, { type UpdateInfo } from 'electron-updater'
import type { UpdateState } from '@shared/api'
import type { Settings } from '@shared/schema'
import { failedCheck, NO_RELEASE_CODES, updatePlan } from '@shared/updates'
import {
  checkFile, checkMetadata, cleanNotes, downloadVerified, installerName, parseKeys, parseUpdateSource, portableName, releaseFileUrl, signedSums, UpdateRefused, updateRefusal, type UpdateSource
} from './update-verify'

declare const __UPDATE_PUBLIC_KEYS__: string
const KEYS = parseKeys(__UPDATE_PUBLIC_KEYS__)

/** Installing is allowed because every update must carry the owner's signature (docs/RELEASING.md). */
export const UPDATE_INSTALL_ENABLED = true

const OFFLINE = /ENOTFOUND|ERR_INTERNET|ERR_NAME|ETIMEDOUT|ECONN|ERR_NETWORK|ERR_CONNECTION|EAI_AGAIN|socket hang up|aborted/i
// Release notes are shown as plain text, never as HTML, and are not covered by the signature.
const notesOf = (info: UpdateInfo): string => { const n = info.releaseNotes; return cleanNotes(typeof n === 'string' ? n : (n ?? []).map((x) => `${x.version}\n${x.note ?? ''}`).join('\n\n')) }

export class UpdateManager {
  private state: UpdateState = { status: 'idle' }
  matchActive = false
  private readonly portable = !!process.env.PORTABLE_EXECUTABLE_DIR
  private info: UpdateInfo | null = null
  private sums: Map<string, string> | null = null
  private installer: { file: string; name: string } | null = null
  private portableFile: string | null = null
  private busy = false

  constructor(private readonly settings: () => Settings, private readonly target: () => WebContents | undefined, private readonly log: (m: string) => void) {
    const { autoUpdater } = electronUpdater
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false
    autoUpdater.disableWebInstaller = true
    autoUpdater.allowDowngrade = false
    autoUpdater.logger = { info: () => {}, warn: (m: unknown) => log(`updater: ${String(m)}`), error: (m: unknown) => log(`updater: ${String(m)}`), debug: () => {} }
    autoUpdater.on('download-progress', (p) => {
      if (this.state.status === 'downloading') this.set({ ...this.state, percent: Math.round(p.percent), transferred: p.transferred, total: p.total, bytesPerSecond: p.bytesPerSecond })
    })
  }

  getState(): UpdateState { return this.state }
  private set(s: UpdateState): UpdateState { this.state = s; this.target()?.send('updates:state', s); return s }

  private source(): UpdateSource | null {
    const file = path.join(process.resourcesPath, 'app-update.yml')
    return existsSync(file) ? parseUpdateSource(readFileSync(file, 'utf8')) : null
  }

  async check(): Promise<UpdateState> {
    if (this.busy) return this.state
    if (!app.isPackaged) return this.set({ status: 'unavailable', reason: 'Updates are only available in packaged builds.' })
    const src = this.source()
    if (!src) return this.set({ status: 'unavailable', reason: 'This build was made without an update source.' })
    const { autoUpdater } = electronUpdater
    const channel = this.settings().updateChannel
    const plan = updatePlan(app.getVersion(), channel)
    this.busy = true
    this.set({ status: 'checking' })
    try {
      autoUpdater.allowPrerelease = plan.allowPrerelease
      const r = await autoUpdater.checkForUpdates().catch(async (e: unknown) => {
        const code = (e as { code?: string } | null)?.code ?? ''
        if (!plan.fallBackToPrerelease || !NO_RELEASE_CODES.includes(code)) throw e
        this.log('no stable release yet: checking prereleases')
        autoUpdater.allowPrerelease = true
        return autoUpdater.checkForUpdates()
      })
      if (!r?.isUpdateAvailable) { this.info = null; return this.set({ status: 'current' }) }
      this.info = r.updateInfo
      const version = String(r.updateInfo.version)
      // Version, channel, signature and metadata are all checked before anything large is downloaded.
      let refusal: string | undefined
      this.sums = null
      try {
        const reason = updateRefusal(app.getVersion(), version, channel)
        if (reason) throw new UpdateRefused(reason)
        const sums = await signedSums((u, i) => net.fetch(u, i), src, version, KEYS)
        const file = r.updateInfo.files?.[0]
        if (!file || r.updateInfo.files.length !== 1) throw new UpdateRefused(`The update information of version ${version} is not as expected.`)
        await checkMetadata((u, i) => net.fetch(u, i), src, sums, { version, path: path.basename(new URL(file.url, 'https://x/').pathname), sha512: file.sha512 })
        this.sums = sums
      } catch (e) {
        if (!(e instanceof UpdateRefused)) throw e
        refusal = e.message; this.log(`update ${version} refused: ${e.message}`)
      }
      return this.set({ status: 'available', version, notes: notesOf(r.updateInfo), canInstall: UPDATE_INSTALL_ENABLED && !!this.sums, portable: this.portable, ...(refusal ? { refusal } : {}) })
    } catch (e) {
      this.log(`update check failed: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`)
      return this.set(failedCheck(e, channel))
    } finally { this.busy = false }
  }

  async download(): Promise<UpdateState> {
    const s = this.state
    if (this.busy || !this.info || !this.sums || !((s.status === 'available' && s.canInstall) || (s.status === 'error' && s.retry === 'download'))) return this.state
    const version = this.info.version; const notes = notesOf(this.info); const sums = this.sums
    const src = this.source()
    if (!src) return this.state
    this.busy = true
    this.set({ status: 'downloading', version, percent: 0, transferred: 0, total: 0, bytesPerSecond: 0 })
    try {
      if (this.portable) {
        const name = portableName(version)
        this.portableFile = await downloadVerified((u, i) => net.fetch(u, i), releaseFileUrl(src, version, name), path.join(app.getPath('userData'), 'updates'), name, sums, (p) => {
          if (this.state.status === 'downloading') this.set({ ...this.state, percent: p.total ? Math.round((p.transferred / p.total) * 100) : 0, ...p })
        })
        this.log(`portable ${version} downloaded and verified`)
        return this.set({ status: 'downloaded', version, notes, portable: true, file: this.portableFile })
      }
      const files = await electronUpdater.autoUpdater.downloadUpdate()
      const name = installerName(version)
      const file = files.find((f) => path.basename(f) === name)
      if (!file) throw new Error('The installer is missing after the download.')
      try { await checkFile(file, name, sums) } catch (e) { try { unlinkSync(file) } catch { /* already gone */ } throw e }
      this.installer = { file, name }
      this.log(`installer ${version} downloaded and verified`)
      return this.set({ status: 'downloaded', version, notes, portable: false })
    } catch (e) {
      const message = e instanceof Error ? e.message.split('\n')[0] : String(e)
      this.log(`update download failed: ${message}`)
      return this.set({
        status: 'error', retry: e instanceof UpdateRefused ? 'check' : 'download',
        message: e instanceof UpdateRefused ? message : OFFLINE.test(message) || /interrupted/i.test(message) ? 'The download was interrupted. Check your connection and try again.' : 'The download failed. Your current version is unchanged.'
      })
    } finally { this.busy = false }
  }

  /** Never during a match, and only for an installer that still matches its signed checksum. */
  async install(): Promise<void> {
    if (this.matchActive) throw new Error('Finish or leave your match before installing the update.')
    if (this.portable || this.state.status !== 'downloaded' || !this.installer || !this.sums) throw new Error('There is no verified update to install.')
    // electron-updater runs the file it downloaded. It must be the one that was verified, still unchanged.
    const runs = (electronUpdater.autoUpdater as unknown as { installerPath: string | null }).installerPath
    try {
      if (!runs || path.resolve(runs) !== path.resolve(this.installer.file)) throw new UpdateRefused('The installer to run is not the one that was verified.')
      await checkFile(this.installer.file, this.installer.name, this.sums)
    } catch (e) {
      try { unlinkSync(this.installer.file) } catch { /* already gone */ }
      this.installer = null
      this.set({ status: 'error', retry: 'check', message: e instanceof Error ? e.message : String(e) })
      throw e
    }
    this.log(`installing ${this.state.version}`)
    // Silent install over the current one, then StockChess starts again. Saves live outside the install folder.
    electronUpdater.autoUpdater.quitAndInstall(true, true)
  }

  /** Shows the downloaded portable file, so the player can replace the old one. */
  reveal(): void { if (this.portableFile && existsSync(this.portableFile)) shell.showItemInFolder(this.portableFile) }
}
