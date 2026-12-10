import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { registerSW } from 'virtual:pwa-register'
import './i18n'
import './index.css'
import App from './App'
import { platform } from './platform'

// Browser build: load nothing from outside the app and run no inline script. (The Windows
// app gets the same policy as a header from electron/main.cjs. Not in index.html: Capacitor
// injects an inline bridge script on older Android WebViews, and Vite's dev server does too.)
if (import.meta.env.PROD && platform() === 'web') {
  const csp = document.createElement('meta')
  csp.httpEquiv = 'Content-Security-Policy'
  csp.content = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"
  document.head.prepend(csp)
}

// Browser: cache the app on the device so it opens without internet. The Android and
// Windows apps carry their files already. Hash routes work the same everywhere.
if (platform() === 'web' && location.protocol.startsWith('http')) registerSW({ immediate: true })

// Ask the browser not to clear this shop's data when storage runs low
void navigator.storage?.persist?.()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
      <Toaster position="top-center" toastOptions={{ duration: 2500 }} />
    </HashRouter>
  </StrictMode>,
)
