import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useBackLayer } from '../platform/back'

/**
 * Full-screen sheet on phones, centred dialog on larger screens. `footer` (the main
 * action) stays at the bottom while the content above it scrolls, so it never ends up
 * below the fold on a small phone.
 */
export default function Modal({ title, onClose, children, footer, wide = false }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const { t } = useTranslation()
  useBackLayer(true, onClose) // Android Back / Esc closes the dialog
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={onClose}>
      <div
        className={`flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={title}
      >
        <div className="flex items-center justify-between border-b py-1 pl-4 pr-1" style={{ borderColor: 'var(--border)' }}>
          <h2 className="text-lg font-bold">{title}</h2>
          <button onClick={onClose} className="flex h-12 w-12 items-center justify-center rounded-full hover:bg-black/5" aria-label={t('common.close')}><X size={22} /></button>
        </div>
        <div className="min-h-0 overflow-y-auto p-4">{children}</div>
        {footer && (
          <div className="border-t p-4" style={{ borderColor: 'var(--border)', paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
