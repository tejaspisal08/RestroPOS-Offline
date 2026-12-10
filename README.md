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
- **Tables** (dhabas, restaurants): a running bill per table, kitchen tickets (KOT) with only what's new, move a bill to another table, settle when guests leave. Counter/parcel billing stays available.
- **Reports:** today, yesterday, this month or chosen dates; totals per payment mode; item-wise sales; share the summary on WhatsApp.
- **Backup:** one file with everything, checked for damage and for valid data when restored (the restore screen shows which UPI ID payments will go to), plus a reminder after 3 days without one. Before a restore, the apps save a copy of the current data.

## Get the apps

GitHub builds both apps on every push (Actions → **Build apps** → the run → **Artifacts**):

- **`android-apk`**: install it on the phone. Allow "Install unknown apps" for the app you open it with (Files, WhatsApp, Chrome). Builds from pushes are debug builds for testing; give shops the signed APK from a Release.
- **`windows-installer`**: `RestroPOS-Setup-x.y.z.exe`. It isn't code-signed yet, so Windows SmartScreen shows "Windows protected your PC": click **More info → Run anyway**. On PCs with Smart App Control (like the development laptop) it won't run at all until it's signed.

Pushing a tag such as `v0.2.0` also creates a **GitHub Release** with both files attached, to share with shops.

## Releasing a version

1. Set `"version"` in `package.json` (for example `0.3.0`). The Windows installer and the Android app both take it from there, and Android's version code is derived from it.
2. Write `docs/releases/v0.3.0.md`: what's new, in words shop owners understand. It becomes the Release page.
3. Commit to `main`, then tag and push:
   ```bash
   git tag -a v0.3.0 -m "RestroPOS Offline 0.3.0"
   git push origin main v0.3.0
   ```
4. GitHub builds both apps and publishes the Release with the APK, the installer, `SHA256SUMS.txt` and a build-provenance attestation (GitHub only provides those for public repositories; on a private one the Release is published without it). The tag must point at a commit on `main`: otherwise neither the signed APK nor the Release is built.

### Android release key (once)

Release APKs are signed with one key that never changes: Android only installs an update over the previous version when the key is the same, and a different key means uninstalling, which erases the shop's data. Create it once, keep the `.jks` file and its passwords somewhere safe (not in this repository), and add four repository secrets (Settings → Secrets and variables → Actions):

```bash
keytool -genkeypair -v -keystore restropos-release.jks -alias restropos -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 restropos-release.jks   # PowerShell: [Convert]::ToBase64String([IO.File]::ReadAllBytes("restropos-release.jks"))
```

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | the base64 text from the second command |
| `ANDROID_KEYSTORE_PASSWORD` | the keystore password |
| `ANDROID_KEY_ALIAS` | `restropos` |
| `ANDROID_KEY_PASSWORD` | the key password |

A tag build fails with a clear message if these are missing. Phones that have an older APK (signed with a throwaway debug key) need one uninstall to move to the release key: **save a backup first** and restore it after installing.

## Printing

| Device | Printers |
|---|---|
| Android app | **Bluetooth** thermal printers (pair in the phone's Bluetooth settings first), **Wi-Fi/LAN** thermal printers (IP address, port 9100) |
| Windows app | Any printer installed in Windows (**USB** thermal with its driver, Wi-Fi, office), printed silently; **Wi-Fi/LAN** thermal printers |
| Browser | The print dialog |

Every device can also send the bill on **WhatsApp or SMS**. Choose and test the printer in **Settings → Printer**; the choice is per device.

Bluetooth and network printers get **ESC/POS** commands (`src/core/escpos.ts`). Thermal printers can't print Devanagari or "₹", so printed bills are in English with "Rs."

## Backups in the apps

The Android and Windows apps save a copy every day to **Documents/RestroPOS Backups** (the newest 30 are kept). That covers a cleared app or a bad restore, but not a lost or broken device, so the owner should still use **Save backup** (on Android it opens the share sheet: WhatsApp to self, Drive…).

## Run it (development)

```bash
npm install
npm run dev            # browser: http://localhost:5180
npm test               # billing rules, database, receipts, ESC/POS, translations
npm run lint
npm run build          # dist/ — installable PWA, works offline after the first load
npm run app:windows    # Windows app (Electron) on the built files
npm run dist:windows   # Windows installer -> release/
npm run android:sync   # copy the build into android/ (open it in Android Studio to run on a phone)
```

Building the APK on a PC needs Android Studio (JDK 21 + Android SDK). The CI build needs neither.

On this Windows laptop, Smart App Control blocks newly released native build tools. `package.json` therefore pins `vite`, `rollup` and `esbuild` (`overrides`) to versions Windows already trusts. Keep them pinned unless a newer version is known to run.

## Roadmap

| Phase | What |
|---|---|
| 1 ✅ | Core billing in the browser |
| 2 ✅ | **Android app** (Capacitor) and **Windows app** (Electron). Direct printing to **Bluetooth**, **USB** and **network** thermal printers. Automatic daily backups to a folder. |
| 3 | Shop types: **cake orders** (advance, delivery date, message on cake), **udhaar ledger** (balances, payments, reminders), simple stock. *(Tables with running bills and KOT: done.)* |
| 4 | Licence keys for selling the app; several devices sharing one shop over local Wi-Fi |

## Layout

```
src/core     money, GST, bill numbers, receipts, UPI. Pure functions, tested.
src/db       on-device database (Dexie): bills, backup, reports, starter menus
src/print    print dialog, WhatsApp/SMS links
src/platform one API over browser / Android / Windows: printing, links, backups
electron/    Windows app (main.cjs, preload.cjs)
android/     Android app (Capacitor); DevicePlugin.java = Bluetooth/network printing, links
src/pages    Setup, Billing, Bills, Items, Reports, Settings
src/i18n     en / hi / mr (a test keeps them in step)
```
