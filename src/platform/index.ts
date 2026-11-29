// One API for the three places the app runs: the browser, the Android app and the
// Windows app. Pages call these; never the platform plugins directly.
import { bytesToBase64, escposReceipt } from '../core/escpos'
import { receiptText } from '../core/receipt'
import type { Bill, Shop } from '../core/types'
import { backupFileName, exportBackup } from '../db/backup'
import { db, getMeta, setMeta } from '../db/db'
import { downloadFile, printReceipt } from '../print/output'
import { RestroDevice, isAndroid, saveBackupFile, shareBackupFile, shareText } from './native'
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

function receiptHtml(text: string, widthMm: number): string {
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: ${widthMm}mm auto; margin: 0; }
    body { margin: 0; padding: 1mm 2mm; }
    pre { font: ${widthMm >= 80 ? 12 : 11}px/1.3 "Courier New", monospace; white-space: pre-wrap; margin: 0; }
  </style></head><body><pre>${escaped}</pre></body></html>`
}

/** Prints text (a bill, a test page) on this device's chosen printer. */
export async function printText(text: string, shop: Shop, settings = loadPrinterSettings()): Promise<void> {
  const printer = settings.printer
  const bytes = () => bytesToBase64(escposReceipt(text, { cut: settings.cut }))
  switch (printer.kind) {
    case 'bluetooth':
      return RestroDevice.printBluetooth({ address: printer.address, data: bytes() })
    case 'network':
      if (platform() === 'android') return RestroDevice.printNetwork({ host: printer.host, port: printer.port, data: bytes() })
      if (platform() === 'windows') return desktop().printNetwork({ host: printer.host, port: printer.port, data: bytes() })
      throw new Error('Network printers work in the Android and Windows apps')
    case 'windows': {
      const lines = text.split('\n').length
      return desktop().printHtml({ deviceName: printer.deviceName, html: receiptHtml(text, shop.paperWidth), widthMm: shop.paperWidth, heightMm: Math.max(60, Math.ceil(lines * 4.6) + 12) })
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
 * Apps only: once a day, keep a backup copy on the device itself (Documents/RestroPOS
 * Backups, newest 30). Protects against a cleared app or a bad restore; it doesn't
 * replace an off-device backup, so the reminder stays.
 */
export async function autoBackupIfDue(now = new Date()): Promise<string | null> {
  const p = platform()
  if (p === 'web') return null
  const today = now.toISOString().slice(0, 10)
  if ((await getMeta('lastAutoBackupDay')) === today) return null
  if ((await db.bills.count()) === 0) return null
  const b = await exportBackup({ markAsOffDevice: false })
  const json = JSON.stringify(b)
  const where = p === 'android' ? await saveBackupFile(backupFileName(b), json) : await desktop().saveBackup({ name: backupFileName(b), json })
  await setMeta('lastAutoBackupDay', today)
  await setMeta('lastAutoBackupPath', where)
  return where
}
