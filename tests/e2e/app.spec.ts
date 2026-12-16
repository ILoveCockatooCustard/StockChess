// Drives the built desktop app with the real engine and a throwaway save folder.
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

let app: ElectronApplication
let page: Page
let data: string
const errors: string[] = []
const shot = (name: string) => page.screenshot({ path: `test-results/shots/${name}.png` })

async function launch() {
  const env = { ...process.env, STOCKCHESS_USER_DATA: data } as Record<string, string>
  delete env.ELECTRON_RENDERER_URL
  delete env.ELECTRON_RUN_AS_NODE
  app = await electron.launch({ args: ['.'], env })
  page = await app.firstWindow()
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible({ timeout: 30_000 })
}
const menu = (name: string) => page.locator('.menu-item', { hasText: name }).first().click()
const back = () => page.getByRole('button', { name: 'Back', exact: true }).first().click()
const square = async (sq: string) => {
  const b = (await page.getByTestId('board').boundingBox())!
  return { x: b.x + ((sq.charCodeAt(0) - 97 + 0.5) * b.width) / 8, y: b.y + ((8 - Number(sq[1]) + 0.5) * b.height) / 8 }
}
const clickMove = async (from: string, to: string) => { for (const s of [from, to]) { const p = await square(s); await page.mouse.click(p.x, p.y) } }
const fen = () => page.getByTestId('board').getAttribute('data-fen')

test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => { data = mkdtempSync(path.join(tmpdir(), 'stockchess-e2e-')); await launch() })
test.afterAll(async () => { await app?.close() })
test.afterEach(() => { expect(errors.splice(0)).toEqual([]) })

test('main menu shows the version from package.json and opens the changelog', async () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
  await page.waitForTimeout(900)
  await shot('menu')
  await expect(page.getByTestId('version')).toContainText(`StockChess v${version} — Alpha`)
  await expect(page.locator('.menu footer')).toContainText('Powered by Stockfish 17.1')
  await page.getByTestId('version').click()
  await expect(page.getByTestId('changelog')).toContainText('Unreleased')
  await shot('changelog')
  await back()
})

test('the renderer is sandboxed', async () => {
  const r = await page.evaluate(() => ({ require: typeof (window as never as { require: unknown }).require, process: typeof (window as never as { process: unknown }).process }))
  expect(r).toEqual({ require: 'undefined', process: 'undefined' })
  await expect(page.evaluate(() => window.stockchess.engine.search('white', { fen: 'x\nquit' }))).rejects.toThrow()
})

test('plays against Stockfish with clicks, drag and drop, hint, undo, pause and resignation', async () => {
  await menu('Play')
  await page.getByRole('radio', { name: /Evil Rozman/ }).click()
  await page.waitForTimeout(500)
  await shot('play')
  await page.getByTestId('start-match').click()
  await expect(page.getByTestId('board')).toBeVisible()
  const initial = await fen()
  // h1 must be a light square and a1 a dark one.
  const corner = async (sq: string) => {
    const p = await square(sq); const b = (await page.getByTestId('board').boundingBox())!
    const png = await page.screenshot({ clip: { x: p.x - b.width / 20, y: p.y - b.width / 20, width: 3, height: 3 } })
    return app.evaluate(({ nativeImage }, d) => { const px = nativeImage.createFromBuffer(Buffer.from(d, 'base64')).toBitmap(); return px[0] + px[1] + px[2] }, png.toString('base64'))
  }
  expect(await corner('h1')).toBeGreaterThan(await corner('a1'))
  await clickMove('e2', 'e5') // illegal
  expect(await fen()).toBe(initial)
  await clickMove('e2', 'e4')
  await expect(page.getByTestId('moves').getByRole('button')).toHaveCount(2)
  const a = await square('d2'); const b = await square('d4')
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up()
  await expect(page.getByTestId('moves').getByRole('button')).toHaveCount(4)
  await page.getByRole('button', { name: /^Hint/ }).click()
  await expect(page.locator('.arrow')).toBeVisible()
  await page.waitForTimeout(600)
  await shot('game')
  await page.getByRole('button', { name: /^Undo/ }).click()
  await expect(page.getByTestId('moves').getByRole('button')).toHaveCount(2)
  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(page.getByTestId('paused')).toBeVisible()
  await page.getByRole('button', { name: 'Resume' }).click()
  await page.getByTestId('resign').click()
  await page.getByTestId('confirm-yes').click()
  await expect(page.getByTestId('result')).toHaveText('Defeat')
  await page.waitForTimeout(400)
  await shot('result')
  await page.getByRole('button', { name: 'Analyse match' }).click()
  await page.getByTestId('analyse').click()
  await expect(page.getByTestId('summary')).toContainText('Estimated accuracy', { timeout: 60_000 })
  await back(); await back()
})

test('creates a bot with an ability that changes its strength in a real game', async () => {
  await menu('Bot Creator')
  await page.getByTestId('bot-name').fill('Tester')
  await page.waitForTimeout(400)
  await shot('editor')
  await page.getByRole('tab', { name: 'Strength' }).click()
  await page.getByRole('slider', { name: 'Starting Elo' }).fill('1500')
  await page.getByRole('tab', { name: 'Mistakes' }).click()
  await page.getByRole('tab', { name: 'Style' }).click()
  await page.getByRole('tab', { name: /Abilities/ }).click()
  await page.getByTestId('add-rule').click()
  await page.getByLabel('Event').selectOption('castling')
  await page.getByLabel('Event').selectOption('everyTurns')
  await page.getByRole('spinbutton', { name: 'turns' }).fill('2')
  await page.getByRole('spinbutton', { name: 'Elo' }).fill('250')
  await shot('rules')
  await page.getByTestId('save-bot').click()
  await expect(page.locator('.lib-card', { hasText: 'Tester' })).toBeVisible()
  await page.waitForTimeout(500)
  await shot('bots')
  expect(readdirSync(path.join(data, 'data', 'bots'))).toHaveLength(1)
  await back()
  await menu('Play')
  await page.getByRole('radio', { name: /Tester/ }).click()
  await page.getByTestId('start-match').click()
  await expect(page.getByTestId('elo-b')).toHaveAttribute('data-elo', '1500')
  await clickMove('e2', 'e4')
  await expect(page.getByTestId('moves').getByRole('button')).toHaveCount(2)
  await clickMove('d2', 'd4')
  await expect(page.getByTestId('ability-note')).toContainText('Tester has become stronger')
  await expect(page.getByTestId('elo-b')).toHaveAttribute('data-elo', '1750')
  await page.waitForTimeout(350)
  await shot('ability')
  await page.getByRole('button', { name: 'Leave' }).click()
  await page.getByTestId('confirm-yes').click()
})

test('exports and imports bots, and rejects a bad file', async () => {
  const file = path.join(data, 'bot.json')
  const dialogs = (f: string) => app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: p })) as never
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as never
  }, f)
  await dialogs(file)
  await menu('My Bots')
  await page.locator('.lib-card', { hasText: 'Tester' }).getByRole('button', { name: 'Export' }).click()
  await expect(page.locator('.toast')).toContainText('exported')
  expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ schemaVersion: 1, name: 'Tester', startingElo: 1500 })
  await page.getByRole('button', { name: 'Import' }).click()
  await expect(page.locator('.lib-card', { hasText: 'Tester' })).toHaveCount(2)
  writeFileSync(file, JSON.stringify({ schemaVersion: 99, name: 'Future', startingElo: 1 }))
  await page.getByRole('button', { name: 'Import' }).click()
  await expect(page.locator('.toast.error')).toContainText('format version 99')
  await back()
})

test('a bot battle runs, is recorded, and can be analysed', async () => {
  await menu('Bot vs Bot')
  await page.locator('.bot-card', { hasText: 'Evil Rozman' }).click()
  await page.locator('.bot-card', { hasText: 'Berserker' }).click()
  await page.locator('.bot-card', { hasText: 'Unleashed' }).click()
  await page.locator('.bot-card', { hasText: 'Sleeping Dragon' }).click()
  await page.waitForTimeout(400)
  await shot('battle-setup')
  await page.getByTestId('start-battle').click()
  await page.getByRole('radio', { name: '10×' }).click()
  await page.waitForTimeout(3000)
  await shot('battle')
  await page.getByRole('radio', { name: 'Max' }).click()
  await expect(page.getByTestId('battle-result')).toBeVisible({ timeout: 90_000 })
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.getByTestId('confirm-yes').click()
  await page.getByRole('radio', { name: 'Leaderboard' }).click()
  await expect(page.locator('.table')).toContainText('Sleeping Dragon')
  await back()
  await menu('Match History')
  await page.waitForTimeout(400)
  await shot('history')
  await page.getByTestId('history-row').first().locator('.history-open').click()
  await page.getByTestId('analyse').click()
  await expect(page.getByTestId('summary')).toBeVisible({ timeout: 110_000 })
  await page.keyboard.press('ArrowLeft')
  await page.waitForTimeout(400)
  await shot('analysis')
  await back(); await back()
})

test('a tournament plays every pairing and crowns a result', async () => {
  test.setTimeout(400_000)
  await menu('Bot vs Bot')
  await page.getByRole('radio', { name: 'Tournament' }).click()
  await page.locator('.bot-card', { hasText: 'Sleeping Dragon' }).click()
  await page.getByTestId('start-battle').click()
  await page.getByRole('radio', { name: 'Max' }).click()
  await expect(page.locator('.game-right .opening')).toContainText(/wins the tournament|Shared first place/, { timeout: 380_000 })
  await page.waitForTimeout(300)
  await shot('tournament')
  await page.getByRole('button', { name: 'Finish' }).click()
  await back()
})

test('as Black with a clock, the bot opens and the board is turned', async () => {
  await menu('Play')
  await page.getByRole('radio', { name: /The Mirror/ }).click()
  await page.getByRole('radio', { name: 'Black' }).click()
  await page.getByRole('radio', { name: '5+0' }).click()
  await page.waitForTimeout(300)
  await shot('play-black')
  await page.getByTestId('start-match').click()
  await expect(page.getByTestId('moves').getByRole('button')).toHaveCount(1)
  // e7 to e5 on a turned board
  const b = (await page.getByTestId('board').boundingBox())!
  const at = (f: number, r: number) => [b.x + ((7 - f + 0.5) * b.width) / 8, b.y + ((r - 0.5) * b.height) / 8] as const
  await page.mouse.click(...at(4, 7)); await page.mouse.click(...at(4, 5))
  await expect(page.getByTestId('moves').getByRole('button')).toHaveCount(3)
  await expect(page.locator('.clock')).toHaveCount(2)
  await shot('game-black')
  await page.getByRole('button', { name: 'Leave' }).click()
  await page.getByTestId('confirm-yes').click()
})

test('coaches and settings work, and everything survives a restart', async () => {
  await menu('Coaches')
  await page.waitForTimeout(400)
  await shot('coaches')
  await page.getByRole('button', { name: 'New coach' }).click()
  await page.getByLabel('Coach name').fill('Mentor')
  await page.getByRole('tab', { name: 'Teaching' }).click()
  await shot('coach-editor')
  await page.getByTestId('save-coach').click()
  await expect(page.locator('.lib-card', { hasText: 'Mentor' })).toBeVisible()
  await back()
  await menu('Settings')
  await page.getByRole('slider', { name: 'Music volume' }).fill('10')
  for (const t of ['Display', 'Themes', 'Engine', 'Updates', 'About']) { await page.getByRole('tab', { name: t }).click(); await page.waitForTimeout(100); await shot(`settings-${t.toLowerCase()}`) }
  await page.getByRole('tab', { name: 'Updates' }).click()
  await page.getByRole('button', { name: 'Check for updates' }).click()
  await expect(page.getByTestId('update-state')).toContainText('installed builds')
  await page.waitForTimeout(400)
  await app.close()
  await launch()
  await menu('Settings')
  await expect(page.getByRole('slider', { name: 'Music volume' })).toHaveValue('10')
  await back()
  await menu('Coaches')
  await expect(page.locator('.lib-card', { hasText: 'Mentor' })).toBeVisible()
})
