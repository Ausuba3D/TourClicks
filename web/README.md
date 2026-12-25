# TourClicks 2.3 Pure PWA (`web/`)

`web/` contains the standalone, zero-backend Progressive Web App (**PWA / WebAPK**) source, built-in **App Wiki** (`wiki/`), and AI discovery metadata (`llms.txt`) for **TourClicks 2.3.0**, deployed via GitHub Pages to **[https://ausuba3d.github.io/TourClicks/](https://ausuba3d.github.io/TourClicks/)**.

## Module Overview

| Path | Description |
| :--- | :--- |
| `index.html` | Single-page application shell, `Simple / Full` UI mode & `100s / AM-PM` punch switch, focused sub-tab views (`Today`, `Calculator`, `Calendar`, `Timeline`, `Leave`, `Reports`, `Settings`), and interactive form modals (`PS Form 3971` & `PS Form 1260`). |
| `manifest.webmanifest` | Installable WebAPK & PWA manifest (`32×32`, `180×180`, `192×192`, `512×512` `any` + `maskable` icons and app shortcuts). |
| `sw.js` | Network-first offline Service Worker with content-hashed app-shell versioning and runtime caching for WebAssembly OCR assets. |
| `css/theme.css` | Dual-theme design system (**Carbon & Sky** Dark + **Postal Cobalt** Light), dynamic content-sized pills, and light-paper `@media print` stylesheet. |
| `js/core.js` | `IndexedDB` (`janus-timebook-db`, Schema v8) persistence, clock ↔ USPS hundredths math, Postal Week (Sat–Fri) 40h/56h overtime engine, `ELM 434.411` Designated Holidays (`Code 58 / 57 / 28 / 106`), deterministic `ELM 512.12` multi-year Leave Rollover, Wounded Warrior Leave (`MI EL-510`), ePayroll Checkpoint & Discrepancy Detective, split `Grade/Level` + `Step` profile formatter, and memoized Retirement Countdown engine. |
| `js/ps1260-streams.js` | Official vector PDF streams for the 2-page USPS **PS Form 1260** (*March 1993 Nontransactor Card*). |
| `js/pdf.js` | Pure client-side binary PDF 1.4 assembler for audited **PS Form 3971** PDFs, 2-page interactive AcroForm **PS Form 1260** PDFs, and multi-page Timecard, Holiday & Leave Report PDFs. |
| `js/ocr.js` | On-device WebAssembly screenshot OCR (`Tesseract.js`) with dark-mode contrast enhancement and LiteBlue Virtual Timecard / ePayroll comparison (`≤ 90s` Small clock variance + Holiday `58/28/57` matching). |
| `js/app.js` | Main UI controller, Smart Lunch Countdown (`30m / 60m / Custom` + target `IL` ring), live Retirement Countdown, ePayroll Checkpoint & Discrepancy Detective, chronological tour ribbon, 1-tap Tour presets, About TourClicks diagnostics, and JSON backup export/share/import. |
| `assets/` & `icons/` | Official PS Form 3971 template, TourClicks horizontal wordmark banner (`tourclicks-logo.png`), and multi-resolution app icons. |
| `build_site.mjs` / `build_site.py` | Deterministic static bundle builders outputting `_site/` with SHA-256 cache-busted Service Worker versioning. |
| `serve.mjs` | Zero-dependency local HTTP preview server (`http://127.0.0.1:4173`). |
