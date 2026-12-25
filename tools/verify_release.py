from pathlib import Path
import struct

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'web'
HTML = WEB / 'index.html'
ICON_32 = WEB / 'icons/favicon-32.png'
ICON_180 = WEB / 'icons/apple-touch-icon.png'
ICON_192 = WEB / 'icons/tourclicks-icon.png'
ICON_512 = WEB / 'icons/tourclicks-icon-512.png'
BRAND_ICON = ROOT / 'brand/tourclicks-icon.png'
BRAND_LOGO = ROOT / 'brand/tourclicks-logo.png'

for path in ROOT.rglob('*'):
    if not path.is_file() or '.git' in path.parts or '_site' in path.parts:
        continue
    lower = path.name.lower()
    if lower.endswith(('.jks', '.keystore', '.p12', '.pem', '.apk', '.aab')):
        raise SystemExit(f'Forbidden release/security artifact tracked: {path.relative_to(ROOT)}')

html = HTML.read_text(encoding='utf-8')
for marker in [
    '<h1>TourClicks</h1>',
    'Your tour. Your time.',
    'icons/tourclicks-icon.png',
    'Compare with TourClicks',
    'Small clock variance',
    'Personal offset ET',
    'Screenshot OCR and comparison',
    'Live timers',
    'Upcoming USPS holidays',
    'PS Form 3971',
    'https://github.com/Ausuba3D/TourClicks',
    'https://buymeacoffee.com/Ausuba3D',
    'https://linktr.ee/ausuba3d',
]:
    if marker not in html:
        raise SystemExit(f'Missing required TourClicks PWA marker in web/index.html: {marker}')

for forbidden in [
    'https://github.com/Ausuba3D/Janus',
    'Janus Timebook Dev',
    'JANUS TIMEBOOK REPORT',
]:
    if forbidden in html:
        raise SystemExit(f'Retired user-facing Janus marker remains: {forbidden}')

for icon_path, expected in [
    (ICON_32, (32, 32)),
    (ICON_180, (180, 180)),
    (ICON_192, (192, 192)),
    (ICON_512, (512, 512)),
    (BRAND_ICON, (192, 192)),
]:
    raw = icon_path.read_bytes()
    if raw[:8] != b'\x89PNG\r\n\x1a\n' or raw[12:16] != b'IHDR':
        raise SystemExit(f'{icon_path.name} is not a valid PNG')
    dims = struct.unpack('>II', raw[16:24])
    if dims != expected:
        raise SystemExit(f'Unexpected {icon_path.name} size: {dims}, expected {expected}')

raw_logo = BRAND_LOGO.read_bytes()
if raw_logo[:8] != b'\x89PNG\r\n\x1a\n' or raw_logo[12:16] != b'IHDR':
    raise SystemExit('brand/tourclicks-logo.png is not a valid PNG')

print('TourClicks 2.1.0 Pure PWA source verification passed.')
