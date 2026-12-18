// Which GitHub releases an update check looks at, and what a failed check means for the player.
import type { UpdateState } from './api'

/** 0.x versions and alpha, beta and rc versions are published as prereleases (docs/RELEASING.md). */
export const isPrerelease = (version: string): boolean => version.startsWith('0.') || version.includes('-')

/**
 * Stable looks for stable releases first. While the installed version is itself a prerelease,
 * a missing stable release is not an error: the check falls back to prereleases, so alpha players
 * on the default channel still hear about the next alpha. Beta always includes prereleases.
 */
export function updatePlan(version: string, channel: 'stable' | 'beta'): { allowPrerelease: boolean; fallBackToPrerelease: boolean } {
  return channel === 'beta' ? { allowPrerelease: true, fallBackToPrerelease: false } : { allowPrerelease: false, fallBackToPrerelease: isPrerelease(version) }
}

/** electron-updater's codes for "no release of the requested kind exists". */
export const NO_RELEASE_CODES = ['ERR_UPDATER_LATEST_VERSION_NOT_FOUND', 'ERR_UPDATER_NO_PUBLISHED_VERSIONS']
/** electron-updater's code when the newest release has no update information to download. */
export const RELEASE_NOT_READY_CODE = 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND'
export const RELEASE_NOT_READY = 'A new version is being prepared and cannot be downloaded yet. Check again later.'
const OFFLINE =/ENOTFOUND|ERR_INTERNET|ERR_NAME|ETIMEDOUT|ECONN|ERR_NETWORK|ERR_CONNECTION|EAI_AGAIN/i

export function failedCheck(e: unknown, channel: 'stable' | 'beta'): UpdateState {
  const code = typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : ''
  const message = e instanceof Error ? e.message : String(e)
  if (NO_RELEASE_CODES.includes(code)) {
    return { status: 'unavailable', reason: channel === 'stable' ? 'There is no stable release yet. Choose the Beta channel to hear about alpha and beta versions.' : 'No releases have been published yet.' }
  }
  // GitHub's release feed lists a new tag as soon as it is pushed, before its release is published.
  // Its files cannot be downloaded yet, so for now there is nothing to update to.
  if (code === RELEASE_NOT_READY_CODE) return { status: 'unavailable', reason: RELEASE_NOT_READY }
  if (OFFLINE.test(message)) return { status: 'offline' }
  return { status: 'error', message: /\b404\b/.test(message) ? 'No published releases were found.' : 'The update check failed. Details are in the log.' }
}
