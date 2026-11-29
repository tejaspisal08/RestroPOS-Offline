# RestroPOS Offline

Billing for **bakeries, cake shops, sweet shops, dhabas, tea stalls and small restaurants**. It works with **no internet at all**, and there are no aggregator integrations and no monthly server costs.

The shop's data lives on its own device. Only the shop's own backups ever leave it.

## What it does (phase 1)

- **One-minute setup:** language (English, हिंदी, मराठी), shop type, GST status and UPI ID, plus a starter menu for the shop type.
- **Fast billing:**
  - tap items to add them;
  - **weighed items** (sweets, cakes, namkeen) by weight or "₹200 worth";
  - **Half/Full** dishes for dhabas;
  - favourites, search and discounts.
- **Payments:** cash with change, **UPI QR generated on the device** (no gateway), card, **udhaar** (credit to a named customer), or split.
- **GST:**
  - not registered: simple bill;
  - composition: bill of supply, with the legal note;
  - regular: tax invoice with CGST/SGST per rate, prices including or excluding GST.
- **Bills:**
  - numbers per financial year (`2627/00042`, optional prefix);
  - print on 58 mm or 80 mm paper, or send on **WhatsApp or SMS**;
  - cancel with a reason (never deleted).
- **Reports:** today, yesterday, this month or chosen dates; totals per payment mode; item-wise sales; share the summary on WhatsApp.
- **Backup:** one file with everything, checked for damage when restored, plus a reminder after 3 days without one.

## Run it

```bash
npm install
npm run dev        # http://localhost:5180
npm test           # billing rules, database, receipts, translations
npm run lint
npm run build      # dist/ — installable, works offline after the first load
```

On this Windows laptop, Smart App Control blocks newly released native build tools. `package.json` therefore pins `vite`, `rollup` and `esbuild` (`overrides`) to versions Windows already trusts. Keep them pinned unless a newer version is known to run.

## Roadmap

| Phase | What |
|---|---|
| 1 ✅ | Core billing in the browser (this) |
| 2 | **Android app** (Capacitor) and **Windows app** (Electron). Direct printing to **Bluetooth**, **USB** and **network** thermal printers (ESC/POS). Automatic daily backups to a folder. |
| 3 | Shop types: **cake orders** (advance, delivery date, message on cake), **udhaar ledger** (balances, payments, reminders), **dhaba tables** (running bills), simple stock |
| 4 | Licence keys for selling the app; several devices sharing one shop over local Wi-Fi |

## Layout

```
src/core     money, GST, bill numbers, receipts, UPI. Pure functions, tested.
src/db       on-device database (Dexie): bills, backup, reports, starter menus
src/print    print dialog, WhatsApp/SMS links (phase 2 adds ESC/POS printers)
src/pages    Setup, Billing, Bills, Items, Reports, Settings
src/i18n     en / hi / mr (a test keeps them in step)
```
