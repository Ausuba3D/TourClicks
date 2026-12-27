import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const WEB = path.join(ROOT, 'web');
const OUT = path.join(ROOT, '_site');

const REQUIRED = [
  'index.html',
  'google494879c3fad4dd59.html',
  'robots.txt',
  'sitemap.xml',
  'llms.txt',
  'manifest.webmanifest',
  'wiki/wiki.css',
  'wiki/index.html',
  'wiki/usps-time-converter.html',
  'wiki/usps-employee-log-app.html',
  'wiki/hundredths-and-tours.html',
  'wiki/overtime-and-postal-week.html',
  'wiki/city-carriers-t6-cca-ptf.html',
  'wiki/holidays-and-code-28.html',
  'wiki/leave-rollover-epayroll-wwl.html',
  'wiki/ps-form-1260-and-3971.html',
  'wiki/ocr-voice-memos-and-steward-reports.html',
  'wiki/terms-and-privacy.html',
  'sw.js',
  'css/theme.css',
  'js/core.js',
  'js/ps1260-streams.js',
  'js/pdf.js',
  'js/ocr.js',
  'js/app.js',
  'assets/ps3971-template.webp',
  'assets/tourclicks-logo.png',
  'icons/favicon-32.png',
  'icons/apple-touch-icon.png',
  'icons/tourclicks-icon.png',
  'icons/tourclicks-icon-512.png'
];

for (const rel of REQUIRED) {
  const full = path.join(WEB, rel);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing required PWA source file: web/${rel}`);
  }
}

if (fs.existsSync(OUT)) {
  fs.rmSync(OUT, { recursive: true, force: true });
}

const hash = crypto.createHash('sha256');
for (const rel of REQUIRED) {
  const src = path.join(WEB, rel);
  const dst = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  const bytes = fs.readFileSync(src);
  hash.update(rel);
  hash.update(bytes);
  fs.writeFileSync(dst, bytes);
}

const sha256 = hash.digest('hex');
const cacheName = `tourclicks-pwa-v2.3.1-${sha256.slice(0, 10)}`;
let swText = fs.readFileSync(path.join(OUT, 'sw.js'), 'utf8');
swText = swText.replace(/const CACHE_NAME = ['"][^'"]+['"];/, `const CACHE_NAME = '${cacheName}';`);
fs.writeFileSync(path.join(OUT, 'sw.js'), swText, 'utf8');

const buildInfo = {
  web_version: '2.3.1',
  architecture: 'pure-pwa-webapk',
  cache_name: cacheName,
  bundle_sha256: sha256,
  themes: ['dark (Carbon & Sky)', 'light (Postal Cobalt)'],
  features: [
    'Simple & Full UI density modes with USPS 100s default punch grid & collapsible header menu',
    'Smart Lunch Countdown (30m, 60m, custom minutes & Target IL ring time)',
    'Compact 2-way converter + auto-populated Personal Offset ET calculator',
    'Postal Week (Sat-Fri) 40h OT / 56h Penalty OT & ELM Designated Holiday engine',
    'Code 58 Paid Holiday Leave, Code 57 Holiday Work & Code 28/106 AL Exchange',
    'Verified ePayroll Checkpoint, Discrepancy Detective, Auto Leave Rollover & Wounded Warrior Leave',
    'Optional live Retirement Countdown (Y/M/D/H/M/S, Pay Periods & Scheduled Workdays)',
    'City Carrier, T-6 5-route swing, CCA/PTF 12h & 360-day term, 093 No-Lunch, and offline Timeline Voice Memos',
    'Built-in GitHub Pages App Wiki (/wiki/) and AI discovery (/llms.txt + FAQPage JSON-LD)',
    'Pure-JS PS Form 1260 AcroForm & PS Form 3971 PDF generators + On-device WebAssembly OCR'
  ]
};

fs.writeFileSync(path.join(OUT, 'build-info.json'), JSON.stringify(buildInfo, null, 2) + '\n', 'utf8');
console.log(JSON.stringify(buildInfo, null, 2));
