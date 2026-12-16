// Update manager on top of electron-updater and GitHub Releases.
import { app, type WebContents } from 'electron'
import { existsSync } from 'node:fs'
import path from 'node:path'
import electronUpdater from 'electron-updater'
import type { UpdateState } from '@shared/api'
import type { Settings } from '@shared/schema'

/**
 * Installing from inside the game stays OFF until releases are code-signed and the
 * signature check has been tested end to end (see docs/RELEASING.md). Until then
 * the game only tells the player about a new version and links to the release page.
 */
export const UPDATE_INSTALL_ENABLED = false

export class UpdateManager {
  private state: UpdateState = { status: 'idle' }
  matchActive = false

  constructor(private readonly settings: () => Settings, private readonly target: () => WebContents | undefined, private readonly log: (m: string) => void) {
    const { autoUpdater } = electronUpdater
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false
    autoUpdater.logger = null
    autoUpdater.on('download-progress', (p) => {
      if (this.state.status === 'downloading') this.set({ ...this.state, percent: Math.round(p.percent) })
    })
  }

  private set(s: UpdateState): UpdateState { this.state = s; this.target()?.send('updates:state', s); return s }

  async check(): Promise<UpdateState> {
    if (!app.isPackaged) return this.set({ status: 'unavailable', reason: 'Updates are only available in installed builds.' })
    if (process.env.PORTABLE_EXECUTABLE_DIR) return this.set({ status: 'unavailable', reason: 'The portable version cannot update itself. Download new versions from the releases page.' })
    if (!existsSync(path.join(process.resourcesPath, 'app-update.yml'))) return this.set({ status: 'unavailable', reason: 'This build was made without an update source.' })
    const { autoUpdater } = electronUpdater
    const beta = this.settings().updateChannel === 'beta'
    autoUpdater.allowPrerelease = beta
    autoUpdater.allowDowngrade = false
    this.set({ status: 'checking' })
    try {
      const r = await autoUpdater.checkForUpdates()
      if (!r?.isUpdateAvailable) return this.set({ status: 'current' })
      const notes = r.updateInfo.releaseNotes
      return this.set({
        status: 'available', version: r.updateInfo.version, canInstall: UPDATE_INSTALL_ENABLED,
        notes: typeof notes === 'string' ? notes.replace(/<[^>]+>/g, '') : (notes ?? []).map((n) => `${n.version}\n${n.note ?? ''}`).join('\n\n').replace(/<[^>]+>/g, '')
      })
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      this.log(`update check failed: ${message}`)
      if (/ENOTFOUND|ERR_INTERNET|ERR_NAME|ETIMEDOUT|ECONN|ERR_NETWORK|ERR_CONNECTION/i.test(message)) return this.set({ status: 'offline' })
      return this.set({ status: 'error', message: /404/.test(message) ? 'No published releases were found.' : 'The update check failed. Details are in the log.' })
    }
  }

  async download(): Promise<UpdateState> {
    if (!UPDATE_INSTALL_ENABLED || this.state.status !== 'available') return this.state
    const { version, notes } = this.state
    this.set({ status: 'downloading', version, percent: 0 })
    try {
      await electronUpdater.autoUpdater.downloadUpdate()
      return this.set({ status: 'downloaded', version, notes, canInstall: true })
    } catch (e) {
      this.log(`update download failed: ${String(e)}`)
      return this.set({ status: 'error', message: 'The download failed. Your current version is unchanged.' })
    }
  }

  install(): void {
    if (this.matchActive) throw new Error('Finish or leave your match before installing the update.')
    if (UPDATE_INSTALL_ENABLED && this.state.status === 'downloaded') electronUpdater.autoUpdater.quitAndInstall()
  }
}
