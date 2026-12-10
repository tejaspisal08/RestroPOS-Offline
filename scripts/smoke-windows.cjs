// Smoke test for the Windows app: runs the real electron/main.cjs on the installed Electron,
// opens the built app (dist/) and drives it through the same IPC the app uses.
//   npm run smoke:windows
// Run it after upgrading Electron, or after changing electron/main.cjs or preload.cjs.
// It uses a temporary data folder, so the dev shop (RestroPOS-dev) is never touched.
// Not part of the app: electron-builder only packages dist/ and electron/.
//
// It doesn't cover the packaged app (asar, fuses): CI starts that after building the
// installer (.github/workflows/build.yml). Nor a real print: check that on a printer.
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'restropos-smoke-'))
require(path.join(__dirname, '..', 'electron', 'main.cjs'))
app.setPath('userData', data) // after main.cjs sets it, before the app opens any data

const results = []
const check = (name, pass, detail = '') => results.push(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
const consoleErrors = []

app.whenReady().then(async () => {
  const deadline = setTimeout(() => {
    console.error('Timed out: the app window never finished loading')
    app.exit(2)
  }, 60_000)
  while (!BrowserWindow.getAllWindows().length) await new Promise((r) => setTimeout(r, 100))
  const win = BrowserWindow.getAllWindows()[0]
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error') consoleErrors.push(e.message)
  })
  if (win.webContents.isLoading()) await new Promise((r) => win.webContents.once('did-finish-load', r))
  await new Promise((r) => setTimeout(r, 2500)) // let React render and open IndexedDB
  const run = (js) => win.webContents.executeJavaScript(js, true)

  // The page itself
  check('page loads from app://shop', win.webContents.getURL().startsWith('app://shop/'), win.webContents.getURL())
  const text = await run('document.body.innerText')
  check('React rendered', text.trim().length > 0, JSON.stringify(text.trim().split('\n')[0]))
  check('bridge exposed (preload.cjs)', await run("window.restroDesktop?.platform === 'windows'"))
  const csp = await run("fetch(location.origin + '/index.html').then(r => r.headers.get('content-security-policy') || '')")
  check('CSP header on app:// responses', csp.includes("script-src 'self'"))
  check('IndexedDB works', await run("new Promise(r => { const q = indexedDB.open('smoke'); q.onsuccess = () => r(true); q.onerror = () => r(false) })"))
  // Without this, Chromium may clear the shop's database when the disk runs low
  check('storage is persistent', await run('navigator.storage.persist().then(() => navigator.storage.persisted())'))
  check('crypto.subtle works (backup checksum)', await run("crypto.subtle.digest('SHA-256', new Uint8Array([1])).then(() => true)"))

  // Every IPC handler, with the limits it must keep
  const printers = await run('window.restroDesktop.listPrinters().then(p => p.length, e => "ERR " + e.message)')
  check('printers:list', typeof printers === 'number', `${printers} printers`)
  const print = await run(`window.restroDesktop.printHtml({ deviceName: 'no-such-printer-smoke', html: '<!doctype html><p>x</p>', widthMm: 58, heightMm: 60 }).then(() => 'printed', e => e.message)`)
  check('print:html loads the page in the print session and reaches the printer', /Invalid deviceName/i.test(print), print)
  const port = await run(`window.restroDesktop.printNetwork({ host: '127.0.0.1', port: 22, data: '' }).then(() => 'sent', e => e.message)`)
  check('print:network refuses non-printer ports', /9100 and 9109/.test(port), port)
  const today = new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10)
  const saved = await run(`window.restroDesktop.saveBackup({ name: 'restropos-backup-smoke-test-${today}.json', json: '{}' }).then(p => p, e => 'ERR ' + e.message)`)
  check('backup:save writes to the dev backup folder', !saved.startsWith('ERR') && saved.includes('(dev)'), saved)
  if (!saved.startsWith('ERR')) fs.rmSync(saved, { force: true })
  const future = await run(`window.restroDesktop.saveBackup({ name: 'restropos-backup-smoke-test-2099-01-01.json', json: '{}' }).then(() => 'saved', e => e.message)`)
  check('backup:save refuses future-dated names', /Bad backup/.test(future), future)
  check('no console errors', consoleErrors.length === 0, consoleErrors.join(' | ').slice(0, 300))

  const failed = results.some((r) => r.startsWith('FAIL'))
  const shot = path.join(data, 'window.png')
  fs.writeFileSync(shot, (await win.webContents.capturePage()).toPNG())
  clearTimeout(deadline)
  console.log(`\nElectron ${process.versions.electron}, Chromium ${process.versions.chrome}`)
  console.log(results.join('\n'))
  console.log(`\nScreenshot: ${shot}`)
  app.exit(failed ? 1 : 0)
})
