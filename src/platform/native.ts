// Android app (Capacitor): the RestroDevice plugin (android/.../DevicePlugin.java)
// plus Capacitor's Filesystem and Share plugins.
import { Capacitor, registerPlugin } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

interface RestroDevicePlugin {
  listPairedPrinters(): Promise<{ printers: { name: string; address: string }[] }>
  printBluetooth(args: { address: string; data: string }): Promise<void>
  printNetwork(args: { host: string; port: number; data: string }): Promise<void>
  openExternal(args: { url: string }): Promise<void>
}

export const RestroDevice = registerPlugin<RestroDevicePlugin>('RestroDevice')

export const isAndroid = (): boolean => Capacitor.getPlatform() === 'android'

const BACKUP_DIR = 'RestroPOS Backups'
const KEEP = 30

/** Writes a backup into Documents/RestroPOS Backups and keeps the newest 30. */
export async function saveBackupFile(name: string, json: string): Promise<string> {
  await Filesystem.writeFile({ path: `${BACKUP_DIR}/${name}`, data: json, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true })
  try {
    const { files } = await Filesystem.readdir({ path: BACKUP_DIR, directory: Directory.Documents })
    const old = files.map((f) => f.name).filter((n) => n.startsWith('restropos-backup-')).sort().reverse().slice(KEEP)
    await Promise.all(old.map((n) => Filesystem.deleteFile({ path: `${BACKUP_DIR}/${n}`, directory: Directory.Documents })))
  } catch {
    // pruning is best effort
  }
  return `Documents/${BACKUP_DIR}/${name}`
}

/** Opens Android's share sheet with the backup file (WhatsApp to self, Drive, Bluetooth…). */
export async function shareBackupFile(name: string, json: string): Promise<void> {
  const { uri } = await Filesystem.writeFile({ path: name, data: json, directory: Directory.Cache, encoding: Encoding.UTF8 })
  await Share.share({ title: name, files: [uri] })
}

export async function shareText(text: string): Promise<void> {
  await Share.share({ text })
}
