// Printer settings belong to the device (a shop's phone and PC can use different
// printers), so they live in localStorage, not in the shop database or backups.

export type PrinterConfig =
  | { kind: 'dialog' } // the system print dialog (browser / Windows)
  | { kind: 'windows'; deviceName: string } // a printer installed in Windows (USB, Wi-Fi), printed silently
  | { kind: 'bluetooth'; address: string; name: string } // Android, paired Bluetooth thermal printer
  | { kind: 'network'; host: string; port: number } // thermal printer on the shop's Wi-Fi/LAN (raw TCP)

export interface PrinterSettings {
  printer: PrinterConfig
  cut: boolean
  /** Print the bill automatically after payment */
  autoPrint: boolean
}

/** Exposed by electron/preload.cjs as window.restroDesktop */
export interface DesktopApi {
  platform: 'windows'
  listPrinters(): Promise<{ name: string; displayName: string; isDefault: boolean }[]>
  printHtml(args: { deviceName: string; html: string; widthMm: number; heightMm: number }): Promise<void>
  printNetwork(args: { host: string; port: number; data: string }): Promise<void>
  saveBackup(args: { name: string; json: string }): Promise<string>
  openBackupFolder(): Promise<void>
  openExternal(url: string): Promise<void>
}

declare global {
  interface Window {
    restroDesktop?: DesktopApi
  }
}
