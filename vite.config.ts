/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// Everything is bundled and cached by the service worker: after the first load the
// app needs no network at all. The same build is wrapped for Android (Capacitor) and
// Windows (Electron).
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'RestroPOS Offline',
        short_name: 'RestroPOS',
        description: 'Billing for bakeries, sweet shops, dhabas and small restaurants. Works without internet.',
        theme_color: '#E85D26',
        background_color: '#FFF8F2',
        display: 'standalone',
        orientation: 'any',
        start_url: './',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
    }),
  ],
  // Dev server on this PC only. To open it from a phone on the same Wi-Fi, run
  // `npm run dev -- --host` while testing, on a network you trust.
  server: { port: 5180 },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['fake-indexeddb/auto'],
  },
})
