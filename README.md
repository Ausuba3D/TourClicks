# TourClicks

<p align="center">
  <img src="brand/tourclicks-logo.png" alt="TourClicks - Your tour. Your time." width="720">
</p>

TourClicks is a local-first Progressive Web App (PWA / WebAPK) and Android companion for personal USPS time, leave, FMLA, PS Form 3971 & PS Form 1260 generation, timeline documentation, payroll review, and LiteBlue clock-ring OCR comparison.

It is an independent Ausuba3D project. TourClicks is not affiliated with or endorsed by the United States Postal Service or any labor union.

## Live App & Releases

- **Live Hosted PWA / WebAPK (v2.0.0):** [https://ausuba3d.github.io/TourClicks/](https://ausuba3d.github.io/TourClicks/)
  - **Android (Chrome / Edge):** Tap **Install App** (or Menu `⋮` → **Install app**) to install as a full-screen offline Android WebAPK.
  - **iPhone / iPad (Safari):** Tap **Share** → **Add to Home Screen**.
  - **Desktop (Chrome / Edge):** Click the install icon in the address bar.
- **Legacy Android APK:** [TourClicks 1.0.2 - Android APK](https://github.com/Ausuba3D/TourClicks/releases/tag/v1.0.2-android) (`com.ausuba3d.tourclicks`)

## TourClicks 2.0.0 Pure PWA Highlights

- **Action-First Today Screen:** BT, OL, IL, and ET punch cards with simultaneous regular clock & USPS hundredths inputs, one-tap hero ring stamping, chronological tour ribbon, live timers, and Postal Week (Sat–Fri) 40h OT / 56h Penalty OT progress tracker
- **Dedicated Calculator Tab (Next to Today):** Instant clock ↔ USPS hundredths converters, late/lunch/personal makeup calculator, and partial-leave interval calculator with dual `hr min` + USPS hundredths (`0.01 hr = 36s`) readouts
- **Official Fillable PS Form 1260 (March 1993) PDF:** Generate, preview, edit, and download the authentic 2-page vector USPS PS Form 1260 (`NONTRANSACTOR CARD` + Reverse Time Conversion Table) with interactive AcroForm comb fields from Today or Calendar without altering saved records
- **Audited PS Form 3971 PDF Generator & Leave Engine:** Scheduled-lunch-aware full & partial leave calculations, per-row manual hours overrides, official USPS Leave Types & Codes (`55`, `56`, `56-07`, `56-08`, `59/60`, `84`, `28`, `71`, etc.), FMLA case tracking, and live-previewed 2-page PS Form 3971 PDF export
- **Timeline & Photo Evidence:** Live current `HH:MM` clock picker paired interchangeably with USPS hundredths (`100s`), manual-hold lock with one-tap `Now` reset, date strip navigation, and local photo compression
- **100% Client-Side Reports & On-Device Web OCR:** Multi-page styled Timecard & Leave PDF export, CSV export, and private in-browser WebAssembly OCR (`Tesseract.js`) for LiteBlue Virtual Timecard / ePayroll screenshot comparison (including 90s Small clock variance classification)
- **Dual Theme Design System:** **Carbon & Sky** (Dark) and **Postal Cobalt** (Light) with clean print styling
- **100% Local-First & Backward Compatible:** Uses IndexedDB (`janus-timebook-db`) with full JSON backup export/import compatibility across TourClicks 1.0.x Android and 2.0.0 PWA

## Tutorials and user guides

- [Setup and First Use Guide (PDF)](docs/tutorials/TourClicks-Setup-and-First-Use-Guide.pdf)
- [Daily Use Guide (PDF)](docs/tutorials/TourClicks-Daily-Use-Guide.pdf)
- [Tutorial folder and editable Word versions](docs/tutorials/)
- [Open the hosted TourClicks PWA](https://ausuba3d.github.io/TourClicks/)

## Privacy and data

TourClicks is 100% local-first. Records stay in IndexedDB on the device/browser where they are created—no account, cloud database, or telemetry.

Export JSON backups regularly from **Settings ⚙ → Data, backup & migration**, especially before clearing browser data or moving records between devices.

## Local PWA Development & Build

```bash
# Build production static bundle into _site/
node web/build_site.mjs
# (or: python3 web/build_site.py)

# Serve _site/ locally on http://127.0.0.1:4173
node web/serve.mjs
```

## Support

- Email: Ausuba3D@gmail.com
- Buy Me a Coffee: https://buymeacoffee.com/Ausuba3D
- GitHub: https://github.com/Ausuba3D/TourClicks
- Linktree: https://linktr.ee/ausuba3d

## Security

Do not commit keystores, private keys, employee records, screenshots containing personal information, or exported TourClicks backups. See `SECURITY.md`.

## Source license

Copyright 2026 Ausuba3D. All rights reserved. See `LICENSE`.
