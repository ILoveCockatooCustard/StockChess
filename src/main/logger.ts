import { app } from 'electron'
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BOT_SCHEMA_VERSION, COACH_SCHEMA_VERSION, SAVE_SCHEMA_VERSION } from '@shared/schema'

const dir = (): string => {
  const d = path.join(app.getPath('userData'), 'logs')
  mkdirSync(d, { recursive: true })
  return d
}

/** Version header shared by logs and crash reports. */
export const versions = (): string =>
  `StockChess ${app.getVersion()} | Electron ${process.versions.electron} | ${process.platform}-${process.arch} ${os.release()} | ` +
  `schemas bot=${BOT_SCHEMA_VERSION} coach=${COACH_SCHEMA_VERSION} save=${SAVE_SCHEMA_VERSION}`

export function log(message: string): void {
  const line = `${new Date().toISOString()} ${message}`
  if (!app.isPackaged) console.log(line)
  try {
    const file = path.join(dir(), 'stockchess.log')
    if (existsSync(file) && statSync(file).size > 1024 * 1024) renameSync(file, path.join(dir(), 'stockchess.old.log'))
    appendFileSync(file, line + '\n')
  } catch { /* logging must never break the game */ }
}

/** Crash reports stay on this computer. */
export function crashReport(source: string, detail: string, engine: string): void {
  log(`CRASH ${source}: ${detail}`)
  try {
    writeFileSync(
      path.join(dir(), `crash-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`),
      `${versions()}\nEngine: ${engine}\nSource: ${source}\n\n${detail}\n`
    )
  } catch { /* nothing else to do */ }
}
