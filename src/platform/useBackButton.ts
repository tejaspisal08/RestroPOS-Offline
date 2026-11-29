import { App as CapApp } from '@capacitor/app'
import { useEffect, useRef } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router-dom'
import { platform } from '.'
import { closeTopLayer, goBack } from './back'

/**
 * Android Back button: close an open dialog, else go to the previous screen, else
 * (on the home screen) exit only after a second press within 2 seconds, so one stray
 * press at a busy counter doesn't close the app. Esc on a PC closes dialogs.
 */
export function useBackButton(): void {
  const navigate = useNavigate()
  const location = useLocation()
  const { t } = useTranslation()
  const current = useRef({ location, t })
  useEffect(() => {
    current.current = { location, t }
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeTopLayer()
    }
    window.addEventListener('keydown', onKey)
    if (platform() !== 'android') return () => window.removeEventListener('keydown', onKey)

    let lastPress = 0
    const listener = CapApp.addListener('backButton', () => {
      if (closeTopLayer()) return
      const { location: loc, t: tr } = current.current
      if (loc.pathname !== '/') return goBack(navigate, loc)
      const now = Date.now()
      if (now - lastPress < 2000) return void CapApp.exitApp()
      lastPress = now
      toast(tr('app.pressAgainToExit'), { id: 'exit-hint', duration: 2000 })
    })
    return () => {
      window.removeEventListener('keydown', onKey)
      void listener.then((h) => h.remove())
    }
  }, [navigate])
}
