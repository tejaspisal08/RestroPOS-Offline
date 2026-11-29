// Windows app: shows the built web app (dist/) in a window, served from app://shop so
// it is a normal secure origin (IndexedDB data persists, crypto works) with no server
// and no network. Adds what a browser can't do: silent printing to Windows printers,
// raw printing to network thermal printers, and backups into Documents.
const { app, BrowserWindow, Menu, ipcMain, net, protocol, shell } = require('electron')
const path = require('node:path')
const fs = require('node:fs/promises')
const tcp = require('node:net')
const { pathToFileURL } = require('node:url')

const DIST = path.join(__dirname, '..', 'dist')
const ORIGIN = 'app://shop'
const BACKUP_KEEP = 30

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])

// Where the shop's data lives. Fixed names, so it never depends on package.json, and
// development runs (npm run app:windows) never touch a real shop's data.
// Must stay the same across versions: changing it would make shops "lose" their data.
app.setPath('userData', path.join(app.getPath('appData'), app.isPackaged ? 'RestroPOS' : 'RestroPOS-dev'))

if (!app.requestSingleInstanceLock()) app.quit() // one till window per PC: two would fight over bill numbers

let win = null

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
    if (!url.startsWith(ORIGIN)) {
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

app.whenReady().then(() => {
  protocol.handle('app', (request) => {
    const { pathname } = new URL(request.url)
    const file = path.normalize(path.join(DIST, decodeURIComponent(pathname)))
    if (!file.startsWith(DIST + path.sep)) return new Response('Not found', { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })
  Menu.setApplicationMenu(null)
  createWindow()
})

app.on('window-all-closed', () => app.quit())

// ── helpers ──

function openExternal(url) {
  if (typeof url !== 'string' || !/^(https:|sms:|tel:|mailto:)/.test(url)) return
  void shell.openExternal(url)
}

function backupDir() {
  return path.join(app.getPath('documents'), 'RestroPOS Backups')
}

function fromRenderer(event) {
  return event.senderFrame && event.senderFrame.url.startsWith(ORIGIN)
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
handle('print:html', async ({ deviceName, html, widthMm, heightMm }) => {
  if (typeof deviceName !== 'string' || typeof html !== 'string') throw new Error('Bad print request')
  const page = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } })
  try {
    await page.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    await new Promise((resolve, reject) => {
      page.webContents.print(
        {
          silent: true,
          deviceName,
          printBackground: false,
          margins: { marginType: 'none' },
          pageSize: { width: Math.round(Number(widthMm) * 1000), height: Math.round(Number(heightMm) * 1000) },
        },
        (ok, reason) => (ok ? resolve() : reject(new Error(`Printing failed: ${reason}`))),
      )
    })
  } finally {
    page.destroy()
  }
})

// Raw ESC/POS to a thermal printer on the shop's network (port 9100)
handle('print:network', ({ host, port, data }) => {
  if (typeof host !== 'string' || typeof data !== 'string') throw new Error('Bad print request')
  const bytes = Buffer.from(data, 'base64')
  return new Promise((resolve, reject) => {
    const socket = tcp.connect({ host, port: Number(port) || 9100 })
    socket.setTimeout(5000)
    socket.on('connect', () => socket.end(bytes, resolve))
    socket.on('timeout', () => {
      socket.destroy()
      reject(new Error(`Could not reach the printer at ${host}. Is it on the same Wi-Fi?`))
    })
    socket.on('error', (err) => reject(new Error(`Could not reach the printer at ${host}: ${err.message}`)))
  })
})

handle('backup:save', async ({ name, json }) => {
  if (typeof name !== 'string' || !/^restropos-backup-[a-z0-9-]+\.json$/.test(name) || typeof json !== 'string') throw new Error('Bad backup')
  const dir = backupDir()
  await fs.mkdir(dir, { recursive: true })
  const file = path.join(dir, name)
  await fs.writeFile(file, json, 'utf8')
  const old = (await fs.readdir(dir)).filter((n) => n.startsWith('restropos-backup-')).sort().reverse().slice(BACKUP_KEEP)
  await Promise.all(old.map((n) => fs.rm(path.join(dir, n), { force: true })))
  return file
})

handle('backup:openFolder', async () => {
  await fs.mkdir(backupDir(), { recursive: true })
  await shell.openPath(backupDir())
})

handle('open:external', (url) => openExternal(url))
