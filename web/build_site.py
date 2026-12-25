from __future__ import annotations

import hashlib
import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'web'
OUT = ROOT / '_site'

REQUIRED = [
    'index.html',
    'google494879c3fad4dd59.html',
    'robots.txt',
    'sitemap.xml',
    'manifest.webmanifest',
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
    'icons/tourclicks-icon-512.png',
]

for rel in REQUIRED:
    if not (WEB / rel).is_file():
        raise SystemExit(f'Missing required PWA source file: web/{rel}')

if OUT.exists():
    shutil.rmtree(OUT)

digest = hashlib.sha256()
for rel in REQUIRED:
    src = WEB / rel
    dst = OUT / rel
    dst.parent.mkdir(parents=True, exist_ok=True)
    data = src.read_bytes()
    digest.update(rel.encode('utf-8'))
    digest.update(data)
    dst.write_bytes(data)

sha256 = digest.hexdigest()
cache_name = f'tourclicks-pwa-v2.1.0-{sha256[:10]}'
sw_path = OUT / 'sw.js'
sw_text = sw_path.read_text(encoding='utf-8')
sw_text = re.sub(r"const CACHE_NAME = ['\"][^'\"]+['\"];", f"const CACHE_NAME = '{cache_name}';", sw_text, count=1)
sw_path.write_text(sw_text, encoding='utf-8')

build_info = {
    'web_version': '2.1.0',
    'architecture': 'pure-pwa-webapk',
    'cache_name': cache_name,
    'bundle_sha256': sha256,
}
(OUT / 'build-info.json').write_text(json.dumps(build_info, indent=2) + '\n', encoding='utf-8')
print(json.dumps(build_info, indent=2))
