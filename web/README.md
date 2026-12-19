# TourClicks 2.0 Pure PWA (`web/`)

`web/` contains the standalone, zero-backend Progressive Web App (PWA / WebAPK) source for TourClicks 2.0.0, deployed to [https://ausuba3d.github.io/TourClicks/](https://ausuba3d.github.io/TourClicks/).

## Architecture

- `index.html` — Single-page app shell, views (`Today`, `Calculator`, `Calendar`, `Timeline`, `Leave`, `Reports`, `Settings`), and interactive form preview modals (`PS Form 3971` and official `PS Form 1260`)
- `css/theme.css` — Dual-theme design system (**Carbon & Sky** dark theme + **Postal Cobalt** light theme + print stylesheet)
- `js/core.js` — IndexedDB (`janus-timebook-db`) persistence, USPS hundredths math, Postal Week (Sat–Fri) 40h/56h overtime rollup, scheduled-lunch-aware partial leave calculator, and official USPS Leave Types & Codes resolver
- `js/ps1260-streams.js` — Verbatim official vector PDF streams for the 2-page USPS PS Form 1260 (March 1993)
- `js/pdf.js` — Pure client-side binary PDF 1.4 assembler for audited PS Form 3971 PDFs, official 2-page fillable AcroForm PS Form 1260 PDFs, and multi-page Timecard & Leave Report PDFs
- `js/ocr.js` — On-device WebAssembly screenshot OCR (`Tesseract.js`) with dark-mode contrast enhancement and LiteBlue Virtual Timecard / ePayroll comparison
- `js/app.js` — Main UI controller, live timers, chronological tour ribbon, and backup import/export
- `sw.js` & `manifest.webmanifest` — Network-first offline Service Worker and installable WebAPK manifest
- `build_site.py` / `build_site.mjs` — Deterministic static bundle builders outputting `_site/` with content-hashed Service Worker cache versioning
