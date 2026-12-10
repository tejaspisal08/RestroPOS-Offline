// Android app (Capacitor): the RestroDevice plugin (android/.../DevicePlugin.java)
// plus Capacitor's Filesystem and Share plugins.
import { Capacitor, registerPlugin } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { BACKUP_FILE, backupsToDelete, newestFirst } from './backupFiles'

interface RestroDevicePlugin {
  listPairedPrinters(): Promise<{ printers: { name: string; address: string }[] }>
  printBluetooth(args: { address: string; data: string }): Promise<void>
  printNetwork(args: { host: string; port: number; data: string }): Promise<void>
  openExternal(args: { url: string }): Promise<void>
  /** Moves copies left in public Documents by versions up to 0.2.0 into private storage */
  moveOldBackups(): Promise<{ moved: number; left: 'none' | 'some' | 'unknown' }>
}

export const RestroDevice = registerPlugin<RestroDevicePlugin>('RestroDevice')

export const isAndroid = (): boolean => Capacitor.getPlatform() === 'android'

const BACKUP_DIR = 'RestroPOS Backups'
const KEEP = 30
/** Only this folder of the app's cache can be handed to other apps (res/xml/file_paths.xml) */
const SHARE_DIR = 'shared'

/**
 * Writes a backup into the app's own private storage and keeps the newest 30.
 * Not public Documents: there, on Android 9 and older, any app with storage permission
 * could read the bills and customers' phone numbers, or change the UPI ID. The copies
 * protect against a bad restore; a lost phone or cleared app data needs the off-device
 * backup the app reminds the owner about.
 */
export async function saveBackupFile(name: string, json: string): Promise<string> {
  await Filesystem.writeFile({ path: `${BACKUP_DIR}/${name}`, data: json, directory: Directory.Data, encoding: Encoding.UTF8, recursive: true })
  try {
    const { files } = await Filesystem.readdir({ path: BACKUP_DIR, directory: Directory.Data })
    const old = backupsToDelete(files.map((f) => f.name), KEEP, name)
    await Promise.all(old.map((n) => Filesystem.deleteFile({ path: `${BACKUP_DIR}/${n}`, directory: Directory.Data })))
  } catch {
    // pruning is best effort
  }
  return `${BACKUP_DIR}/${name}`
}

/** The copies in the app's backup folder, newest first. Only the app can see that folder,
 *  so this list is how the owner gets back a daily or before-restore copy. */
export async function listBackupFiles(): Promise<string[]> {
  try {
    const { files } = await Filesystem.readdir({ path: BACKUP_DIR, directory: Directory.Data })
    return newestFirst(files.map((f) => f.name))
  } catch {
    return [] // no copy saved yet
  }
}

/** Reads one copy from the app's backup folder. Only names from listBackupFiles. */
export async function readBackupFile(name: string): Promise<string> {
  if (!BACKUP_FILE.test(name)) throw new Error('Bad backup name')
  const { data } = await Filesystem.readFile({ path: `${BACKUP_DIR}/${name}`, directory: Directory.Data, encoding: Encoding.UTF8 })
  return typeof data === 'string' ? data : await data.text()
}

/** Opens Android's share sheet with the backup file (WhatsApp to self, Drive, Bluetooth…). */
export async function shareBackupFile(name: string, json: string): Promise<void> {
  // Earlier shared copies are no longer needed: keep only the one being shared now
  await Filesystem.rmdir({ path: SHARE_DIR, directory: Directory.Cache, recursive: true }).catch(() => undefined)
  const { uri } = await Filesystem.writeFile({ path: `${SHARE_DIR}/${name}`, data: json, directory: Directory.Cache, encoding: Encoding.UTF8, recursive: true })
  await Share.share({ title: name, files: [uri] })
}

export async function shareText(text: string): Promise<void> {
  await Share.share({ text })
}
