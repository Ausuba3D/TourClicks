<p align="center">
  <img src="brand/tourclicks-logo.png" alt="TourClicks — Your tour. Your time." width="680" />
</p>

<h1 align="center">TourClicks</h1>

<p align="center">
  <b>Local-First USPS Timecard, Leave, FMLA, Fillable Forms &amp; Payroll Verification PWA</b>
</p>

<p align="center">
  <a href="https://ausuba3d.github.io/TourClicks/"><img src="https://img.shields.io/badge/Launch_App-TourClicks_PWA-2563EB?style=for-the-badge&logo=pwa&logoColor=white" alt="Launch TourClicks PWA" /></a>
  <a href="https://github.com/Ausuba3D/TourClicks/actions/workflows/verify-web.yml"><img src="https://img.shields.io/github/actions/workflow/status/Ausuba3D/TourClicks/verify-web.yml?branch=main&style=for-the-badge&label=PWA%20Build" alt="PWA Build Status" /></a>
  <img src="https://img.shields.io/badge/Version-2.3.1-0EA5E9?style=for-the-badge" alt="Version 2.3.1" />
  <img src="https://img.shields.io/badge/Privacy-100%25_Local--First-059669?style=for-the-badge" alt="100% Local-First" />
</p>

<p align="center">
  <a href="https://ausuba3d.github.io/TourClicks/"><b>Live App</b></a> ·
  <a href="https://ausuba3d.github.io/TourClicks/wiki/"><b>App Wiki</b></a> ·
  <a href="#quick-install"><b>Quick Install</b></a> ·
  <a href="#core-capabilities"><b>Capabilities</b></a> ·
  <a href="#tutorials--user-guides"><b>User Guides</b></a> ·
  <a href="#privacy--data-ownership"><b>Privacy</b></a> ·
  <a href="#local-development"><b>Development</b></a>
</p>

---

**TourClicks** is a privacy-first, offline-capable Progressive Web App (**PWA / WebAPK**) engineered for United States Postal Service employees to maintain accurate personal records of daily clock rings, USPS hundredths, weekly overtime thresholds, leave balances, FMLA cases, workplace documentation, and official postal forms — **100% locally on your own device** with zero accounts, zero cloud servers, and zero telemetry.

> **Independence Notice:** TourClicks is an independent project by **Ausuba3D**. It is not affiliated with, sponsored by, or endorsed by the United States Postal Service (USPS) or any labor union.

<p align="center">
  <img src="brand/tourclicks-demo.gif" alt="TourClicks animated feature demo" width="300" />
</p>

---

## Quick Install

Open **[https://ausuba3d.github.io/TourClicks/](https://ausuba3d.github.io/TourClicks/)** on your device and install for full-screen offline operation:

| Platform | Browser | Installation Steps |
| :--- | :--- | :--- |
| **Android (WebAPK)** | Chrome / Edge | Tap **Install App** on the banner (or tap **`⋮` → Install app**) to install a standalone offline Android WebAPK. |
| **iPhone & iPad** | Safari | Tap **Share** (`↑`) → **Add to Home Screen** → **Add**, then launch TourClicks from your Home Screen icon. |
| **Desktop** | Chrome / Edge | Click the **Install TourClicks** icon in the right side of the address bar for a standalone desktop window. |

*Legacy standalone Android package (`v1.0.2`): [GitHub Releases](https://github.com/Ausuba3D/TourClicks/releases/tag/v1.0.2-android). Existing v1.0.x Android users can migrate 100% of their records into the v2.x PWA via **Settings ⚙ → Export / Import JSON backup**.*

---

## Core Capabilities

### 1. Action-First Daily Timecard, Simple/Full Mode & Smart Lunch Countdown
- **Simple & Full UI Modes + `USPS 100s | AM/PM` Switch & Compact Header Menu:** Defaults to a clean **Simple** interface with a compact top-bar mode badge, collapsible quick-actions menu (`⚙` Settings, `ⓘ` About, `☀/🌙` Theme, `☕` Support), a large centered **Stamp** button, and **USPS decimal hundredths (`0.01 hr = 36s`)** primary inputs (plus a 1-tap `AM/PM` toggle or **Full** dual-input mode).
- **Postal Week `40h` OT, `56h` Penalty OT, 2nd NS Day & `60h / 2.5×` Tracker:** Live Saturday–Friday postal workweek rollup tracking straight time, paid holiday/leave credit toward `40h` (`ELM 434.131`), daily/weekly OT, Penalty OT (including 2nd NS day `2.0×` per `Art. 8.4.E` and automatic `NPMHU` Mail Handler no-POT exclusion per `ELM Exh. 434.141c`), `Art. 8.4.G` `2.5×` (`>12h/day` or `>60h/week`, active even in December), night differential (`18:00–06:00`), and City Carrier auto-30m lunch (`ELM 432.33`) with 1-tap `093 No-Lunch`.
- **City Carrier, T-6 Technician, CCA & PTF Craft Profiles:** Profile-gated 6-week color-coded rotating SDO calendar (plus fixed-SDO station & rotating Clerk/T-7 support), T-6 5-route swing mapping with per-date overrides, contextual `PS Form 3996`, `Bump / Pivot`, and `PS Form 1571` quick-logs with signed-copy photos, CCA/PTF live `12-Hour Limit` monitor (`ELM 432.32`), Posted Schedule Proofs, and CCA 360-day term & 5-day Break-in-Service countdown (`BIS`).
- **Chronological Tour Ribbon & Smart Lunch Countdown:** Visual day-composition timeline with a 6-hour lunch marker plus a timestamp-backed **Lunch Countdown** featuring `30 min`, `60 min`, and **`Custom`** minutes (silently defaulting to your adjusted minutes when arriving late) alongside your exact target **`IL`** ring time in both `100s` and `AM/PM`.
- **Optional Live Retirement Countdown:** Ticks live (`Years · Months · Days · HH:MM:SS`) alongside **USPS Pay Periods (`PP`) remaining** and **Scheduled Workdays remaining** (automatically excluding regular `N/S` days and USPS holidays), pinnable to the bottom or top of `Today`.
- **Tour 1, Cross-Midnight Support & 1-Tap Tour Presets:** Quick **Tour 2 / Carrier / Tour 3 / Tour 1** schedule presets and `N/S` day pills, sticky open-tour lock across midnight, automatic USPS Tour 1 Service-Day targeting (majority-hours rule), and automatic per-row `MMDD` midnight rollover on PS Form 1260.

### 2. Streamlined USPS Calculators
- **Compact 2-Way Hundredths ⇄ Clock Converter:** Instant side-by-side conversion (`0.01 hr = 36 sec`, `0.10 hr = 6 min`).
- **Auto-Loaded Late, Lunch & Personal Offset `ET` Calculator:** Automatically loads `Today`'s rings to display your **Personal offset ET** and **Adjusted USPS punch** immediately, with a collapsible **"Plan early leave or edit times"** drawer for what-if planning.
- **Partial-Leave Interval Calculator:** Computes net leave hours with automatic scheduled-lunch deduction and 1-tap transfer to **Leave & PS Form 3971**.

### 3. Official Fillable Forms — 100% Client-Side PDF Generation
- **Official PS Form 1260 (*March 1993 Nontransactor Card*):** Launch directly from **Today** or any **Calendar** day cell. Pre-populates rings (`BT`, `OL`, `IL`, `ET`, plus optional `MV` moves), `DES/ACT`, `Pay Loc.`, and `Route`, renders a live visual card preview, and exports an authentic **2-page vector AcroForm interactive fillable PDF** (including the official Reverse Time Conversion Table) without altering saved daily records.
- **Audited PS Form 3971 (*Request for or Notification of Absence*):** Live-previewed 2-page PDF generator with split `From/Thru Date` & `Hour` columns, scheduled-lunch-aware partial/full-day leave math, manual per-day hour overrides, regular `N/S Day` auto-fill, optional EIN masking, and official USPS Leave Types & Timecard/Timeclock codes (`55`, `56`, `56-07/08`, `59/60`, `84`, `28`, `71`, `67`, `86`, etc.).

### 4. Leave Balances, Holidays, FMLA Cases & Postal Calendar
- **Schedule-Aware USPS Holidays & Designated Holidays (`ELM 434.411`):** Automatically shifts Designated Holidays based on your weekly `N/S` days, registers Paid Holiday Leave (**Code `58`**) toward your `40h` paid postal week (`ELM 434.131`) without deducting `AL`/`SL`, tracks Holiday-Worked Pay (**Code `57`**), and supports 1-tap **Holiday-to-Annual-Leave Exchange (`Code 28 / 106`)** with instant **PS Form 3971** generation from the **Today** holiday banner.
- **Verified ePayroll Checkpoint, Multi-Year Leave Rollover (`ELM 512.12`) & Wounded Warrior Leave (`MI EL-510`):** Deterministic multi-year USPS Leave Year rollover across `26`/`27`-PP calendars (`4/6/8h` Career tiers, `520h/440h/640h` carryover caps, `80h` LWOP accrual reduction exempting Military `44` & OWCP `49`, LCD `3-yr/15-yr` step-ups, Part-Time Career, and Noncareer `1h/20h` + 360-day Break-in-Service), opt-in **Wounded Warrior Leave** (`104h/yr`, `0h` carryover, PS Form 5980 reminder), and a **Sync / Check with ePayroll** Discrepancy Detective with 1-tap unlogged workday detection and Timeline dispute logging.
- **FMLA Case & Renewal Alerts:** Monitors case expiration windows, reference numbers, and cumulative FMLA hours per case.
- **Postal Pay-Period Calendar:** Alternating 14-day pay-period shading, `PP` start Saturdays, biweekly paydays (`PAY`), official & designated holidays (`H` / `DH` / `NS·H`), `NS` days, and dot indicators.

### 5. Timeline Documentation, Reports & On-Device LiteBlue OCR
- **Timestamped Workplace Timeline & Offline Voice Memos:** Record work notes, instructions received, equipment issues, safety observations, locally compressed photos, and offline personal voice memos (`24 kbps` Opus/MP4 + optional Speech-to-Text dictation).
- **Privacy-Aware PDF & CSV Reports:** Export multi-page styled PDFs or CSV spreadsheets in **Private** (full profile), **Union / Steward** (masked EIN), or **Shareable** (EIN omitted) mode.
- **On-Device WebAssembly OCR Comparison:** Crop LiteBlue **Virtual Timecard** or **ePayroll** screenshots and run private in-browser OCR (`Tesseract.js` with dark-mode contrast enhancement) to flag payroll discrepancies while classifying `≤ 90s` phone-vs-clock differences as a **Small clock variance**.

### 6. Dual-Theme Design System
- Instant top-bar toggle between **Carbon & Sky** (Dark) and **Postal Cobalt** (Light), paired with a dedicated light-paper print stylesheet.

---

## Tutorials & User Guides

Step-by-step illustrated guides are available in [`docs/tutorials/`](docs/tutorials/) in both print-ready PDF and editable Word formats:

| Guide | Purpose | Formats |
| :--- | :--- | :--- |
| **Setup & First Use Guide** | Configure your Sat–Fri schedule, pay-period anchor, ePayroll leave baselines, FMLA cases, and first JSON backup. | [PDF](docs/tutorials/TourClicks-Setup-and-First-Use-Guide.pdf) · [DOCX](docs/tutorials/TourClicks-Setup-and-First-Use-Guide.docx) |
| **Daily Use Guide** | Daily `BT/OL/IL/ET` workflow, Calculators, Timeline notes, Leave/3971, Reports, OCR comparison, and backup checks. | [PDF](docs/tutorials/TourClicks-Daily-Use-Guide.pdf) · [DOCX](docs/tutorials/TourClicks-Daily-Use-Guide.docx) |

---

## Privacy & Data Ownership

- **Zero Cloud / Zero Tracking:** TourClicks has no backend server, user login, analytics script, or external data transmission. All records, photos, and comparisons remain inside your browser's local `IndexedDB` database (`janus-timebook-db`).
- **Regular Backups Recommended:** Because browser and device storage is strictly local, export a JSON backup regularly via **Settings ⚙ → Data, backup & migration** (*Download JSON backup* or *Share backup to Cloud / Files*) and store copies safely.

---

## Repository Structure & Local Development

```text
TourClicks/
├── brand/                  # Official TourClicks logo wordmark & app icon assets
├── docs/tutorials/         # PDF and editable DOCX user guides
├── tools/verify_release.py # Automated release, branding & security verification
└── web/                    # TourClicks 2.3 Pure PWA source & GitHub Pages Wiki
    ├── index.html          # App shell, views & PS Form 3971 / 1260 modals
    ├── manifest.webmanifest# Installable WebAPK & PWA manifest
    ├── sw.js               # Offline Service Worker & WASM OCR runtime cache
    ├── css/theme.css       # Carbon & Sky (Dark) + Postal Cobalt (Light) styles
    ├── js/                 # Modular core, PDF/AcroForm generators, Web OCR & UI
    ├── build_site.mjs      # Node static bundle builder -> _site/
    └── serve.mjs           # Zero-dependency local preview server
```

### Build & Preview Locally

Requirements: **Node.js 18+** (and optional **Python 3.10+** for release verification).

```bash
# 1. Verify source markers, icon dimensions & security rules
python tools/verify_release.py

# 2. Build deterministic production PWA bundle into _site/
node web/build_site.mjs

# 3. Preview locally at http://127.0.0.1:4173
node web/serve.mjs
```

---

## Support & Contact

- **Live App:** [https://ausuba3d.github.io/TourClicks/](https://ausuba3d.github.io/TourClicks/)
- **Support Email:** [Ausuba3D@gmail.com](mailto:Ausuba3D@gmail.com) *(Do not send EINs, medical records, or unredacted sensitive documents)*
- **Links & Updates:** [linktr.ee/ausuba3d](https://linktr.ee/ausuba3d)
- **Support Development:** [buymeacoffee.com/Ausuba3D](https://buymeacoffee.com/Ausuba3D)

## Security & License

- Please review [`SECURITY.md`](SECURITY.md) before reporting vulnerabilities or opening issues.
- Copyright © 2026 **Ausuba3D**. All rights reserved. See [`LICENSE`](LICENSE) for terms.
