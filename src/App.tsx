import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { BarChart3, LayoutGrid, ReceiptText, Settings as SettingsIcon, ShoppingBasket, UtensilsCrossed } from 'lucide-react'
import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { db, getMeta } from './db/db'
import { autoBackupIfDue, moveOldBackups } from './platform'
import { useBackButton } from './platform/useBackButton'
import Billing, { TableBilling } from './pages/Billing'
import Bills from './pages/Bills'
import Items from './pages/Items'
import Reports from './pages/Reports'
import Settings from './pages/Settings'
import Setup from './pages/Setup'
import Tables from './pages/Tables'

const NAV_COUNTER = [{ to: '/', key: 'nav.billing', icon: ShoppingBasket }]
const NAV_TABLES = [
  { to: '/', key: 'nav.tables', icon: LayoutGrid },
  { to: '/counter', key: 'nav.counter', icon: ShoppingBasket },
]
const NAV_REST = [
  { to: '/bills', key: 'nav.bills', icon: ReceiptText },
  { to: '/items', key: 'nav.items', icon: UtensilsCrossed },
  { to: '/reports', key: 'nav.reports', icon: BarChart3 },
  { to: '/settings', key: 'nav.settings', icon: SettingsIcon },
]

function BackupReminder() {
  const { t } = useTranslation()
  const state = useLiveQuery(async () => {
    const last = await getMeta('lastBackupAt')
    const bills = await db.bills.count()
    // Re-checked whenever bills or backups change
    const days = last ? (Date.now() - Date.parse(last)) / 86_400_000 : Infinity
    return { last, bills, days }
  })
  if (!state || state.bills === 0 || state.days < 3) return null
  const days = state.days
  return (
    <NavLink to="/settings#backup" className="block bg-amber-100 px-4 py-2 text-center text-sm font-medium text-amber-900">
      {state.last ? t('backup.reminder', { days: Math.floor(days) }) : t('backup.never')}
    </NavLink>
  )
}

export default function App() {
  const { t } = useTranslation()
  const shop = useLiveQuery(() => db.shop.get('shop'), [], 'loading' as const)
  useBackButton()

  // Android/Windows: keep a daily backup copy on the device (checked hourly)
  useEffect(() => {
    const run = () => void autoBackupIfDue().catch((err) => console.warn('Automatic backup failed', err))
    // Android: first move copies older versions left in public Documents (they then count
    // towards the 30 kept, so the backup after it prunes them like any other)
    void moveOldBackups()
      .catch((err) => console.warn('Moving old backups failed', err))
      .finally(run)
    const id = setInterval(run, 60 * 60 * 1000)
    return () => clearInterval(id)
  }, [])

  if (shop === 'loading') return null
  if (!shop) return <Setup />
  const tables = !!shop.tablesEnabled
  const nav = [...(tables ? NAV_TABLES : NAV_COUNTER), ...NAV_REST]

  return (
    <div className="flex h-full flex-col md:flex-row">
      {/* Side bar on PCs and tablets, bottom bar on phones */}
      <nav className="order-last flex shrink-0 justify-around border-t bg-white md:order-first md:w-24 md:flex-col md:justify-start md:gap-1 md:border-r md:border-t-0 md:py-3" style={{ borderColor: 'var(--border)' }}>
        {nav.map(({ to, key, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'}
            className={({ isActive }) => `flex flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-semibold md:flex-none md:py-3 ${isActive ? 'text-brand' : 'muted'}`}>
            <Icon size={22} />
            {t(key)}
          </NavLink>
        ))}
      </nav>
      <main className="flex min-h-0 flex-1 flex-col">
        <BackupReminder />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Routes>
            <Route path="/" element={tables ? <Tables shop={shop} /> : <Billing shop={shop} />} />
            <Route path="/counter" element={<Billing shop={shop} />} />
            <Route path="/tables/:tableId" element={<TableBilling shop={shop} />} />
            <Route path="/bills" element={<Bills shop={shop} />} />
            <Route path="/items" element={<Items shop={shop} />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/settings" element={<Settings shop={shop} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </main>
    </div>
  )
}
