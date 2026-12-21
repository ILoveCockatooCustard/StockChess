// Plays games, reviews and calculations in the real app for a long time and watches for leaks.
// Each round: a game against a bot with up to 12 random legal moves, a review of a
// famous game, and a calculation from one of its positions. A round takes about half a minute.
// Memory is read after a forced garbage collection, so a steady rise means a leak.
// Usage: npm run soak -- [minutes]
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Chess } from 'chess.js'
import { _electron as electron, type Page } from '@playwright/test'

const minutes = Number(process.argv[2] ?? 20)
const OPERA = '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0'

interface Sample { t: number; rounds: number; heapMb: number; nodes: number; listeners: number; appMb: number; engines: number; engineMb: number; files: number }

const menu = (page: Page, name: string) => page.locator('.menu-item', { hasText: name }).first().click()
const back = (page: Page) => page.getByRole('button', { name: 'Back', exact: true }).first().click()

/** A game against a fast classic bot: random legal moves, then resignation. */
async function game(page: Page, random: () => number): Promise<void> {
  await menu(page, 'Play')
  await page.getByRole('tab', { name: /^Classic/ }).click()
  await page.getByRole('radio', { name: /Rookie/ }).click()
  await page.getByTestId('start-match').click()
  // Pressed before the title card is up, Space would do nothing and the card would cover the board.
  await page.getByTestId('versus').waitFor()
  await page.keyboard.press('Space')
  const board = page.getByTestId('board')
  await board.waitFor()
  for (let i = 0; i < 12; i++) {
    if (await page.getByTestId('result').count()) break
    const fen = (await board.getAttribute('data-fen'))!
    const c = new Chess(fen)
    if (c.turn() !== 'w' || c.isGameOver()) { await page.waitForTimeout(100); continue }
    const moves = c.moves({ verbose: true }).filter((m) => !m.promotion)
    if (!moves.length) break
    const m = moves[Math.floor(random() * moves.length)]
    const b = (await board.boundingBox())!
    for (const sq of [m.from, m.to]) await page.mouse.click(b.x + ((sq.charCodeAt(0) - 97 + 0.5) * b.width) / 8, b.y + ((8 - Number(sq[1]) + 0.5) * b.height) / 8)
    // Wait for the bot's reply, or the end of the game.
    await page.waitForFunction((f) => document.querySelector('[data-testid="board"]')?.getAttribute('data-fen')?.split(' ')[1] === 'w' && document.querySelector('[data-testid="board"]')?.getAttribute('data-fen') !== f || !!document.querySelector('[data-testid="result"]'), fen, { timeout: 30_000 })
  }
  if (!(await page.getByTestId('result').count())) { await page.getByTestId('resign').click(); await page.getByTestId('confirm-yes').click() }
  await page.getByTestId('result').waitFor()
  await page.getByRole('button', { name: 'Main menu' }).click()
}

/** Reviews the Opera Game again, and calculates from the position before the sacrifice. */
async function reviewAndCalculate(page: Page, first: boolean): Promise<void> {
  await menu(page, 'Analysis')
  if (first) {
    await page.getByRole('button', { name: 'Import PGN' }).click()
    await page.getByLabel('PGN').fill(`[White "Morphy"]\n[Black "Allies"]\n[Result "1-0"]\n\n${OPERA}`)
    await page.getByRole('button', { name: 'Import', exact: true }).click()
  } else {
    await page.locator('[data-testid="history-row"]', { hasText: 'Morphy' }).first().locator('.history-open').click()
  }
  await page.getByTestId('analyse').click()
  await page.getByTestId('summary').waitFor({ timeout: 120_000 })
  await page.getByRole('button', { name: 'Analyse again' }).waitFor({ timeout: 120_000 })
  await page.getByTestId('moves').getByRole('button').nth(29).click()
  await page.getByTestId('calc-from-here').click()
  await page.getByTestId('calculate').click()
  await page.getByTestId('calc-line').first().waitFor({ timeout: 90_000 })
  await back(page) // to the review
  await back(page) // to the analysis list
  await back(page) // to the menu
}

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
  await menu(page, 'Settings')
  await page.getByRole('tab', { name: 'Storage' }).click()
  await page.getByLabel('Match limit').selectOption('50')
  await back(page)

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
  const sample = async (t: number, rounds: number): Promise<Sample> => {
    await cdp.send('HeapProfiler.collectGarbage')
    const { metrics } = await cdp.send('Performance.getMetrics')
    const get = (n: string) => metrics.find((m) => m.name === n)?.value ?? 0
    const debug = await page.evaluate(() => window.stockchess.app.debug())
    const e = engines()
    return { t, rounds, heapMb: get('JSHeapUsedSize') / 1048576, nodes: get('Nodes'), listeners: get('JSEventListeners'), appMb: debug.appMemoryMb, engines: e.count, engineMb: e.mb, files: readdirSync(matches).length }
  }

  let seed = 1
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const samples: Sample[] = []
  const began = Date.now()
  for (let round = 1; Date.now() - began < minutes * 60_000; round++) {
    try {
      await game(page, random)
      await reviewAndCalculate(page, round === 1)
    } catch (e) {
      await page.screenshot({ path: 'out/soak-failure.png' })
      console.error(`Round ${round} failed; see out/soak-failure.png`)
      await app.close()
      throw e
    }
    const s = await sample((Date.now() - began) / 60_000, round)
    samples.push(s)
    console.log(`${s.t.toFixed(1)} min, round ${s.rounds}: heap ${s.heapMb.toFixed(1)} MB, DOM nodes ${s.nodes}, listeners ${s.listeners}, app ${s.appMb} MB, engines ${s.engines} (${s.engineMb.toFixed(0)} MB), match files ${s.files}`)
  }
  // Compare the second quarter, after warm-up and the history limit, with the last quarter.
  const q = Math.floor(samples.length / 4)
  if (!q) console.log('Too few rounds to compare memory. Run it for longer.')
  const mean = (a: Sample[], k: keyof Sample) => a.reduce((s, x) => s + x[k], 0) / a.length
  const early = samples.slice(q, q * 2); const late = samples.slice(-q)
  if (q) for (const k of ['heapMb', 'nodes', 'listeners', 'appMb', 'engineMb', 'engines'] as const) console.log(`${k}: ${mean(early, k).toFixed(1)} -> ${mean(late, k).toFixed(1)}`)
  console.log(`page errors: ${errors.length}${errors.length ? `\n${errors.join('\n')}` : ''}`)
  await app.close()
}
void main().catch((e) => { console.error(e); process.exit(1) })
