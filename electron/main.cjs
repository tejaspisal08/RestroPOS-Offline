// Windows app: shows the built web app (dist/) in a window, served from app://shop so
// it is a normal secure origin (IndexedDB data persists, crypto works) with no server
// and no network. Adds what a browser can't do: silent printing to Windows printers,
// raw printing to network thermal printers, and backups into Documents.
const { app, BrowserWindow, Menu, ipcMain, net, protocol, session, shell } = require('electron')
const path = require('node:path')
const fs = require('node:fs/promises')
const tcp = require('node:net')
const { pathToFileURL } = require('node:url')

const DIST = path.join(__dirname, '..', 'dist')
const SCHEME = 'app'
const HOST = 'shop'
const ORIGIN = `${SCHEME}://${HOST}`
const BACKUP_KEEP = 30

// The app loads nothing from outside: no remote scripts, styles, fonts or requests.
// Inline styles stay allowed (react-hot-toast, the print page). Applied to every app:// response.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ')

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }])

// Where the shop's data lives. Fixed names, so it never depends on package.json, and
// development runs (npm run app:windows) never touch a real shop's data.
// Must stay the same across versions: changing it would make shops "lose" their data.
app.setPath('userData', path.join(app.getPath('appData'), app.isPackaged ? 'RestroPOS' : 'RestroPOS-dev'))

if (!app.requestSingleInstanceLock()) app.quit() // one till window per PC: two would fight over bill numbers

let win = null

/** Exactly the packaged app (app://shop/...): not a look-alike such as app://shop.x */
function isAppUrl(url) {
  try {
    const u = new URL(url)
    return u.protocol === `${SCHEME}:` && u.host === HOST
  } catch {
    return false
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 360,
    minHeight: 500,
    title: 'RestroPOS',
    backgroundColor: '#FFF8F2',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, spellcheck: false },
  })
  win.loadURL(`${ORIGIN}/index.html`)

  // The app never navigates away; links (WhatsApp, SMS) go to the system
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) {
      event.preventDefault()
      openExternal(url)
    }
  })
}

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore()
    win.focus()
  }
})

let printSession = null

app.whenReady().then(() => {
  protocol.handle(SCHEME, async (request) => {
    const url = new URL(request.url)
    if (url.host !== HOST) return new Response('Not found', { status: 404 })
    const file = path.normalize(path.join(DIST, decodeURIComponent(url.pathname)))
    if (!file.startsWith(DIST + path.sep)) return new Response('Not found', { status: 404 })
    const res = await net.fetch(pathToFileURL(file).toString())
    const headers = new Headers(res.headers)
    headers.set('Content-Security-Policy', CSP)
    headers.set('X-Content-Type-Options', 'nosniff')
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
  })

  // The app gets one browser permission: persistent storage, so Chromium never clears the
  // shop's database when the disk runs low (main.tsx asks for it). Nothing else (camera,
  // location, notifications…), and nothing for any other origin.
  const allowed = (permission, url) => permission === 'persistent-storage' && isAppUrl(url)
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) =>
    callback(allowed(permission, (details && details.requestingUrl) || wc.getURL())),
  )
  session.defaultSession.setPermissionCheckHandler((_wc, permission, requestingOrigin) => allowed(permission, requestingOrigin))

  // Silent printing happens in its own session that can load nothing but the page itself
  printSession = session.fromPartition('restropos-print')
  printSession.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !details.url.startsWith('data:') }))
  printSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))

  Menu.setApplicationMenu(null)
  createWindow()
})

app.on('window-all-closed', () => app.quit())

// ── helpers ──

function openExternal(url) {
  if (typeof url !== 'string' || !/^(https:|sms:|tel:|mailto:)/i.test(url)) return
  void shell.openExternal(url)
}

function backupDir() {
  // Development runs keep their own folder, so they never prune a real shop's copies
  return path.join(app.getPath('documents'), app.isPackaged ? 'RestroPOS Backups' : 'RestroPOS Backups (dev)')
}

/** The calendar day in India, YYYY-MM-DD (backup names use it) */
function istDay(ms) {
  return new Date(ms + 330 * 60 * 1000).toISOString().slice(0, 10)
}

// Same naming and pruning rule as src/platform/backupFiles.ts; keep the two in step.
const BACKUP_FILE = /^restropos-backup-[a-z0-9-]+-(\d{4}-\d{2}-\d{2})\.json$/

function backupsToDelete(names, keep, justWritten) {
  return names
    .map((name) => ({ name, day: (BACKUP_FILE.exec(name) || [])[1] }))
    .filter((f) => f.day && f.name !== justWritten)
    .sort((a, b) => (a.day === b.day ? b.name.localeCompare(a.name) : b.day.localeCompare(a.day)))
    .slice(Math.max(0, keep - 1))
    .map((f) => f.name)
}

function fromRenderer(event) {
  return !!event.senderFrame && isAppUrl(event.senderFrame.url)
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (event, args) => {
    if (!fromRenderer(event)) throw new Error('Not allowed')
    return fn(args)
  })
}

// ── IPC (see preload.cjs and src/platform/types.ts) ──

handle('printers:list', async () => {
  const printers = await win.webContents.getPrintersAsync()
  return printers.map((p) => ({ name: p.name, displayName: p.displayName || p.name, isDefault: !!p.isDefault }))
})

// Prints through the Windows driver without a dialog. Works for any printer Windows
// knows: USB thermal printers with their driver, office printers, Wi-Fi printers.
handle('print:html', async ({ deviceName, html, widthMm, heightMm } = {}) => {
  if (typeof deviceName !== 'string' || typeof html !== 'string' || html.length > 1_000_000) throw new Error('Bad print request')
  const width = Number(widthMm) === 80 ? 80 : 58
  const height = Math.min(3000, Math.max(40, Math.round(Number(heightMm)) || 60))
  const page = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false, session: printSession } })
  page.webContents.on('will-navigate', (event) => event.preventDefault())
  page.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  try {
    await page.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    await new Promise((resolve, reject) => {
      page.webContents.print(
        {
          silent: true,
          deviceName,
          printBackground: false,
          margins: { marginType: 'none' },
          pageSize: { width: width * 1000, height: height * 1000 },
        },
        (ok, reason) => (ok ? resolve() : reject(new Error(`Printing failed: ${reason}`))),
      )
    })
  } finally {
    page.destroy()
  }
})

// Raw ESC/POS to a thermal printer on the shop's network. Raw printing ports only
// (9100 and the next few for multi-port print servers), same rule as the Android app.
handle('print:network', ({ host, port, data } = {}) => {
  const p = Number(port) || 9100
  if (typeof host !== 'string' || !host || host.length > 253 || typeof data !== 'string') throw new Error('Bad print request')
  if (!Number.isInteger(p) || p < 9100 || p > 9109) throw new Error('Printer port must be between 9100 and 9109')
  const bytes = Buffer.from(data, 'base64')
  return new Promise((resolve, reject) => {
    const socket = tcp.connect({ host, port: p })
    socket.setTimeout(5000)
    socket.on('connect', () => socket.end(bytes, resolve))
    socket.on('timeout', () => {
      socket.destroy()
      reject(new Error(`Could not reach the printer at ${host}. Is it on the same Wi-Fi?`))
    })
    socket.on('error', (err) => reject(new Error(`Could not reach the printer at ${host}: ${err.message}`)))
  })
})

handle('backup:save', async ({ name, json } = {}) => {
  const day = typeof name === 'string' ? (BACKUP_FILE.exec(name) || [])[1] : undefined
  if (!day || typeof json !== 'string') throw new Error('Bad backup')
  // Only today's copy (give or take a day for clocks and time zones). A name dated in the
  // future would sort as "newest" and push the real copies out of the folder.
  const now = Date.now()
  if (![now - 864e5, now, now + 864e5].map(istDay).includes(day)) throw new Error('Bad backup')
  const dir = backupDir()
  await fs.mkdir(dir, { recursive: true })
  const file = path.join(dir, name)
  await fs.writeFile(file, json, 'utf8')
  const old = backupsToDelete(await fs.readdir(dir), BACKUP_KEEP, name)
  await Promise.all(old.map((n) => fs.rm(path.join(dir, n), { force: true })))
  return file
})

handle('backup:openFolder', async () => {
  await fs.mkdir(backupDir(), { recursive: true })
  await shell.openPath(backupDir())
})

handle('open:external', (url) => openExternal(url))
