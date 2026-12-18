// Update manager on top of electron-updater and GitHub Releases.
import { app, type WebContents } from 'electron'
import { existsSync } from 'node:fs'
import path from 'node:path'
import electronUpdater from 'electron-updater'
import type { UpdateState } from '@shared/api'
import type { Settings } from '@shared/schema'
import { failedCheck, NO_RELEASE_CODES, updatePlan } from '@shared/updates'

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
    const channel = this.settings().updateChannel
    const plan = updatePlan(app.getVersion(), channel)
    autoUpdater.allowDowngrade = false
    this.set({ status: 'checking' })
    try {
      autoUpdater.allowPrerelease = plan.allowPrerelease
      let r = await autoUpdater.checkForUpdates().catch(async (e: unknown) => {
        const code = (e as { code?: string } | null)?.code ?? ''
        if (!plan.fallBackToPrerelease || !NO_RELEASE_CODES.includes(code)) throw e
        this.log('no stable release yet: checking prereleases')
        autoUpdater.allowPrerelease = true
        return autoUpdater.checkForUpdates()
      })
      if (!r?.isUpdateAvailable) r = null
      if (!r) return this.set({ status: 'current' })
      const notes = r.updateInfo.releaseNotes
      return this.set({
        status: 'available', version: r.updateInfo.version, canInstall: UPDATE_INSTALL_ENABLED,
        notes: typeof notes === 'string' ? notes.replace(/<[^>]+>/g, '') : (notes ?? []).map((n) => `${n.version}\n${n.note ?? ''}`).join('\n\n').replace(/<[^>]+>/g, '')
      })
    } catch (e) {
      this.log(`update check failed: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`)
      return this.set(failedCheck(e, channel))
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
