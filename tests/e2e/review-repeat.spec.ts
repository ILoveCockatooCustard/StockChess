// The same game gets the same review after restarting the game with different engine
// settings. Each launch is a new app and a new Stockfish process.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

const OPERA = '[White "Morphy"]\n[Black "Duke Karl and Count Isouard"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0'

let app: ElectronApplication | undefined
let page: Page
const user = mkdtempSync(path.join(tmpdir(), 'stockchess-repeat-'))
const data = path.join(user, 'data')
const errors: string[] = []

/** Writes settings while the game is closed, as a player changing them between sessions would. */
function engineSettings(engineThreads: number, engineHashMb: number) {
  mkdirSync(data, { recursive: true })
  writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ schemaVersion: 3, settings: { tutorialDone: true, checkUpdatesOnStart: false, engineThreads, engineHashMb } }))
}
async function launch() {
  const env = { ...process.env, STOCKCHESS_USER_DATA: user } as Record<string, string>
  delete env.ELECTRON_RENDERER_URL
  delete env.ELECTRON_RUN_AS_NODE
  app = await electron.launch({ args: ['.'], env })
  page = await app.firstWindow()
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await expect(page.locator('.menu')).toBeVisible({ timeout: 30_000 })
}
const matchFile = () => path.join(data, 'matches', readdirSync(path.join(data, 'matches')).find((f) => f.endsWith('.json'))!)
type Graded = { cls: string; evalAfter: unknown; best?: string }
const savedReview = (): string[] | null => {
  const a = (JSON.parse(readFileSync(matchFile(), 'utf8')) as { analysis?: Graded[] }).analysis
  return a ? a.map((x) => `${x.cls} ${JSON.stringify(x.evalAfter)} ${x.best ?? ''}`) : null
}
async function analyseAndRead(): Promise<string[]> {
  await page.getByTestId('analyse').click()
  await expect.poll(savedReview, { timeout: 90_000 }).not.toBeNull()
  return savedReview()!
}

test.afterEach(async () => { await app?.close(); app = undefined; expect(errors.splice(0)).toEqual([]) })

test('the review gives the same grades after restarting with different engine settings', async () => {
  test.setTimeout(300_000)
  engineSettings(4, 256)
  await launch()
  await page.locator('.menu-item', { hasText: 'Analysis' }).first().click()
  await page.getByRole('button', { name: 'Import PGN' }).click()
  await page.getByLabel('PGN').fill(OPERA)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  const first = await analyseAndRead()
  expect(first.some((g) => g.startsWith('brilliant'))).toBe(true)
  await app!.close(); app = undefined

  for (const [threads, hash] of [[1, 16], [2, 1024]]) {
    // Remove the saved review, so the test reads the new one and not the old one.
    const m = JSON.parse(readFileSync(matchFile(), 'utf8')) as Record<string, unknown>
    delete m.analysis; delete m.analysisVersion
    writeFileSync(matchFile(), JSON.stringify(m))
    engineSettings(threads, hash)
    await launch()
    await page.locator('.menu-item', { hasText: 'Analysis' }).first().click()
    await page.getByTestId('history-row').first().locator('.history-open').click()
    expect(await analyseAndRead()).toEqual(first)
    await app!.close(); app = undefined
  }
})
