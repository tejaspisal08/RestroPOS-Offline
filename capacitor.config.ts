import type { CapacitorConfig } from '@capacitor/cli'

// Android app: the built web app (dist/) runs inside the app from https://localhost,
// so it is a secure context (crypto.subtle, IndexedDB) with no network needed.
const config: CapacitorConfig = {
  appId: 'in.restropos.offline',
  appName: 'RestroPOS',
  webDir: 'dist',
  android: {
    // Shops' phones are often old: keep the WebView's data when the app updates
    allowMixedContent: false,
  },
}

export default config
