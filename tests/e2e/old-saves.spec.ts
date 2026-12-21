// Saves from 0.1.0 to 0.3.0 that hold bot battles and a leaderboard, opened after 0.4.0
// removed bot battles: the battles stay viewable and are never pruned, and the
// leaderboard file stays exactly as it was.
import { cpSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'

const fixture = path.resolve(__dirname, '../fixtures/saves-v1')
const BATTLE = 'match_mxq5u023xyt2tq'
let app: ElectronApplication | undefined

test.afterEach(async () => { await app?.close(); app = undefined })

test('old bot battles stay viewable and the leaderboard file is untouched', async () => {
  test.setTimeout(180_000)
  const user = mkdtempSync(path.join(tmpdir(), 'stockchess-old-saves-'))
  const data = path.join(user, 'data')
  cpSync(fixture, data, { recursive: true })
  // Two more battles, older than the first, and the limits that 0.3.0 would have applied.
  const battle = JSON.parse(readFileSync(path.join(data, 'matches', `${BATTLE}.json`), 'utf8')) as Record<string, unknown>
  for (const [n, date] of [[1, '2026-01-01T10:00:00.000Z'], [2, '2026-01-02T10:00:00.000Z']] as const) {
    writeFileSync(path.join(data, 'matches', `match_oldbattle${n}.json`), JSON.stringify({ ...battle, id: `match_oldbattle${n}`, date }))
  }
  writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ schemaVersion: 2, settings: { tutorialDone: true, checkUpdatesOnStart: false, keepMatches: 1, keepBattles: 1 } }))
  const leaderboard = readFileSync(path.join(data, 'leaderboard.json'), 'utf8')

  const env = { ...process.env, STOCKCHESS_USER_DATA: user } as Record<string, string>
  delete env.ELECTRON_RENDERER_URL
  delete env.ELECTRON_RUN_AS_NODE
  app = await electron.launch({ args: ['.'], env })
  const page = await app.firstWindow()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message))
  await expect(page.locator('.menu')).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('.menu-item', { hasText: 'Bot vs Bot' })).toHaveCount(0)

  await page.locator('.menu-item', { hasText: 'Match History' }).click()
  await page.getByRole('radio', { name: 'Bot battles' }).click()
  await expect(page.getByTestId('history-row')).toHaveCount(3)
  await expect(page.locator('.history')).toContainText('bot battles from older versions are always kept')
  await page.getByTestId('history-row').first().locator('.history-open').click()
  await expect(page.getByRole('heading', { name: /Stockfish Unleashed won/ })).toBeVisible()
  await page.getByTestId('analyse').click()
  // The old grades are shown at once; the note about older rules goes when the new review is saved.
  await expect(page.getByTestId('stale-analysis')).toHaveCount(0, { timeout: 90_000 })
  await expect(page.getByTestId('analyse')).toHaveText('Analyse again')
  await expect(page.getByTestId('summary')).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'test-results/shots/old-battle-review.png' })

  await page.getByRole('button', { name: 'Back', exact: true }).first().click()
  await page.getByRole('button', { name: 'Back', exact: true }).first().click()
  await page.locator('.menu-item', { hasText: 'Settings' }).click()
  await page.getByRole('tab', { name: 'Storage' }).click()
  await expect(page.getByLabel('Battle limit')).toHaveCount(0)
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'test-results/shots/settings-storage-old-battles.png' })
  await app.close(); app = undefined

  // All three battles are still on disk, analysed one included, and the leaderboard is unchanged.
  const files = readdirSync(path.join(data, 'matches'))
  for (const id of [BATTLE, 'match_oldbattle1', 'match_oldbattle2']) expect(files).toContain(`${id}.json`)
  const saved = files.map((n) => JSON.parse(readFileSync(path.join(data, 'matches', n), 'utf8')) as { mode: string; analysisVersion?: number })
  expect(saved.filter((m) => m.mode === 'battle' && m.analysisVersion).length).toBe(1)
  expect(readFileSync(path.join(data, 'leaderboard.json'), 'utf8')).toBe(leaderboard)
  expect(readdirSync(path.join(data, 'quarantine'))).toEqual([])
  expect(errors).toEqual([])
})
