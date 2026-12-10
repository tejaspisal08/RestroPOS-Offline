import { Bluetooth, Printer, RefreshCw, Wifi } from 'lucide-react'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import type { Shop } from '../core/types'
import { PRINTER_PORTS, availablePrinterKinds, isPrinterPort, loadPrinterSettings, platform, printText, savePrinterSettings } from '../platform'
import { RestroDevice } from '../platform/native'
import type { PrinterConfig, PrinterSettings as Settings } from '../platform/types'

const ICONS = { dialog: Printer, windows: Printer, bluetooth: Bluetooth, network: Wifi } as const

function testPage(shop: Shop): string {
  const w = shop.paperWidth === 80 ? 48 : 32
  return [shop.name.toUpperCase(), 'Printer test / प्रिंटर टेस्ट', '-'.repeat(w), 'If you can read this line,', 'the printer works.', '1234567890'.repeat(5).slice(0, w), '-'.repeat(w), new Date().toLocaleString('en-IN')].join('\n')
}

export default function PrinterSettings({ shop }: { shop: Shop }) {
  const { t } = useTranslation()
  const [s, setS] = useState<Settings>(() => {
    const saved = loadPrinterSettings()
    return availablePrinterKinds().includes(saved.printer.kind) ? saved : { ...saved, printer: defaultFor(availablePrinterKinds()[0]!) }
  })
  const [found, setFound] = useState<{ name: string; id: string }[]>([])
  const [busy, setBusy] = useState(false)

  const update = (next: Settings) => {
    setS(next)
    savePrinterSettings(next)
  }

  const find = async () => {
    setBusy(true)
    try {
      if (s.printer.kind === 'bluetooth') {
        const { printers } = await RestroDevice.listPairedPrinters()
        setFound(printers.map((p) => ({ name: p.name, id: p.address })))
        if (!printers.length) toast(t('printer.noPaired'))
      } else if (s.printer.kind === 'windows') {
        const printers = await window.restroDesktop!.listPrinters()
        setFound(printers.map((p) => ({ name: p.displayName + (p.isDefault ? ' ★' : ''), id: p.name })))
      }
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const test = async () => {
    setBusy(true)
    try {
      await printText(testPage(shop), shop, s)
      toast.success(t('printer.sent'))
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const p = s.printer
  const ready = p.kind === 'dialog' || (p.kind === 'windows' && !!p.deviceName) || (p.kind === 'bluetooth' && !!p.address) || (p.kind === 'network' && !!p.host && isPrinterPort(p.port))

  return (
    <section id="printer" className="card space-y-3 p-4">
      <h2 className="text-lg font-bold">{t('printer.title')}</h2>
      <div className="grid grid-cols-3 gap-2">
        {availablePrinterKinds().map((k) => {
          const Icon = ICONS[k]
          return (
            <button key={k} className={`${p.kind === k ? 'btn-primary' : 'btn-secondary'} flex-col px-2 py-3 text-sm`} onClick={() => { setFound([]); update({ ...s, printer: defaultFor(k) }) }}>
              <Icon size={20} />{t(`printer.kind.${k}`)}
            </button>
          )
        })}
      </div>
      <p className="muted text-sm">{t(`printer.hint.${p.kind}`)}</p>

      {(p.kind === 'bluetooth' || p.kind === 'windows') && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">{(p.kind === 'bluetooth' ? p.name : p.deviceName) || t('printer.none')}</span>
            <button className="btn-secondary" disabled={busy} onClick={find}><RefreshCw size={16} />{t('printer.find')}</button>
          </div>
          {found.map((f) => (
            <button key={f.id} className="card block w-full p-3 text-left" onClick={() => {
              update({ ...s, printer: p.kind === 'bluetooth' ? { kind: 'bluetooth', address: f.id, name: f.name } : { kind: 'windows', deviceName: f.id } })
              setFound([])
            }}>{f.name}</button>
          ))}
        </div>
      )}

      {p.kind === 'network' && (
        <div className="space-y-2">
          <div className="flex gap-2">
            <input className="input" inputMode="decimal" placeholder="192.168.1.50" value={p.host} onChange={(e) => update({ ...s, printer: { ...p, host: e.target.value.trim() } })} />
            {/* A list, not a number box: the apps only print to 9100–9109 */}
            <select className="input w-32" aria-label={t('printer.port')} value={p.port} onChange={(e) => update({ ...s, printer: { ...p, port: Number(e.target.value) } })}>
              {!isPrinterPort(p.port) && <option value={p.port} disabled>{p.port}</option>}
              {PRINTER_PORTS.map((port) => <option key={port} value={port}>{port}</option>)}
            </select>
          </div>
          {!isPrinterPort(p.port) && <p className="text-sm font-semibold text-red-700">{t('printer.badPort', { port: p.port })}</p>}
        </div>
      )}

      {p.kind !== 'dialog' && p.kind !== 'windows' && (
        <label className="flex min-h-12 items-center gap-3"><input type="checkbox" className="h-6 w-6 shrink-0 accent-[#E85D26]" checked={s.cut} onChange={(e) => update({ ...s, cut: e.target.checked })} />{t('printer.cut')}</label>
      )}
      {platform() !== 'web' && (
        <label className="flex min-h-12 items-center gap-3"><input type="checkbox" className="h-6 w-6 shrink-0 accent-[#E85D26]" checked={s.autoPrint} onChange={(e) => update({ ...s, autoPrint: e.target.checked })} />{t('printer.autoPrint')}</label>
      )}
      <button className="btn-secondary w-full" disabled={busy || !ready} onClick={test}><Printer size={18} />{t('printer.test')}</button>
    </section>
  )
}

function defaultFor(kind: PrinterConfig['kind']): PrinterConfig {
  switch (kind) {
    case 'bluetooth': return { kind, address: '', name: '' }
    case 'network': return { kind, host: '', port: 9100 }
    case 'windows': return { kind, deviceName: '' }
    default: return { kind: 'dialog' }
  }
}
