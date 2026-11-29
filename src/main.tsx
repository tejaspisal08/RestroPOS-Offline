import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { registerSW } from 'virtual:pwa-register'
import './i18n'
import './index.css'
import App from './App'

// Cache the app on the device so it opens without internet. Hash routes work the same
// in the browser, the Android app and the Windows app (no server needed for deep links).
registerSW({ immediate: true })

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
