// Runs a long bot tournament in the real app and watches for leaks.
// Memory is read after a forced garbage collection, so a steady rise means a leak.
// Usage: npm run soak -- [minutes]
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { _electron as electron } from '@playwright/test'

const minutes = Number(process.argv[2] ?? 20)
const SAMPLE_MS = 30_000

interface Sample { t: number; games: number; heapMb: number; nodes: number; listeners: number; appMb: number; engines: number; engineMb: number; files: number }

async function main(): Promise<void> {
  const data = mkdtempSync(path.join(tmpdir(), 'stockchess-soak-'))
  const env = { ...process.env, STOCKCHESS_USER_DATA: data } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({ args: ['.'], env })
  const page = await app.firstWindow()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const mainPid = await app.evaluate(() => process.pid)

  await page.getByTestId('tutorial-skip').click({ timeout: 30_000 })
  // A low limit makes the history reach its steady state early in the run.
  await page.locator('.menu-item', { hasText: 'Settings' }).click()
  await page.getByRole('tab', { name: 'Storage' }).click()
  await page.getByLabel('Battle limit').selectOption('50')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.locator('.menu-item', { hasText: 'Bot vs Bot' }).click()
  await page.getByRole('radio', { name: 'Tournament' }).click()
  for (const b of ['Coward', 'Sleeping Dragon', 'Mirror', 'Unleashed']) await page.locator('.bot-card', { hasText: b }).click()
  await page.getByLabel('Meetings per pair').fill('10')
  await page.getByTestId('start-battle').click()
  await page.getByRole('radio', { name: 'Max' }).click()

  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  const matches = path.join(data, 'data', 'matches')
  /** Engine processes started by this app, with their memory. */
  const engines = () => {
    const q = `Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -eq ${mainPid} -and $_.Name -like 'stockfish*' } | ForEach-Object { $_.WorkingSetSize }`
    const out = execFileSync('powershell', ['-NoProfile', '-Command', q], { encoding: 'utf8' }).trim()
    const sizes = out ? out.split(/\s+/).map(Number) : []
    return { count: sizes.length, mb: sizes.reduce((a, b) => a + b, 0) / 1048576 }
  }
  const sample = async (t: number): Promise<Sample> => {
    await cdp.send('HeapProfiler.collectGarbage')
    const { metrics } = await cdp.send('Performance.getMetrics')
    const get = (n: string) => metrics.find((m) => m.name === n)?.value ?? 0
    const debug = await page.evaluate(() => window.stockchess.app.debug())
    const e = engines()
    const label = (await page.locator('.game-right .opening').textContent()) ?? ''
    return { t, games: Number(/Game (\d+)/.exec(label)?.[1] ?? 0), heapMb: get('JSHeapUsedSize') / 1048576, nodes: get('Nodes'), listeners: get('JSEventListeners'), appMb: debug.appMemoryMb, engines: e.count, engineMb: e.mb, files: readdirSync(matches).length }
  }

  const samples: Sample[] = []
  const began = Date.now()
  while (Date.now() - began < minutes * 60_000) {
    await page.waitForTimeout(SAMPLE_MS)
    const s = await sample((Date.now() - began) / 60_000)
    samples.push(s)
    console.log(`${s.t.toFixed(1)} min, game ${s.games}: heap ${s.heapMb.toFixed(1)} MB, DOM nodes ${s.nodes}, listeners ${s.listeners}, app ${s.appMb} MB, engines ${s.engines} (${s.engineMb.toFixed(0)} MB), match files ${s.files}`)
    if (!s.games) break // the tournament has ended
  }
  // Compare the second quarter, after warm-up and the history limit, with the last quarter.
  const q = Math.floor(samples.length / 4)
  const mean = (a: Sample[], k: keyof Sample) => a.reduce((s, x) => s + x[k], 0) / a.length
  const early = samples.slice(q, q * 2); const late = samples.slice(-q)
  for (const k of ['heapMb', 'nodes', 'listeners', 'appMb', 'engineMb', 'engines'] as const) console.log(`${k}: ${mean(early, k).toFixed(1)} -> ${mean(late, k).toFixed(1)}`)
  console.log(`page errors: ${errors.length}${errors.length ? `\n${errors.join('\n')}` : ''}`)
  await app.close()
}
void main().catch((e) => { console.error(e); process.exit(1) })
