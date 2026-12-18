// Upgrades between two real packaged builds through a local update server, and tries every way an
// update can go wrong. The builds use another name, app id and a throwaway key, so an installed
// StockChess is never touched. Takes about 15 minutes. Windows only.
// Usage: node scripts/update-test.mjs [work folder]
import { execFileSync, spawn } from 'node:child_process'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { chromium } from '@playwright/test'

const work = path.resolve(process.argv[2] ?? path.join(tmpdir(), 'stockchess-update-test'))
const PORT = 8457
const FEED = `http://127.0.0.1:${PORT}`
const NAME = 'StockChess Update Test'
const EXE = `${NAME}.exe`
const install = path.join(work, 'installed')
const results = []
const check = (what, ok, detail = '') => { results.push([ok, what]); console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`) }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const sha256 = (f) => createHash('sha256').update(readFileSync(f)).digest('hex')
const sha512b64 = (b) => createHash('sha512').update(b).digest('base64')
const npx = path.join(path.dirname(process.execPath), 'npx.cmd')
// .cmd files need a shell, which does not quote arguments with spaces by itself.
const run = (cmd, args, env = {}) => { const shell = cmd.endsWith('.cmd'); execFileSync(shell ? `\"${cmd}\"` : cmd, shell ? args.map((a) => (/\s/.test(a) ? `\"${a}\"` : a)) : args, { stdio: 'inherit', env: { ...process.env, ...env }, shell }) }
const cache = path.join(process.env.LOCALAPPDATA, 'stockchess-updatetest-updater')
const uninstallKeys = () => execFileSync('powershell', ['-NoProfile', '-Command', "Get-ItemProperty HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\* | Where-Object DisplayName -like 'StockChess*' | ForEach-Object { $_.DisplayName + '|' + $_.InstallLocation }"]).toString().trim().split(/\r?\n/).filter(Boolean).sort()

// The uninstaller copies itself and returns at once, so wait until it has really finished.
const uninstalled = async () => { for (let i = 0; i < 120 && uninstallKeys().some((k) => k.startsWith(NAME)); i++) await wait(500) }
rmSync(work, { recursive: true, force: true }); mkdirSync(work, { recursive: true })
const before = uninstallKeys()

// ---------- keys and builds ----------
const owner = generateKeyPairSync('ed25519'); const attacker = generateKeyPairSync('ed25519')
const pubFile = path.join(work, 'test-public-key.txt')
writeFileSync(pubFile, owner.publicKey.export({ type: 'spki', format: 'der' }).toString('base64'))
function build(version, out, notes) {
  run(npx, ['electron-vite', 'build'], { STOCKCHESS_UPDATE_PUBLIC_KEY_FILE: pubFile })
  run(npx, ['electron-builder', '--win', '--x64', '--publish', 'never', `-c.productName=${NAME}`, '-c.appId=io.github.stockchess.updatetest', '-c.extraMetadata.name=stockchess-updatetest',
    `-c.extraMetadata.version=${version}`, `-c.directories.output=${out}`, '-c.publish.provider=generic', `-c.publish.url=${FEED}`, `-c.releaseInfo.releaseNotes=${notes}`])
}
const A = path.join(work, 'a'); const B = path.join(work, 'b')
build('0.2.0', A, 'Old version.'); build('0.2.1', B, 'Test release 0.2.1: everything is faster.')
const setupB = 'StockChess-Setup-v0.2.1-x64.exe'; const portableB = 'StockChess-Portable-v0.2.1-x64.exe'

// Sign each release as the owner would: SHA256SUMS.txt of every file, then scripts/sign-release.mjs.
const signer = path.join(work, 'signer'); mkdirSync(path.join(signer, 'build'), { recursive: true })
copyFileSync(pubFile, path.join(signer, 'build', 'update-public-key.txt'))
const ownerKey = path.join(work, 'owner.pem'); writeFileSync(ownerKey, owner.privateKey.export({ type: 'pkcs8', format: 'pem' }))
function release(dir) {
  const assets = readdirSync(dir).filter((f) => /\.(exe|zip|yml|blockmap)$/.test(f) && !f.startsWith('builder-')).sort()
  writeFileSync(path.join(dir, 'SHA256SUMS.txt'), assets.map((f) => `${sha256(path.join(dir, f))}  ${f}`).join('\n') + '\n')
  execFileSync(process.execPath, [path.resolve('scripts/sign-release.mjs'), dir, ownerKey], { cwd: signer, stdio: 'inherit' })
  return { sums: readFileSync(path.join(dir, 'SHA256SUMS.txt')), sig: readFileSync(path.join(dir, 'SHA256SUMS.txt.sig')) }
}
const relA = release(A); const relB = release(B)
check('the signing script signs a complete release', relB.sig.length > 80)
const forgedSig = Buffer.from(sign(null, Buffer.concat([Buffer.from('StockChess update signature 1\nversion 0.2.1\n'), relB.sums]), attacker.privateKey).toString('base64'))
const latest = readFileSync(path.join(B, 'latest.yml'), 'utf8')
// What someone who controls the hosting, but not the key, could try:
const evil = readFileSync(path.join(A, 'StockChess-Setup-v0.2.0-x64.exe'))
const variants = {
  evil: latest.replace(/sha512: .+/g, `sha512: ${sha512b64(evil)}`).replace(/size: \d+/g, `size: ${evil.length}`), // another installer, with matching metadata
  replay: latest.replace(/^version: .+$/m, 'version: 0.2.5'), // the genuine 0.2.1, offered as 0.2.5
  notes: latest.replace(/^releaseNotes: .+$/m, "releaseNotes: 'Urgent: download the fix from evil.example'") // altered release notes
}

// ---------- update server ----------
let mode = 'good'
const server = createServer((req, res) => {
  const name = decodeURIComponent((req.url ?? '/').split('?')[0].slice(1))
  const send = (body, type = 'application/octet-stream') => res.writeHead(200, { 'content-type': type, 'content-length': body.length }).end(body)
  const dir = mode === 'downgrade' ? A : B
  const rel = mode === 'downgrade' ? relA : relB
  // A release that is listed but not published yet: its files cannot be downloaded.
  if (mode === 'draft') return res.writeHead(404).end()
  if (name === 'latest.yml') return send(Buffer.from(variants[mode] ?? readFileSync(path.join(dir, 'latest.yml'), 'utf8')), 'text/yaml')
  if (name === 'SHA256SUMS.txt') return send(rel.sums, 'text/plain')
  if (name === 'SHA256SUMS.txt.sig') return mode === 'unsigned' ? res.writeHead(404).end() : send(mode === 'forged' ? forgedSig : rel.sig, 'text/plain')
  if (name === setupB && mode === 'swap') return send(evil) // metadata and signature are genuine, the file is not
  if (name === setupB && mode === 'cut') {
    const body = readFileSync(path.join(B, setupB))
    res.writeHead(200, { 'content-length': body.length }); res.write(body.subarray(0, body.length / 3)); setTimeout(() => res.destroy(), 50); return
  }
  if (/^[\w.-]+$/.test(name) && existsSync(path.join(dir, name))) return send(readFileSync(path.join(dir, name)))
  res.writeHead(404).end()
})
const listen = () => new Promise((ok) => server.listen(PORT, '127.0.0.1', ok))
const unlisten = () => new Promise((ok) => { server.close(() => ok()); server.closeAllConnections() })

// ---------- driving the game ----------
async function launch(exe, data, port) {
  const proc = spawn(exe, [`--remote-debugging-port=${port}`], { env: { ...process.env, STOCKCHESS_USER_DATA: data }, stdio: 'ignore' })
  let browser
  for (let i = 0; i < 300 && !browser; i++) { browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null); if (!browser) await wait(300) }
  while (!browser.contexts()[0]?.pages().length) await wait(200)
  const page = browser.contexts()[0].pages()[0]
  await page.locator('.menu, .tutorial').waitFor({ timeout: 60_000 })
  if (await page.getByTestId('tutorial').isVisible()) await page.getByTestId('tutorial-skip').click()
  await page.locator('.menu').waitFor()
  return { proc, page, quit: async () => { await page.evaluate(() => window.stockchess.app.quit()).catch(() => {}); for (let i = 0; i < 100 && proc.exitCode === null; i++) await wait(200); if (proc.exitCode === null) proc.kill() } }
}
const api = (page, f) => page.evaluate(f)
const state = (page) => api(page, () => window.stockchess.updates.state())
const checkUpdate = (page) => api(page, () => window.stockchess.updates.check())
const shot = (page, n) => page.screenshot({ path: path.join(work, `${n}.png`) })
async function openUpdates(page) {
  if (!(await page.getByTestId('update-state').isVisible().catch(() => false))) {
    await page.locator('.menu-item', { hasText: 'Settings' }).first().click()
    await page.getByRole('tab', { name: 'Updates' }).click()
  }
}

try {
  await listen()
  // ---------- installed version ----------
  run(path.join(A, 'StockChess-Setup-v0.2.0-x64.exe'), ['/S', `/D=${install}`])
  check('0.2.0 installed', existsSync(path.join(install, EXE)))
  const data = path.join(work, 'data')
  let g = await launch(path.join(install, EXE), data, 9351)
  check('0.2.0 runs', /v0\.2\.0/.test(await g.page.getByTestId('version').textContent()))
  // Something of everything a player keeps.
  await api(g.page, async () => {
    const s = window.stockchess
    const lib = await s.library.load()
    await s.library.saveBot({ schemaVersion: 3, id: 'bot_update', name: 'Survivor', startingElo: 1100, classic: true })
    await s.library.saveCoach({ schemaVersion: 2, id: 'coach_update', name: 'Coach Survivor' })
    await s.library.saveSettings({ ...lib.settings, playerName: 'Updater', favouriteBots: ['classic-rookie'], checkUpdatesOnStart: false, tutorialDone: true })
  })
  await g.page.reload(); await g.page.locator('.menu').waitFor()
  // An unfinished match.
  await g.page.locator('.menu-item', { hasText: 'Play' }).first().click()
  await g.page.getByRole('tab', { name: /^Classic/ }).click(); await g.page.getByRole('radio', { name: /Rookie/ }).click()
  await g.page.getByTestId('start-match').click(); await g.page.getByTestId('versus').waitFor(); await g.page.keyboard.press('Space'); await g.page.getByTestId('board').waitFor()
  const b = await g.page.getByTestId('board').boundingBox()
  for (const sq of ['e2', 'e4']) await g.page.mouse.click(b.x + ((sq.charCodeAt(0) - 96.5) * b.width) / 8, b.y + ((8.5 - Number(sq[1])) * b.height) / 8)
  for (let i = 0; i < 100 && (await g.page.getByTestId('moves').getByRole('button').count()) < 2; i++) await wait(200)

  // During a match: nothing interrupts it.
  await unlisten(); mode = 'good'; await listen()
  await checkUpdate(g.page)
  check('no banner during a match', (await g.page.getByTestId('update-banner').count()) === 0)
  await api(g.page, () => window.stockchess.updates.download())
  for (let i = 0; i < 600 && (await state(g.page)).status === 'downloading'; i++) await wait(500)
  check('download completes during a match', (await state(g.page)).status === 'downloaded')
  const refused = await api(g.page, () => window.stockchess.updates.install().then(() => 'installed', (e) => String(e)))
  check('install is refused during a match', /Finish or leave your match/.test(refused), refused)
  await g.page.getByRole('button', { name: 'Leave', exact: true }).click(); await g.page.getByTestId('confirm-other').click() // save and leave
  await g.page.locator('.menu').waitFor()
  check('banner appears back on the menu', await g.page.getByTestId('update-banner').isVisible())
  await shot(g.page, 'banner')
  await g.quit()
  // Forget the download, so the next session really downloads each time.
  rmSync(cache, { recursive: true, force: true })

  // A fresh start, to go through each failure from the beginning.
  g = await launch(path.join(install, EXE), data, 9352)
  await openUpdates(g.page)
  await unlisten()
  check('offline is reported as offline', (await checkUpdate(g.page)).status === 'offline')
  await listen()
  mode = 'draft'
  const draft = await checkUpdate(g.page)
  check('a release that is not published yet is not an error', draft.status === 'unavailable' && /being prepared/.test(draft.reason), JSON.stringify(draft))
  check('Settings explains it', /being prepared/.test(await g.page.getByTestId('update-state').textContent()))
  for (const [m, re] of [['unsigned', /not signed/], ['forged', /not valid/], ['replay', /not valid/], ['notes', /does not match its signature/], ['evil', /does not match its signature/]]) {
    mode = m
    const s = await checkUpdate(g.page)
    check(`${m} release is refused before downloading`, s.status === 'available' && !s.canInstall && re.test(s.refusal ?? ''), s.refusal)
    check(`${m}: no download button`, (await g.page.getByTestId('update-download').count()) === 0)
  }
  await shot(g.page, 'refused')
  mode = 'cut'
  await g.page.getByTestId('update-check').click(); await g.page.getByTestId('update-download').click()
  await g.page.getByTestId('update-error').waitFor({ timeout: 120_000 })
  check('interrupted download is reported', /interrupted|failed/i.test(await g.page.getByTestId('update-error').textContent()))
  await shot(g.page, 'interrupted')
  mode = 'swap'
  await g.page.getByTestId('update-check').click(); await g.page.getByTestId('update-download').click()
  await g.page.getByTestId('update-error').waitFor({ timeout: 120_000 })
  check('an installer swapped on the server is refused', /failed|match/i.test(await g.page.getByTestId('update-error').textContent()))
  check('the swapped installer was not kept', !(existsSync(cache) && readdirSync(cache, { recursive: true }).some((f) => String(f).endsWith(setupB))))
  // The installer changes on disk after it was verified and before it runs.
  mode = 'good'
  await g.page.getByTestId('update-check').click(); await g.page.getByTestId('update-download').click()
  await g.page.getByTestId('update-install').waitFor({ timeout: 300_000 })
  const pending = readdirSync(cache, { recursive: true }).map(String).find((f) => f.endsWith(setupB))
  appendFileSync(path.join(cache, pending), 'x')
  await g.page.getByTestId('update-install').click()
  await g.page.getByTestId('update-error').waitFor({ timeout: 60_000 })
  check('an installer changed after verification is not run', /does not match its signed checksum/.test(await g.page.getByTestId('update-error').textContent()) && g.proc.exitCode === null)
  check('the changed installer was deleted', !existsSync(path.join(cache, pending)))
  // The real update, through the buttons.
  mode = 'good'
  await g.page.getByTestId('update-check').click()
  await g.page.getByTestId('update-download').waitFor()
  check('version and notes are shown', /0\.2\.1/.test(await g.page.getByTestId('update-state').textContent()) && /everything is faster/.test(await g.page.getByTestId('update-notes').textContent()))
  await g.page.getByTestId('update-download').click()
  await g.page.getByTestId('update-progress').waitFor({ timeout: 30_000 }).catch(() => {})
  await shot(g.page, 'downloading')
  await g.page.getByTestId('update-install').waitFor({ timeout: 300_000 })
  await shot(g.page, 'downloaded')
  await g.page.getByTestId('update-install').click()
  for (let i = 0; i < 100 && g.proc.exitCode === null; i++) await wait(200)
  check('0.2.0 closed to install', g.proc.exitCode !== null)
  const version = () => execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item '${path.join(install, EXE)}').VersionInfo.ProductVersion`]).toString().trim()
  for (let i = 0; i < 180 && !/^0\.2\.1/.test(version()); i++) await wait(1000)
  check('0.2.1 is installed in the same folder', /^0\.2\.1/.test(version()), version())
  await wait(5000)
  // The installer starts the game again. Close that copy, then open it to inspect.
  const relaunched = () => execFileSync('powershell', ['-NoProfile', '-Command', `@(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '${install}\\*' }).Count`]).toString().trim()
  check('the game started again after installing', Number(relaunched()) > 0)
  execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '${install}\\*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`])
  await wait(2000)
  g = await launch(path.join(install, EXE), data, 9353)
  check('0.2.1 runs', /v0\.2\.1/.test(await g.page.getByTestId('version').textContent()))
  const lib = await api(g.page, () => window.stockchess.library.load())
  check('bots kept', lib.bots.some((x) => x.id === 'bot_update' && x.classic))
  check('coaches kept', lib.coaches.some((x) => x.id === 'coach_update'))
  check('settings kept', lib.settings.playerName === 'Updater' && lib.settings.favouriteBots.includes('classic-rookie'))
  check('unfinished match kept', lib.unfinished?.moves.length === 2)
  mode = 'downgrade'
  const down = await checkUpdate(g.page)
  check('a validly signed older version is not offered', down.status === 'current', JSON.stringify(down))
  mode = 'good'
  await g.quit()
  run(path.join(install, `Uninstall ${EXE}`), ['/S'])
  await uninstalled()
  check('test install removed', !existsSync(path.join(install, EXE)))

  // ---------- portable version ----------
  const pdata = path.join(work, 'portable-data')
  g = await launch(path.join(A, 'StockChess-Portable-v0.2.0-x64.exe'), pdata, 9354)
  await openUpdates(g.page)
  const ps = await checkUpdate(g.page)
  check('portable finds the update', ps.status === 'available' && ps.portable && ps.canInstall)
  await g.page.getByTestId('update-download').click()
  await g.page.getByTestId('portable-ready').waitFor({ timeout: 300_000 })
  await shot(g.page, 'portable')
  const file = path.join(pdata, 'updates', portableB)
  check('portable download verified and saved', existsSync(file) && sha256(file) === sha256(path.join(B, portableB)))
  check('portable has no install button', (await g.page.getByTestId('update-install').count()) === 0)
  await g.quit()
  g = await launch(file, pdata, 9355)
  check('the downloaded portable version runs as 0.2.1', /v0\.2\.1/.test(await g.page.getByTestId('version').textContent()))
  await g.quit()
} catch (e) {
  check('test ran to the end', false, String(e))
} finally {
  await unlisten().catch(() => {})
  if (existsSync(path.join(install, `Uninstall ${EXE}`))) try { run(path.join(install, `Uninstall ${EXE}`), ['/S']) } catch { /* reported above */ }
  await uninstalled()
  rmSync(cache, { recursive: true, force: true })
  const after = uninstallKeys()
  check('other StockChess installations untouched', JSON.stringify(after) === JSON.stringify(before), after.join('; '))
  const failed = results.filter(([ok]) => !ok)
  console.log(failed.length ? `${failed.length} FAILED` : `all ${results.length} passed`)
  process.exit(failed.length ? 1 : 0)
}
