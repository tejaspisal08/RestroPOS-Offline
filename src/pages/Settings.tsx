import { useLiveQuery } from 'dexie-react-hooks'
import { Download, FolderOpen, History, Upload } from 'lucide-react'
import { cloneElement, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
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

// The fields this page's form edits and saves with Save. Everything else on the shop
// (language, tables on/off) is changed by its own section at once, so the form never
// holds a copy of it: saving the form can't undo those changes.
const FORM_KEYS = ['name', 'phone', 'address', 'fssai', 'upiId', 'gstMode', 'gstin', 'pricesIncludeTax', 'roundOff', 'billPrefix', 'billFooter', 'paperWidth'] as const
type ShopForm = Pick<Shop, (typeof FORM_KEYS)[number]>
const formOf = (shop: Shop): ShopForm => Object.fromEntries(FORM_KEYS.map((k) => [k, shop[k]])) as ShopForm
/** Same values, counting an emptied box ('') the same as never filled in (undefined) */
const sameForm = (a: ShopForm, b: ShopForm) => FORM_KEYS.every((k) => (a[k] === '' ? undefined : a[k]) === (b[k] === '' ? undefined : b[k]))
type FormErrors = Partial<Record<'name' | 'upiId' | 'gstin', string>>

// An unsaved edit survives leaving the page (until saved or discarded), so going to
// another screen and back doesn't lose it. Per device, for this app session only.
const DRAFT = 'restropos-settings-draft'
function loadDraft(shop: Shop): ShopForm {
  try {
    const draft = JSON.parse(sessionStorage.getItem(DRAFT) ?? 'null') as Partial<ShopForm> | null
    if (draft && typeof draft === 'object') return { ...formOf(shop), ...draft }
  } catch {
    // no usable draft
  }
  return formOf(shop)
}

const SECTIONS = ['language', 'shop', 'billing', 'tables', 'printer', 'backup'] as const

export default function Settings({ shop }: { shop: Shop }) {
  const { t, i18n } = useTranslation()
  // The backup banner links to #backup: open at that section (the router keeps the page in the address's #)
  const location = useLocation()
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [location.hash])
  const [form, setFormState] = useState(() => loadDraft(shop))
  const setForm = (next: ShopForm) => {
    setFormState(next)
    if (sameForm(next, formOf(shop))) sessionStorage.removeItem(DRAFT)
    else sessionStorage.setItem(DRAFT, JSON.stringify(next))
  }
  const [errors, setErrors] = useState<FormErrors>({})
  // The shop changed elsewhere (a restore, another section): take it in unless the owner is mid-edit
  const [seen, setSeen] = useState(shop)
  if (shop !== seen) {
    setSeen(shop)
    if (sameForm(form, formOf(seen))) setFormState(formOf(shop))
  }
  const dirty = !sameForm(form, formOf(shop))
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
  const set = <K extends keyof ShopForm>(k: K, v: ShopForm[K]) => {
    setForm({ ...form, [k]: v })
    if (k in errors) setErrors({ ...errors, [k]: undefined })
  }

  const save = async () => {
    const found: FormErrors = {}
    // Message keys, translated when shown: the language switch is on this page too
    if (!form.name.trim()) found.name = 'settings.needName'
    if (form.upiId?.trim() && !isValidUpiId(form.upiId)) found.upiId = 'setup.badUpi'
    if (form.gstMode !== 'none' && !/^[0-9A-Z]{15}$/.test((form.gstin ?? '').trim().toUpperCase())) found.gstin = 'setup.badGstin'
    const first = (['name', 'upiId', 'gstin'] as const).find((k) => found[k])
    if (first) {
      // The message is under the field; bring the field into view, it may be far above
      setErrors(found)
      const field = document.getElementById(`settings-${first}`)
      field?.scrollIntoView({ block: 'center' })
      field?.focus()
      return
    }
    const clean = (v?: string) => v?.trim() || undefined
    await db.shop.update('shop', {
      ...form, name: form.name.trim(), phone: clean(form.phone), address: clean(form.address), fssai: clean(form.fssai),
      upiId: clean(form.upiId), gstin: clean(form.gstin)?.toUpperCase(), billFooter: clean(form.billFooter),
    })
    sessionStorage.removeItem(DRAFT)
    setErrors({})
    toast.success(t('common.saved'))
  }
  const discard = () => {
    setForm(formOf(shop))
    setErrors({})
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
    // A restore replaces the shop details too: drop any unsaved edit, so the form shows
    // what was restored and a later Save can't write the old details back over it
    sessionStorage.removeItem(DRAFT)
    setFormState(formOf(shop))
    setErrors({})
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
    sessionStorage.removeItem(DRAFT) // never carry an edit over to the next shop
    localStorage.removeItem('restropos-cart')
    toast.success(t('reset.done'))
    // The app shows first-time setup as soon as the shop is gone
  }

  const sectionTitle: Record<(typeof SECTIONS)[number], string> = {
    language: t('settings.language'), shop: t('settings.shop'), billing: t('settings.billing'),
    tables: t('tables.settingsTitle'), printer: t('printer.title'), backup: t('backup.title'),
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-3 pb-10">
      <div>
        <h1 className="mb-2 text-xl font-bold">{t('nav.settings')}</h1>
        {/* A long page: jump straight to a section */}
        <nav className="flex flex-wrap gap-2" aria-label={t('nav.settings')}>
          {SECTIONS.map((id) => (
            <button key={id} className="chip" onClick={() => document.getElementById(id)?.scrollIntoView({ block: 'start' })}>{sectionTitle[id]}</button>
          ))}
        </nav>
      </div>

      {/* First: a shop set up in a language it can't read finds the switch at once */}
      <section id="language" className="card space-y-3 p-4">
        <h2 className="text-lg font-bold">{t('settings.language')}</h2>
        <div className="grid grid-cols-3 gap-2">
          {LANGUAGES.map((l) => (
            <button key={l.code} className={i18n.language === l.code ? 'btn-primary' : 'btn-secondary'} aria-pressed={i18n.language === l.code} onClick={() => { setLanguage(l.code); void db.shop.update('shop', { language: l.code }) }}>{l.label}</button>
          ))}
        </div>
      </section>

      <section id="shop" className="card space-y-3 p-4">
        <h2 className="text-lg font-bold">{t('settings.shop')}</h2>
        <Field id="settings-name" label={t('setup.shopName')} error={errors.name && t(errors.name)}><input className="input" value={form.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field id="settings-phone" label={t('setup.phone')}><input className="input" inputMode="tel" value={form.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field id="settings-address" label={t('settings.address')}><textarea className="input" rows={2} value={form.address ?? ''} onChange={(e) => set('address', e.target.value)} /></Field>
        <Field id="settings-fssai" label="FSSAI"><input className="input" value={form.fssai ?? ''} onChange={(e) => set('fssai', e.target.value)} maxLength={14} /></Field>
        <Field id="settings-upiId" label={t('setup.upi')} error={errors.upiId && t(errors.upiId)}><input className="input" value={form.upiId ?? ''} onChange={(e) => set('upiId', e.target.value)} autoCapitalize="none" /></Field>
      </section>

      <section id="billing" className="card space-y-3 p-4">
        <h2 className="text-lg font-bold">{t('settings.billing')}</h2>
        <Field id="settings-gstMode" label={t('setup.gst')}>
          <select className="input" value={form.gstMode} onChange={(e) => set('gstMode', e.target.value as GstMode)}>
            {(['none', 'composition', 'regular'] as GstMode[]).map((m) => <option key={m} value={m}>{t(`gstMode.${m}`)}</option>)}
          </select>
        </Field>
        {form.gstMode !== 'none' && <Field id="settings-gstin" label="GSTIN" error={errors.gstin && t(errors.gstin)}><input className="input uppercase" value={form.gstin ?? ''} onChange={(e) => set('gstin', e.target.value)} maxLength={15} /></Field>}
        {form.gstMode === 'regular' && (
          <label className="flex min-h-12 items-center gap-3"><input type="checkbox" className="h-6 w-6 shrink-0 accent-[#E85D26]" checked={form.pricesIncludeTax} onChange={(e) => set('pricesIncludeTax', e.target.checked)} />{t('settings.pricesIncludeTax')}</label>
        )}
        <label className="flex min-h-12 items-center gap-3"><input type="checkbox" className="h-6 w-6 shrink-0 accent-[#E85D26]" checked={form.roundOff} onChange={(e) => set('roundOff', e.target.checked)} />{t('settings.roundOff')}</label>
        <Field id="settings-billPrefix" label={t('settings.billPrefix')}><input className="input uppercase" value={form.billPrefix ?? ''} onChange={(e) => set('billPrefix', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || undefined)} placeholder="SS" /></Field>
        <Field id="settings-billFooter" label={t('settings.footer')}><input className="input" value={form.billFooter ?? ''} onChange={(e) => set('billFooter', e.target.value)} placeholder={t('settings.footerHint')} /></Field>
        <div role="group" aria-labelledby="paper-label">
          <span id="paper-label" className="label">{t('settings.paper')}</span>
          <div className="grid grid-cols-2 gap-2">
            {([58, 80] as const).map((w) => <button key={w} className={form.paperWidth === w ? 'btn-primary' : 'btn-secondary'} aria-pressed={form.paperWidth === w} onClick={() => set('paperWidth', w)}>{w} mm</button>)}
          </div>
        </div>
      </section>

      <TablesSettings shop={shop} />

      <PrinterSettings shop={shop} />

      <section id="backup" className="card space-y-3 p-4">
        <h2 className="text-lg font-bold">{t('backup.title')}</h2>
        <p className="muted text-sm">{t('backup.explain')}</p>
        <p className="text-sm">{lastBackup ? t('backup.last', { date: new Date(lastBackup).toLocaleString('en-IN') }) : t('backup.noneYet')}</p>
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

      {/* Shop details and bill settings save together; until then this stays in view, so
          leaving the page can't silently drop an edit nobody saved */}
      {dirty && (
        <div className="sticky bottom-3 z-20 flex items-center gap-2 rounded-xl border bg-white p-3 shadow-lg" style={{ borderColor: 'var(--border)' }} role="status">
          <span className="min-w-0 flex-1 font-semibold">{t('settings.unsaved')}</span>
          <button className="btn-secondary" onClick={discard}>{t('settings.discard')}</button>
          <button className="btn-primary" onClick={save}>{t('common.save')}</button>
        </div>
      )}
    </div>
  )
}

/** A labelled field: the label is tied to its box (tapping it focuses the box), with the error under it */
function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: React.ReactElement<Record<string, unknown>> }) {
  const errorId = `${id}-error`
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      {cloneElement(children, {
        id,
        'aria-invalid': !!error || undefined,
        'aria-describedby': error ? errorId : undefined,
        className: `${String(children.props.className ?? '')}${error ? ' border-red-600' : ''}`,
      })}
      {error && <p id={errorId} className="mt-1 text-sm font-semibold text-red-700">{error}</p>}
    </div>
  )
}
