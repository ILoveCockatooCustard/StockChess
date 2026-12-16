// Renders the app icon from the same artwork as the in-game logo. Run: npm run icon
const { app, BrowserWindow } = require('electron')
const { readFileSync, writeFileSync } = require('node:fs')
const path = require('node:path')

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const svg = readFileSync(path.join(__dirname, '../build/icon.svg'), 'utf8').replace('<svg', '<svg width="512" height="512"')
  const win = new BrowserWindow({ width: 512, height: 512, useContentSize: true, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } })
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<style>*{margin:0}body{overflow:hidden}</style>${svg}`))
  await new Promise((r) => setTimeout(r, 500))
  const image = await win.webContents.capturePage()
  writeFileSync(path.join(__dirname, '../build/icon.png'), image.resize({ width: 512, height: 512 }).toPNG())
  app.quit()
})
