// Which automatic backup copies to delete. The same rule is in electron/main.cjs
// (backup:save); keep the two in step.

/** restropos-backup-<shop>[-<tag>]-<YYYY-MM-DD>.json, as written by backupFileName */
export const BACKUP_FILE = /^restropos-backup-[a-z0-9-]+-(\d{4}-\d{2}-\d{2})\.json$/

/**
 * Tag of the copy saved just before a restore. The IST time, to the second, keeps two
 * restores apart: a second copy must never overwrite the one holding the original data.
 */
export const beforeRestoreTag = (hhmmss: string): string => `before-restore-${hhmmss}`
const BEFORE_RESTORE = /-before-restore-(\d{2})(\d{2})(\d{2})-\d{4}-\d{2}-\d{2}\.json$/

/** Copies that follow the naming, newest first (by the date in the name, not the shop name) */
export function newestFirst(names: string[]): string[] {
  return names
    .map((name) => ({ name, day: BACKUP_FILE.exec(name)?.[1] }))
    .filter((f): f is { name: string; day: string } => !!f.day)
    .sort((a, b) => (a.day === b.day ? b.name.localeCompare(a.name) : b.day.localeCompare(a.day)))
    .map((f) => f.name)
}

/**
 * Keeps the newest `keep` copies by the date in the name (not by shop name), never the
 * file just written, and never touches files that don't follow the naming.
 */
export function backupsToDelete(names: string[], keep: number, justWritten: string): string[] {
  const dated = newestFirst(names).filter((n) => n !== justWritten)
  return dated.slice(Math.max(0, keep - 1)) // the new file is one of the `keep`
}

/** What the owner sees for a copy: its day, and the time if it was saved before a restore */
export function describeBackupFile(name: string): { day: string; beforeRestoreAt?: string } | null {
  const day = BACKUP_FILE.exec(name)?.[1]
  if (!day) return null
  const t = BEFORE_RESTORE.exec(name)
  return t ? { day, beforeRestoreAt: `${t[1]}:${t[2]}:${t[3]}` } : { day }
}
