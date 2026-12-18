import { contextBridge, ipcRenderer } from 'electron'
import type { StockChessApi } from '@shared/api'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const call = (channel: string) => (...args: unknown[]): Promise<any> => ipcRenderer.invoke(channel, ...args)

function subscribe<T>(channel: string, fn: (value: T) => void): () => void {
  const listener = (_: unknown, value: T) => fn(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

// Only these named functions are exposed. ipcRenderer itself never leaves this file.
const api: StockChessApi = {
  app: {
    info: call('app:info'), changelog: call('app:changelog'), quit: call('app:quit'), openLink: call('app:open-link'),
    openDataFolder: call('app:open-data'), reportError: call('app:report-error'), debug: call('app:debug'), setMatchActive: call('app:match-active'),
    onSuspend: (fn) => subscribe('system:suspend', fn)
  },
  engine: { search: call('engine:search'), stop: (role) => void ipcRenderer.invoke('engine:stop', role), warmUp: call('engine:warm-up') },
  library: {
    load: call('library:load'), saveBot: call('library:save-bot'), saveCoach: call('library:save-coach'), saveMatch: call('library:save-match'),
    remove: call('library:remove'), saveSettings: call('library:save-settings'), saveLeaderboard: call('library:save-leaderboard'),
    pruneMatches: call('library:prune-matches'), saveUnfinished: call('library:save-unfinished'), clearUnfinished: call('library:clear-unfinished'),
    exportJson: call('library:export-json'), importJson: call('library:import-json'),
    exportPgn: call('library:export-pgn'), importPgn: call('library:import-pgn'), pickImage: call('library:pick-image'),
    onSettings: (fn) => subscribe('settings:changed', fn)
  },
  updates: {
    check: call('updates:check'), download: call('updates:download'), install: call('updates:install'), state: call('updates:state'), reveal: call('updates:reveal'),
    onState: (fn) => subscribe('updates:state', fn)
  }
}

contextBridge.exposeInMainWorld('stockchess', api)
