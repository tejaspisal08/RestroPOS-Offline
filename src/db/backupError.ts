// Why a backup can't be read or restored. The message stays English (logs, tests); the
// screen shows the translation of `key` (backupError.<key> in src/i18n/locales).
export type BackupErrorKey = 'nothingYet' | 'notBackup' | 'newer' | 'incomplete' | 'damaged' | 'badData'

export class BackupError extends Error {
  constructor(
    readonly key: BackupErrorKey,
    message: string,
    readonly params: Record<string, string> = {},
  ) {
    super(message)
  }
}
