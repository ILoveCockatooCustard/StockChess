// Plays a few moves in a packaged StockChess.exe: first launch, match, autosave, restart, resume.
// Packaged builds refuse Node debugging, so this connects to the page like a browser would.
// Usage: npm run smoke -- <path to StockChess.exe> [expected engine file] [save folder]
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { chromium, type Page } from '@playwright/test'

const exe = process.argv[2]
const expected = process.argv[3]
const data = process.argv[4] ?? mkdtempSync(path.join(tmpdir(), 'stockchess-smoke-'))
const PORT = 9337

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function until(what: string, f: () => Promise<boolean>, ms = 60_000): Promise<void> {
  const t = Date.now()
  while (!(await f().catch(() => false))) { if (Date.now() - t > ms) throw new Error(`timeout: ${what}`); await wait(200) }
}

async function withGame(run: (page: Page) => Promise<void>): Promise<void> {
  const proc = spawn(exe, [`--remote-debugging-port=${PORT}`], { env: { ...process.env, STOCKCHESS_USER_DATA: data }, stdio: 'ignore' })
  const closed = new Promise<void>((r) => proc.on('exit', () => r()))
  await until('debug port', async () => (await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok, 90_000)
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`)
  await until('window', async () => browser.contexts()[0]?.pages().length > 0)
  const page = browser.contexts()[0].pages()[0]
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.locator('.menu, .tutorial').waitFor({ timeout: 60_000 })
  await run(page)
  if (errors.length) throw new Error(errors.join('\n'))
  await page.evaluate(() => window.stockchess.app.quit()).catch(() => {})
  await Promise.race([closed, wait(20_000).then(() => { throw new Error('the game did not close') })])
}

const moves = (page: Page) => page.getByTestId('moves').getByRole('button').count()
async function play(page: Page, from: string, to: string): Promise<void> {
  const before = await moves(page)
  const b = (await page.getByTestId('board').boundingBox())!
  for (const s of [from, to]) await page.mouse.click(b.x + ((s.charCodeAt(0) - 96.5) * b.width) / 8, b.y + ((8.5 - Number(s[1])) * b.height) / 8)
  await until(`reply to ${from}${to}`, async () => (await moves(page)) === before + 2)
}

void (async () => {
  await withGame(async (page) => {
    if (await page.getByTestId('tutorial').isVisible()) await page.getByTestId('tutorial-skip').click()
    console.log(await page.getByTestId('version').textContent())
    const { repoUrl } = await page.evaluate(() => window.stockchess.app.info())
    console.log(`repository: ${repoUrl}`)
    if (!repoUrl) throw new Error('the GitHub buttons are off in this build')
    const engine = await page.evaluate(() => window.stockchess.engine.warmUp())
    console.log(`engine: ${engine}`)
    if (expected && engine !== expected) throw new Error(`expected ${expected}`)
    await page.locator('.menu-item', { hasText: 'Play' }).first().click()
    await page.getByRole('tab', { name: /^Ability/ }).click()
    await page.getByRole('radio', { name: /Evil Rozman/ }).click()
    await page.getByTestId('start-match').click()
    await page.getByTestId('versus').waitFor()
    await page.keyboard.press('Space')
    await page.getByTestId('board').waitFor()
    await play(page, 'e2', 'e4')
    await play(page, 'd2', 'd4')
    await wait(800)
  })
  await withGame(async (page) => {
    await page.locator('.menu-item', { hasText: 'Continue' }).click()
    await page.getByRole('button', { name: 'Resume' }).click()
    if ((await moves(page)) !== 4) throw new Error('the match was not restored')
    await play(page, 'b1', 'c3')
    await wait(500)
  })
  console.log(readFileSync(path.join(data, 'logs', 'stockchess.log'), 'utf8').trim().split('\n').filter((l) => /engine|unusable|CRASH/.test(l)).join('\n'))
  console.log('smoke test passed')
  process.exit(0)
})().catch((e) => { console.error(e); process.exit(1) })
