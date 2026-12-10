# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

RestroPOS Offline is a fully offline billing app for small Indian food shops: bakeries, sweet shops, dhabas, cafés and small restaurants. It's React 19 + TypeScript + Vite, data lives on the device in IndexedDB (Dexie), and there is **no backend**.

The same web build becomes an Android app (Capacitor) and a Windows app (Electron). It's a separate product from the cloud RestroPOS (`../RestraurantPOS`): don't import from that repo or change it.

## Commands

```bash
npm run dev          # http://localhost:5180
npm test             # vitest (node + fake-indexeddb); single file: npx vitest run src/core/billing.test.ts
                     # run from C:\..., not c:\... (a lowercase drive letter makes vitest load twice and every suite fails)
npm run lint
npm run typecheck
npm run build        # tsc + vite build -> dist/ (PWA, precached)
npm run app:windows  # Electron window on dist/
npm run smoke:windows # drives the real electron/main.cjs + IPC on dist/; run after an Electron upgrade or main/preload change
npm run android:sync # build + cap sync android
```

CI (`.github/workflows/build.yml`) builds the debug APK (Linux, JDK 21) and the NSIS installer (Windows) on every push. A `v*` tag also publishes a GitHub Release. There's no Android SDK on the dev laptop, so the Java plugin is only compiled in CI.

`package.json` `overrides` pin `rollup` and `esbuild` (and `vite` is pinned exactly), because Windows Smart App Control on the dev laptop blocks newly released native binaries. Don't bump them casually.

## Rules

- **Money is integer paise** (`core/money.ts`). Never use float rupees in arithmetic; parse input with `parseRupees`.
- **Weights are integer grams.** A weight line's `unitPrice` is per kg; `lineGross` = price × grams / 1000, rounded half-even.
- **All bill arithmetic is in `core/billing.ts`** (`computeBill`). The UI and the database only call it.
  - The discount is split across lines before GST, so tax is on the discounted amount.
  - GST is per line, in basis points; CGST is half (half-even) and SGST takes the rest.
  - Round-off is half-up to the rupee.
  - Add a test to `billing.test.ts` for any change.
- **Bill numbers:** `saveBill` (`db/bills.ts`) assigns `<prefix>/<FY>/<seq>` inside the same Dexie transaction that writes the bill. The FY is Indian (IST, from 1 April). Never number bills anywhere else.
- **Bills are never deleted or edited after saving.** Cancellation sets `status: 'cancelled'` plus a reason. Reports skip cancelled bills but count them.
  - Udhaar paid back is a `CreditPayment` beside the bill (`db/udhaar.ts`, table `creditPayments`, one per bill), never an edit to it. Reports count it on the day the money came in.
- **Backups** (`db/backup.ts`) carry a SHA-256 checksum over a fixed field order (`body()`). The checksum has no secret (anyone can recompute it), so it only catches damage: a backup file is untrusted input. Adding a table means:
  - add it to `body()`, `exportBackup` and `restoreBackup`;
  - add checks for its fields to `db/backupCheck.ts` (and for any new field on an existing record);
  - bump `VERSION`;
  - keep reading old versions.
- **Stored data in HTML:** print pages are built as strings (`print/output.ts`, `receiptHtml` in `platform/index.ts`). Text goes through `escapeHtml`, the paper width through `safePaperWidth`, and the page keeps `PRINT_PAGE_CSP`. Never interpolate another stored value raw.
- **Content-Security-Policy:** the Windows app sends it as a header (`electron/main.cjs`) and the web build adds it at startup (`main.tsx`). It is deliberately not in `index.html`: Capacitor injects an inline bridge script on older Android WebViews, and Vite's dev server needs inline scripts.
- **Schema changes:** add a new `this.version(n)` in `db/db.ts` with an upgrade function. Never edit an existing version. Don't name a store after a Dexie property (`tables`, `name`, `version`…); that's why dining tables are `diningTables`.
- **Tables:** a table's running bill is an `OpenOrder` in the database (`db/tables.ts`); the counter bill is the zustand cart. Both go through `core/order.ts`, and pages use `useTicket(table?)`. `saveBill({ table })` frees the table in the same transaction that numbers the bill. Lines carry `sent` (quantity the kitchen has); `kitchenDelta` is the next KOT.
- **i18n:** every UI string goes in `src/i18n/locales/{en,hi,mr}.json`. `locales.test.ts` fails if keys or `{{placeholders}}` differ between them.
- **Offline first:**
  - no runtime network calls, CDNs or web fonts;
  - routes use `HashRouter`, so file-based wrappers (Capacitor/Electron) work;
  - WhatsApp/SMS are plain links that hand off to the phone's apps.
- **Platform code goes through `src/platform/index.ts`** (`platform()`, `printText`/`printBill`, `openLink`, `saveBackupForOwner`, `autoBackupIfDue`). Pages never call Capacitor or `window.restroDesktop` directly.
  - **Android:** the `RestroDevice` plugin (`android/app/src/main/java/in/restropos/offline/DevicePlugin.java`, registered in `MainActivity`) handles Bluetooth SPP, TCP 9100 and opening links. Its method names must match `src/platform/native.ts`.
  - **Windows:** `electron/main.cjs` serves `dist/` from `app://shop` and exposes IPC through `preload.cjs`, matching `DesktopApi` in `src/platform/types.ts`. Every IPC handler checks the sender's origin and validates its arguments.
  - **Printer settings** are per device (localStorage), not part of the shop database or backups.
  - **Same limits on both platforms:** links open only for `https:`, `sms:`, `tel:`, `mailto:`; network printing only to ports 9100–9109; on-device backups are named `restropos-backup-<shop>[-<tag>]-<YYYY-MM-DD>.json` (IST day last) and pruned by that date (`platform/backupFiles.ts`, mirrored in `main.cjs`). Android keeps them in app-private storage (`Directory.Data`), not public Documents; no file picker can open that folder, so Settings lists the copies for restore (`deviceBackups`/`readDeviceBackup`). Copies that versions up to 0.2.0 left in public Documents are moved in at startup (`moveOldBackups`, native in `DevicePlugin.java`); that's the only reason `WRITE_EXTERNAL_STORAGE` (max SDK 29) is still declared, and the app never requests it.
  - **Android releases** are `assembleRelease`, signed in CI from repository secrets (see README). Pushes build a debug APK for testing only.
- **Styling:** Tailwind plus the component classes in `index.css` (`btn-primary`, `card`, `input`, `chip`…). Touch targets stay large: this runs on cheap phones at busy counters.
