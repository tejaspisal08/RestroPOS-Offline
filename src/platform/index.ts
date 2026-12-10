// One API for the three places the app runs: the browser, the Android app and the
// Windows app. Pages call these; never the platform plugins directly.
import { bytesToBase64, escposReceipt } from '../core/escpos'
import { istDay } from '../core/format'
import { receiptText } from '../core/receipt'
import type { Bill, Shop } from '../core/types'
import { backupFileName, exportBackup } from '../db/backup'
import { db, getMeta, setMeta } from '../db/db'
import i18n from '../i18n'
import { PRINT_PAGE_CSP, downloadFile, escapeHtml, printReceipt, safePaperWidth } from '../print/output'
import { beforeRestoreTag } from './backupFiles'
import { RestroDevice, isAndroid, listBackupFiles, readBackupFile, saveBackupFile, shareBackupFile, shareText } from './native'
import type { PrinterConfig, PrinterSettings } from './types'

export type Platform = 'android' | 'windows' | 'web'

export function platform(): Platform {
  if (typeof window !== 'undefined' && window.restroDesktop) return 'windows'
  if (isAndroid()) return 'android'
  return 'web'
}

const desktop = () => window.restroDesktop!

// ── Printer settings (per device) ──

const PRINTER_KEY = 'restropos-printer'

export function defaultPrinterSettings(): PrinterSettings {
  return { printer: { kind: 'dialog' }, cut: true, autoPrint: false }
}

export function loadPrinterSettings(): PrinterSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(PRINTER_KEY) ?? 'null') as PrinterSettings | null
    if (saved?.printer?.kind) return { ...defaultPrinterSettings(), ...saved }
  } catch {
    // fall through
  }
  return defaultPrinterSettings()
}

/** Raw printing ports only (9100 and the next few, for multi-port print servers). The
 *  Android plugin and the Windows app refuse any other port. */
export const PRINTER_PORTS = [9100, 9101, 9102, 9103, 9104, 9105, 9106, 9107, 9108, 9109] as const
export const isPrinterPort = (port: unknown): boolean => PRINTER_PORTS.includes(port as (typeof PRINTER_PORTS)[number])

export function savePrinterSettings(s: PrinterSettings): void {
  localStorage.setItem(PRINTER_KEY, JSON.stringify(s))
}

/** Printer kinds this device can use */
export function availablePrinterKinds(): PrinterConfig['kind'][] {
  const p = platform()
  if (p === 'android') return ['bluetooth', 'network']
  if (p === 'windows') return ['windows', 'network', 'dialog']
  return ['dialog']
}

// ── Printing ──

export function receiptHtml(text: string, paperWidth: unknown): string {
  const width = safePaperWidth(paperWidth)
  return `<!doctype html><html><head><meta charset="utf-8">${PRINT_PAGE_CSP}<style>
    @page { size: ${width}mm auto; margin: 0; }
    body { margin: 0; padding: 1mm 2mm; }
    pre { font: ${width === 80 ? 12 : 11}px/1.3 "Courier New", monospace; white-space: pre-wrap; margin: 0; }
  </style></head><body><pre>${escapeHtml(text)}</pre></body></html>`
}

/** Prints text (a bill, a test page) on this device's chosen printer. */
export async function printText(text: string, shop: Shop, settings = loadPrinterSettings()): Promise<void> {
  const printer = settings.printer
  const bytes = () => bytesToBase64(escposReceipt(text, { cut: settings.cut }))
  switch (printer.kind) {
    case 'bluetooth':
      return RestroDevice.printBluetooth({ address: printer.address, data: bytes() })
    case 'network':
      // A port saved by an older version: say so in the owner's language, before the apps refuse it
      if (!isPrinterPort(printer.port)) throw new Error(i18n.t('printer.badPort', { port: printer.port }))
      if (platform() === 'android') return RestroDevice.printNetwork({ host: printer.host, port: printer.port, data: bytes() })
      if (platform() === 'windows') return desktop().printNetwork({ host: printer.host, port: printer.port, data: bytes() })
      throw new Error(i18n.t('printer.networkAppsOnly'))
    case 'windows': {
      const lines = text.split('\n').length
      return desktop().printHtml({ deviceName: printer.deviceName, html: receiptHtml(text, shop.paperWidth), widthMm: safePaperWidth(shop.paperWidth), heightMm: Math.max(60, Math.ceil(lines * 4.6) + 12) })
    }
    case 'dialog':
      if (platform() === 'android') return shareText(text) // Android's WebView can't open a print dialog
      return printReceipt(text, shop.paperWidth)
  }
}

export function printBill(bill: Bill, shop: Shop): Promise<void> {
  return printText(receiptText(bill, shop), shop)
}

// ── Links (WhatsApp, SMS) ──

export async function openLink(url: string): Promise<void> {
  const p = platform()
  if (p === 'android') return RestroDevice.openExternal({ url })
  if (p === 'windows') return desktop().openExternal(url)
  window.open(url, '_blank', 'noopener')
}

// ── Backups ──

/** Saves a backup the owner takes off the device: download (browser/Windows) or share (Android). */
export async function saveBackupForOwner(): Promise<void> {
  const b = await exportBackup({ markAsOffDevice: true })
  const json = JSON.stringify(b)
  if (platform() === 'android') return shareBackupFile(backupFileName(b), json)
  downloadFile(backupFileName(b), json)
}

/**
 * Apps only: once a day, keep a backup copy on the device itself, newest 30 (Windows:
 * Documents/RestroPOS Backups; Android: the app's private storage, listed in Settings).
 * Protects against a bad restore; it doesn't replace an off-device backup (on Android,
 * clearing the app's data removes these too), so the reminder stays.
 */
export async function autoBackupIfDue(now = new Date()): Promise<string | null> {
  const p = platform()
  if (p === 'web') return null
  const today = istDay(now)
  if ((await getMeta('lastAutoBackupDay')) === today) return null
  if ((await db.bills.count()) === 0) return null
  const where = await saveOnDevice()
  await setMeta('lastAutoBackupDay', today)
  await setMeta('lastAutoBackupPath', where)
  backupsChanged()
  return where
}

/** Apps only: writes a copy of the current shop into the on-device backup folder. */
async function saveOnDevice(kind: 'daily' | 'before-restore' = 'daily'): Promise<string> {
  const b = await exportBackup({ markAsOffDevice: false })
  const json = JSON.stringify(b)
  // IST time from the export itself, so the name's time and day always agree
  const hhmmss = new Date(Date.parse(b.exportedAt) + 330 * 60 * 1000).toISOString().slice(11, 19).replace(/:/g, '')
  const name = backupFileName(b, kind === 'before-restore' ? beforeRestoreTag(hhmmss) : undefined)
  return platform() === 'android' ? saveBackupFile(name, json) : desktop().saveBackup({ name, json })
}

// Versions up to 0.2.0 kept Android copies in public Documents. Per device, like printer
// settings: 'none' once that folder is gone, so the check stops running.
const OLD_BACKUPS = 'restropos-old-backups'
const OLD_BACKUPS_DISMISSED = 'restropos-old-backups-dismissed'

/** Android, at startup: moves old public copies into the app's private folder (see DevicePlugin.moveOldBackups) */
export async function moveOldBackups(): Promise<void> {
  if (platform() !== 'android' || localStorage.getItem(OLD_BACKUPS) === 'none') return
  try {
    const { left } = await RestroDevice.moveOldBackups()
    localStorage.setItem(OLD_BACKUPS, left)
  } finally {
    // Settings shows where the last daily copy is: never the old public folder
    const path = await getMeta('lastAutoBackupPath')
    if (path?.startsWith('Documents/')) {
      const [newest] = await listBackupFiles()
      if (newest) await setMeta('lastAutoBackupPath', `RestroPOS Backups/${newest}`)
      else await db.meta.delete('lastAutoBackupPath')
    }
    backupsChanged()
  }
}

// Settings lists the copies on the device and the old-folder notice; both change when a
// copy is written or moved, which happens outside Settings (App.tsx at startup, hourly).
const BACKUPS_CHANGED = 'restropos:backups-changed'
function backupsChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(BACKUPS_CHANGED))
}
/** Calls `listener` whenever on-device copies change; returns the unsubscribe */
export function onBackupsChanged(listener: () => void): () => void {
  window.addEventListener(BACKUPS_CHANGED, listener)
  return () => window.removeEventListener(BACKUPS_CHANGED, listener)
}

/** Whether Settings should ask the owner to delete Documents/RestroPOS Backups by hand */
export function oldBackupsNotice(): boolean {
  if (platform() !== 'android' || localStorage.getItem(OLD_BACKUPS_DISMISSED) === '1') return false
  const left = localStorage.getItem(OLD_BACKUPS)
  return left === 'some' || left === 'unknown'
}

export function dismissOldBackupsNotice(): void {
  localStorage.setItem(OLD_BACKUPS_DISMISSED, '1')
}

/**
 * Android only: the copies kept on this phone (daily and before-restore), newest first.
 * They're in the app's private folder, which a file picker can't open, so Settings lists
 * them here. Windows keeps them in Documents, where the owner picks them like any file.
 */
export async function deviceBackups(): Promise<string[]> {
  return platform() === 'android' ? listBackupFiles() : []
}

/** The text of one copy from deviceBackups(), to check with readBackup like any file */
export async function readDeviceBackup(name: string): Promise<string> {
  if (platform() !== 'android') throw new Error('Not available here')
  return readBackupFile(name)
}

/**
 * Before a restore replaces everything: keep a copy of what is on the device now, so a
 * wrong or bad backup can be undone. Returns where it went (null in the browser, which
 * has no folder of its own; there the owner is asked to save a backup first).
 */
export async function saveCopyBeforeRestore(): Promise<string | null> {
  if (platform() === 'web') return null
  const where = await saveOnDevice('before-restore')
  backupsChanged()
  return where
}
