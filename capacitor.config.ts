import type { CapacitorConfig } from '@capacitor/cli'

// Android app: the built web app (dist/) runs inside the app from https://localhost,
// so it is a secure context (crypto.subtle, IndexedDB) with no network needed.
const config: CapacitorConfig = {
  appId: 'in.restropos.offline',
  appName: 'RestroPOS',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    // Android 15+ draws apps under the status and navigation bars; keep the app clear
    // of them (otherwise the bottom menu sits under the phone's navigation buttons)
    adjustMarginsForEdgeToEdge: 'auto',
  },
}

export default config
