import { useLiveQuery } from 'dexie-react-hooks'
import { Download, FolderOpen, History, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import type { GstMode, Shop } from '../core/types'
import { isValidUpiId } from '../core/upi'
import PrinterSettings from '../components/PrinterSettings'
import TablesSettings from '../components/TablesSettings'
import { readBackup, restoreBackup, type Backup } from '../db/backup'
import { BackupError } from '../db/backupError'
import { db, eraseShop, getMeta } from '../db/db'
import { LANGUAGES, setLanguage } from '../i18n'
import { deviceBackups, dismissOldBackupsNotice, oldBackupsNotice, onBackupsChanged, platform, readDeviceBackup, saveBackupForOwner, saveCopyBeforeRestore } from '../platform'
import { describeBackupFile } from '../platform/backupFiles'

export default function Settings({ shop }: { shop: Shop }) {
  const { t, i18n } = useTranslation()
  const [form, setForm] = useState(shop)
  const [pending, setPending] = useState<Backup | null>(null)
  const [confirmName, setConfirmName] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const lastBackup = useLiveQuery(() => getMeta('lastBackupAt'))
  const autoBackup = useLiveQuery(() => getMeta('lastAutoBackupPath'))
  // Android: copies kept on this phone (daily and before-restore), which no file picker can open
  const [copies, setCopies] = useState<string[]>([])
  const [chosenCopy, setChosenCopy] = useState('')
  const [showOldBackups, setShowOldBackups] = useState(oldBackupsNotice)
  const [copiesVersion, setCopiesVersion] = useState(0) // bumped whenever a copy is written or moved
  // Copies are also written and moved outside Settings: at startup and by the daily copy
  useEffect(
    () =>
      onBackupsChanged(() => {
        setCopiesVersion((v) => v + 1)
        setShowOldBackups(oldBackupsNotice())
      }),
    [],
  )
  useEffect(() => {
    let live = true
    void deviceBackups().then((names) => {
      if (!live) return
      setCopies(names)
      setChosenCopy(names[0] ?? '')
    })
    return () => {
      live = false
    }
  }, [copiesVersion])
  const copyLabel = (name: string) => {
    const d = describeBackupFile(name)
    if (!d) return name
    return d.beforeRestoreAt ? t('backup.beforeRestoreCopy', { date: d.day, time: d.beforeRestoreAt }) : t('backup.dailyCopy', { date: d.day })
  }
  /** Backup problems in the owner's language; anything else as it came */
  const errorText = (err: unknown) => (err instanceof BackupError ? t(`backupError.${err.key}`, err.params) : (err as Error).message)
  const set = <K extends keyof Shop>(k: K, v: Shop[K]) => setForm({ ...form, [k]: v })

  const save = async () => {
    if (!form.name.trim()) return toast.error(t('setup.shopName'))
    if (form.upiId && !isValidUpiId(form.upiId)) return toast.error(t('setup.badUpi'))
    if (form.gstMode !== 'none' && !/^[0-9A-Z]{15}$/.test((form.gstin ?? '').trim().toUpperCase())) return toast.error(t('setup.badGstin'))
    await db.shop.put({ ...form, name: form.name.trim(), gstin: form.gstin?.trim().toUpperCase() || undefined, upiId: form.upiId?.trim() || undefined })
    toast.success(t('common.saved'))
  }

  const backup = async () => {
    try {
      await saveBackupForOwner()
      if (platform() !== 'android') toast.success(t('backup.saved'))
    } catch (err) {
      toast.error(errorText(err))
    }
  }

  const pick = async (file: File | undefined) => {
    if (!file) return
    try {
      setPending(await readBackup(await file.text()))
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const pickCopy = async () => {
    if (!chosenCopy) return
    try {
      setPending(await readBackup(await readDeviceBackup(chosenCopy)))
    } catch (err) {
      toast.error(errorText(err))
    }
  }

  const restore = async () => {
    if (!pending) return
    // Keep what is on the device now, so a wrong backup can be undone
    let copy: string | null
    try {
      copy = await saveCopyBeforeRestore()
    } catch (err) {
      toast.error(t('backup.safetyFailed', { error: errorText(err) }))
      return
    }
    try {
      await restoreBackup(pending)
    } catch (err) {
      toast.error((err as Error).message)
      return
    }
    setPending(null)
    toast.success(t('backup.restored'))
    if (copy) toast(platform() === 'android' ? t('backup.safetyCopyPhone') : t('backup.safetyCopy', { path: copy }), { duration: 6000 })
  }

  const startOver = async () => {
    await eraseShop()
    localStorage.removeItem('restropos-cart')
    toast.success(t('reset.done'))
    // The app shows first-time setup as soon as the shop is gone
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-3 pb-10">
      <section className="card space-y-3 p-4">
        <h2 className="text-lg font-bold">{t('settings.shop')}</h2>
        <Field label={t('setup.shopName')}><input className="input" value={form.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label={t('setup.phone')}><input className="input" value={form.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field label={t('settings.address')}><textarea className="input" rows={2} value={form.address ?? ''} onChange={(e) => set('address', e.target.value)} /></Field>
        <Field label="FSSAI"><input className="input" value={form.fssai ?? ''} onChange={(e) => set('fssai', e.target.value)} maxLength={14} /></Field>
        <Field label={t('setup.upi')}><input className="input" value={form.upiId ?? ''} onChange={(e) => set('upiId', e.target.value)} autoCapitalize="none" /></Field>
      </section>

      <section className="card space-y-3 p-4">
        <h2 className="text-lg font-bold">{t('settings.billing')}</h2>
        <Field label={t('setup.gst')}>
          <select className="input" value={form.gstMode} onChange={(e) => set('gstMode', e.target.value as GstMode)}>
            {(['none', 'composition', 'regular'] as GstMode[]).map((m) => <option key={m} value={m}>{t(`gstMode.${m}`)}</option>)}
          </select>
        </Field>
        {form.gstMode !== 'none' && <Field label="GSTIN"><input className="input uppercase" value={form.gstin ?? ''} onChange={(e) => set('gstin', e.target.value)} maxLength={15} /></Field>}
        {form.gstMode === 'regular' && (
          <label className="flex items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#E85D26]" checked={form.pricesIncludeTax} onChange={(e) => set('pricesIncludeTax', e.target.checked)} />{t('settings.pricesIncludeTax')}</label>
        )}
        <label className="flex items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#E85D26]" checked={form.roundOff} onChange={(e) => set('roundOff', e.target.checked)} />{t('settings.roundOff')}</label>
        <Field label={t('settings.billPrefix')}><input className="input uppercase" value={form.billPrefix ?? ''} onChange={(e) => set('billPrefix', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || undefined)} placeholder="SS" /></Field>
        <Field label={t('settings.footer')}><input className="input" value={form.billFooter ?? ''} onChange={(e) => set('billFooter', e.target.value)} placeholder={t('settings.footerHint')} /></Field>
        <Field label={t('settings.paper')}>
          <div className="grid grid-cols-2 gap-2">
            {([58, 80] as const).map((w) => <button key={w} className={form.paperWidth === w ? 'btn-primary' : 'btn-secondary'} onClick={() => set('paperWidth', w)}>{w} mm</button>)}
          </div>
        </Field>
        <button className="btn-primary w-full" onClick={save}>{t('common.save')}</button>
      </section>

      <TablesSettings shop={shop} />

      <PrinterSettings shop={shop} />

      <section className="card space-y-3 p-4">
        <h2 className="text-lg font-bold">{t('settings.language')}</h2>
        <div className="grid grid-cols-3 gap-2">
          {LANGUAGES.map((l) => (
            <button key={l.code} className={i18n.language === l.code ? 'btn-primary' : 'btn-secondary'} onClick={() => { setLanguage(l.code); void db.shop.update('shop', { language: l.code }) }}>{l.label}</button>
          ))}
        </div>
      </section>

      <section id="backup" className="card space-y-3 p-4">
        <h2 className="text-lg font-bold">{t('backup.title')}</h2>
        <p className="muted text-sm">{t('backup.explain')}</p>
        <p className="text-sm">{lastBackup ? t('backup.last', { date: new Date(lastBackup).toLocaleString('en-IN') }) : t('backup.never')}</p>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-primary" onClick={backup}><Download size={18} />{t('backup.save')}</button>
          <button className="btn-secondary" onClick={() => fileRef.current?.click()}><Upload size={18} />{t('backup.restore')}</button>
        </div>
        {platform() !== 'web' && <p className="muted text-sm">{autoBackup ? t('backup.auto', { path: autoBackup }) : t('backup.autoSoon')}</p>}
        {platform() === 'windows' && (
          <button className="btn-secondary w-full" onClick={() => void window.restroDesktop!.openBackupFolder()}><FolderOpen size={18} />{t('backup.openFolder')}</button>
        )}
        {showOldBackups && (
          <div className="rounded-lg bg-amber-50 p-3 text-sm">
            <p className="mb-2">{t('backup.oldFolder')}</p>
            <button className="btn-secondary w-full" onClick={() => { dismissOldBackupsNotice(); setShowOldBackups(false) }}>{t('backup.oldFolderDone')}</button>
          </div>
        )}
        {copies.length > 0 && (
          <div className="space-y-2">
            <label className="label" htmlFor="device-copy">{t('backup.onDevice')}</label>
            <select id="device-copy" className="input" value={chosenCopy} onChange={(e) => setChosenCopy(e.target.value)}>
              {copies.map((name) => <option key={name} value={name}>{copyLabel(name)}</option>)}
            </select>
            <button className="btn-secondary w-full" onClick={pickCopy}><History size={18} />{t('backup.restoreCopy')}</button>
          </div>
        )}
        <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
        {pending && (
          <div className="rounded-lg bg-amber-50 p-3 text-sm">
            <p className="mb-2">{t('backup.confirm', { shop: pending.shop.name, bills: pending.bills.length, date: new Date(pending.exportedAt).toLocaleString('en-IN') })}</p>
            {/* What changes where money goes: the owner checks it before anything is replaced */}
            <p className="font-semibold">{pending.shop.upiId ? t('backup.checkPayee', { upi: pending.shop.upiId }) : t('backup.noPayee')}</p>
            {(pending.shop.upiId ?? '') !== (shop.upiId ?? '') && shop.upiId && (
              <p className="font-semibold text-red-700">{t('backup.payeeChanged', { current: shop.upiId })}</p>
            )}
            {pending.shop.gstMode !== 'none' && pending.shop.gstin && <p>{t('backup.checkGstin', { gstin: pending.shop.gstin })}</p>}
            <p className="muted mb-2 mt-1">{platform() === 'web' ? t('backup.webFirst') : t('backup.onlyYours')}</p>
            <div className="flex gap-2">
              <button className="btn-secondary flex-1" onClick={() => setPending(null)}>{t('common.cancel')}</button>
              <button className="btn-danger flex-1" onClick={restore}>{t('backup.replace')}</button>
            </div>
          </div>
        )}
      </section>

      <section className="card space-y-3 border-red-200 p-4">
        <h2 className="text-lg font-bold text-red-700">{t('reset.title')}</h2>
        <p className="muted text-sm">{t('reset.explain')}</p>
        <button className="btn-secondary w-full" onClick={backup}><Download size={18} />{t('reset.backupFirst')}</button>
        <label className="label" htmlFor="confirm-name">{t('reset.typeName', { name: shop.name })}</label>
        <input id="confirm-name" className="input" value={confirmName} onChange={(e) => setConfirmName(e.target.value)} autoComplete="off" />
        <button className="btn-danger w-full" disabled={confirmName.trim() !== shop.name.trim()} onClick={startOver}>{t('reset.confirm')}</button>
      </section>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><span className="label">{label}</span>{children}</div>
}
