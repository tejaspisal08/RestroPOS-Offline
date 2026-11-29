import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { registerSW } from 'virtual:pwa-register'
import './i18n'
import './index.css'
import App from './App'
import { platform } from './platform'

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
