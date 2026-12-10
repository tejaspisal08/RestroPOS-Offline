import { Cake, Coffee, Soup, Store, Utensils, CandyCane } from 'lucide-react'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import type { GstMode, ShopType } from '../core/types'
import { isValidUpiId } from '../core/upi'
import { createShop, servesAtTables } from '../db/seed'
import { LANGUAGES, setLanguage } from '../i18n'

const TYPES: { type: ShopType; icon: typeof Cake }[] = [
  { type: 'bakery', icon: Cake },
  { type: 'sweets', icon: CandyCane },
  { type: 'dhaba', icon: Soup },
  { type: 'restaurant', icon: Utensils },
  { type: 'cafe', icon: Coffee },
  { type: 'other', icon: Store },
]

export default function Setup() {
  const { t, i18n } = useTranslation()
  const [name, setName] = useState('')
  const [type, setType] = useState<ShopType>('sweets')
  const [phone, setPhone] = useState('')
  const [gstMode, setGstMode] = useState<GstMode>('none')
  const [gstin, setGstin] = useState('')
  const [upiId, setUpiId] = useState('')
  const [starter, setStarter] = useState(true)
  const [pricesIncludeTax, setPricesIncludeTax] = useState(true)
  // Errors under their field (not a toast at the top), and the field scrolled into view.
  // Kept as message keys, so switching language on this page translates them too.
  const [errors, setErrors] = useState<Partial<Record<'name' | 'gstin' | 'upi', string>>>({})
  const fieldError = (key: keyof typeof errors) => errors[key] && <p id={`${key}-error`} className="mt-1 text-sm font-semibold text-red-700">{t(errors[key]!)}</p>
  const invalid = (key: keyof typeof errors) => (errors[key] ? { 'aria-invalid': true, 'aria-describedby': `${key}-error` } : {})
  // Follows the shop type until the owner changes it
  const [tablesChoice, setTablesChoice] = useState<boolean | null>(null)
  const tables = tablesChoice ?? servesAtTables(type)
  const [tableCount, setTableCount] = useState('10')
  const [busy, setBusy] = useState(false)

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const found: typeof errors = {}
    if (!name.trim()) found.name = 'settings.needName'
    if (gstMode !== 'none' && !/^[0-9A-Z]{15}$/.test(gstin.trim().toUpperCase())) found.gstin = 'setup.badGstin'
    if (upiId.trim() && !isValidUpiId(upiId)) found.upi = 'setup.badUpi'
    setErrors(found)
    const first = (['name', 'gstin', 'upi'] as const).find((k) => found[k])
    if (first) {
      const field = document.getElementById(first === 'name' ? 'shop-name' : first === 'gstin' ? 'gstin' : 'upi')
      field?.scrollIntoView({ block: 'center' })
      field?.focus()
      return
    }
    setBusy(true)
    try {
      await createShop({
        name: name.trim(), type, phone: phone.trim() || undefined, gstMode,
        gstin: gstMode === 'none' ? undefined : gstin.trim().toUpperCase(),
        upiId: upiId.trim() || undefined, pricesIncludeTax: gstMode === 'regular' ? pricesIncludeTax : true, roundOff: true, paperWidth: 58,
        language: i18n.language as 'en' | 'hi' | 'mr',
        tablesEnabled: tables,
      }, starter, Math.min(100, Math.max(1, Number(tableCount) || 10)), (n) => t('tables.defaultName', { n }))
      toast.success(t('setup.done'))
    } catch (err) {
      toast.error((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <form onSubmit={save} className="mx-auto max-w-lg space-y-5 p-4 pb-10">
        <div className="pt-4 text-center">
          <img src="./icon.svg" alt="" className="mx-auto h-16 w-16" />
          <h1 className="mt-3 text-2xl font-bold">{t('setup.title')}</h1>
          <p className="muted mt-1">{t('setup.subtitle')}</p>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {LANGUAGES.map((l) => (
            <button type="button" key={l.code} onClick={() => setLanguage(l.code)} aria-pressed={i18n.language === l.code}
              className={`btn ${i18n.language === l.code ? 'btn-primary' : 'btn-secondary'} text-lg`}>{l.label}</button>
          ))}
        </div>

        <div>
          <label className="label" htmlFor="shop-name">{t('setup.shopName')}</label>
          <input id="shop-name" className={`input text-lg ${errors.name ? 'border-red-600' : ''}`} value={name} onChange={(e) => { setName(e.target.value); setErrors({ ...errors, name: undefined }) }}
            maxLength={60} placeholder={t('setup.shopNameHint')} autoFocus {...invalid('name')} />
          {fieldError('name')}
        </div>

        <div>
          <span className="label">{t('setup.shopType')}</span>
          <div className="grid grid-cols-3 gap-2">
            {TYPES.map(({ type: ty, icon: Icon }) => (
              <button type="button" key={ty} onClick={() => setType(ty)} aria-pressed={type === ty}
                className={`card flex flex-col items-center gap-1 p-3 text-sm font-semibold ${type === ty ? 'border-brand bg-brand-soft text-brand-dark' : ''}`}>
                <Icon size={26} />{t(`shopType.${ty}`)}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label" htmlFor="shop-phone">{t('setup.phone')}</label>
          <input id="shop-phone" className="input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={15} />
        </div>

        <div>
          <span className="label">{t('setup.gst')}</span>
          <div className="space-y-2">
            {(['none', 'composition', 'regular'] as GstMode[]).map((m) => (
              <label key={m} className={`card flex cursor-pointer items-start gap-3 p-3 ${gstMode === m ? 'border-brand' : ''}`}>
                <input type="radio" name="gst" checked={gstMode === m} onChange={() => setGstMode(m)} className="mt-1 accent-[#E85D26]" />
                <span><span className="font-semibold">{t(`gstMode.${m}`)}</span><span className="muted block text-sm">{t(`gstMode.${m}Hint`)}</span></span>
              </label>
            ))}
          </div>
          {gstMode !== 'none' && (
            <div className="mt-2">
              <label className="label" htmlFor="gstin">{t('setup.gstin')}</label>
              <input id="gstin" className={`input uppercase ${errors.gstin ? 'border-red-600' : ''}`} value={gstin} maxLength={15} placeholder="27AAPFU0939F1ZV"
                onChange={(e) => { setGstin(e.target.value); setErrors({ ...errors, gstin: undefined }) }} {...invalid('gstin')} />
              {fieldError('gstin')}
            </div>
          )}
          {/* It changes every tax invoice, so ask instead of assuming */}
          {gstMode === 'regular' && (
            <label className="mt-2 flex min-h-12 items-center gap-3">
              <input type="checkbox" checked={pricesIncludeTax} onChange={(e) => setPricesIncludeTax(e.target.checked)} className="h-6 w-6 shrink-0 accent-[#E85D26]" />
              {t('settings.pricesIncludeTax')}
            </label>
          )}
        </div>

        <div>
          <label className="label" htmlFor="upi">{t('setup.upi')}</label>
          <input id="upi" className={`input ${errors.upi ? 'border-red-600' : ''}`} value={upiId} placeholder="shopname@okaxis" autoCapitalize="none"
            onChange={(e) => { setUpiId(e.target.value); setErrors({ ...errors, upi: undefined }) }} {...invalid('upi')} />
          {fieldError('upi')}
          <p className="muted mt-1 text-sm">{t('setup.upiHint')}</p>
        </div>

        <div className="card space-y-2 p-3">
          <label className="flex min-h-12 items-center gap-3">
            <input type="checkbox" checked={tables} onChange={(e) => setTablesChoice(e.target.checked)} className="h-6 w-6 shrink-0 accent-[#E85D26]" />
            <span><span className="font-semibold">{t('tables.serveAtTables')}</span><span className="muted block text-sm">{t('tables.serveHint')}</span></span>
          </label>
          {tables && (
            <label className="flex items-center gap-3 pl-9">
              <span>{t('tables.howMany')}</span>
              <input className="input w-20 py-1.5" inputMode="numeric" value={tableCount} onChange={(e) => setTableCount(e.target.value.replace(/\D/g, '').slice(0, 3))} />
            </label>
          )}
        </div>

        <label className="flex min-h-12 items-center gap-3">
          <input type="checkbox" checked={starter} onChange={(e) => setStarter(e.target.checked)} className="h-6 w-6 shrink-0 accent-[#E85D26]" />
          <span>{t('setup.starterMenu')}</span>
        </label>

        <button className="btn-primary w-full py-4 text-lg" disabled={busy}>{t('setup.start')}</button>
      </form>
    </div>
  )
}
