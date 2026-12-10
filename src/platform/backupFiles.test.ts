import { describe, expect, it } from 'vitest'
import { backupsToDelete, beforeRestoreTag, describeBackupFile, newestFirst } from './backupFiles'

const day = (d: number) => `2026-11-${String(d).padStart(2, '0')}`

describe('automatic backup rotation', () => {
  it('keeps the newest copies by date, whatever the shop name', () => {
    // 30 old copies of a shop whose name sorts last, then the shop is renamed
    const old = Array.from({ length: 30 }, (_, i) => `restropos-backup-zeta-sweets-${day(i + 1)}.json`)
    const today = 'restropos-backup-agarwal-sweets-2026-12-01.json'
    const gone = backupsToDelete([...old, today], 30, today)
    expect(gone).toEqual(['restropos-backup-zeta-sweets-2026-11-01.json'])
    expect(gone).not.toContain(today)
  })
  it('never deletes the file just written, and leaves other files alone', () => {
    const names = ['restropos-backup-shop-2099-01-01.json', 'notes.txt', 'restropos-backup-old.json', 'restropos-backup-shop-2026-11-30.json']
    expect(backupsToDelete(names, 1, 'restropos-backup-shop-2026-11-30.json')).toEqual(['restropos-backup-shop-2099-01-01.json'])
    expect(backupsToDelete(names, 30, 'restropos-backup-shop-2026-11-30.json')).toEqual([])
  })
  it('counts before-restore copies by their date too', () => {
    const names = ['restropos-backup-shop-before-restore-2026-11-29.json', 'restropos-backup-shop-2026-11-30.json']
    expect(backupsToDelete(names, 1, 'x')).toEqual([names[1], names[0]]) // newest first
    expect(backupsToDelete(names, 2, 'x')).toEqual(['restropos-backup-shop-before-restore-2026-11-29.json'])
  })
})

describe('copies on the device', () => {
  it('lists copies newest first and ignores other files', () => {
    const names = ['notes.txt', 'restropos-backup-shop-2026-11-29.json', 'restropos-backup-shop-before-restore-093015-2026-11-30.json', 'restropos-backup-shop-2026-11-30.json']
    expect(newestFirst(names)).toEqual(['restropos-backup-shop-before-restore-093015-2026-11-30.json', 'restropos-backup-shop-2026-11-30.json', 'restropos-backup-shop-2026-11-29.json'])
  })
  it('describes daily and before-restore copies', () => {
    expect(describeBackupFile('restropos-backup-shop-2026-11-30.json')).toEqual({ day: '2026-11-30' })
    expect(describeBackupFile(`restropos-backup-shop-${beforeRestoreTag('140507')}-2026-11-30.json`)).toEqual({ day: '2026-11-30', beforeRestoreAt: '14:05:07' })
  })
  it('gives two restores in the same minute different before-restore copies', () => {
    expect(beforeRestoreTag('093001')).not.toBe(beforeRestoreTag('093059'))
    expect(describeBackupFile('../etc/passwd')).toBeNull()
  })
})
