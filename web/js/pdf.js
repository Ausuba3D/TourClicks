/* ==========================================================================
   TourClicks 2.0 — Pure-JS Binary PDF 1.4 Engine (Uint8Array)
   1. PS Form 3971 Audited Live Canvas Preview + Vector-Over-Template PDF
   2. PS Form 1260 (Nontransactor Card) Live Preview + True AcroForm Fillable PDF
   3. Multi-Page Styled Timecard, Weekly 40h/56h & Payroll Report PDF
   ========================================================================== */
'use strict';

const PS3971_PAGE_W = 612;
const PS3971_PAGE_H = 792;
let cached3971Image = null;

function pdfSafeText(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Byte-accurate binary PDF 1.4 assembler supporting multiple pages, Type1 fonts,
 * AcroForm interactive widgets, vector graphics, and DCTDecode (JPEG) XObjects.
 */
class BinaryPdfAssembler {
  constructor() {
    this.encoder = new TextEncoder();
    this.objects = [null]; // 1-indexed PDF object table
  }

  addObject(body) {
    const id = this.objects.length;
    this.objects.push(body);
    return id;
  }

  setObject(id, body) {
    this.objects[id] = body;
  }

  toBytes(body) {
    if (body instanceof Uint8Array) return body;
    if (typeof body === 'string') return this.encoder.encode(body);
    if (Array.isArray(body)) {
      const parts = body.map(p => this.toBytes(p));
      const len = parts.reduce((s, p) => s + p.length, 0);
      const out = new Uint8Array(len);
      let offset = 0;
      for (const p of parts) {
        out.set(p, offset);
        offset += p.length;
      }
      return out;
    }
    return new Uint8Array(0);
  }

  build(catalogId) {
    const chunks = [];
    const offsets = [0];
    let bytePos = 0;

    const push = part => {
      const bytes = this.toBytes(part);
      chunks.push(bytes);
      bytePos += bytes.length;
    };

    push(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x34, 0x0A, 0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));

    for (let id = 1; id < this.objects.length; id++) {
      offsets[id] = bytePos;
      push(`${id} 0 obj\n`);
      push(this.objects[id]);
      push(`\nendobj\n`);
    }

    const xrefOffset = bytePos;
    push(`xref\n0 ${this.objects.length}\n`);
    push(`0000000000 65535 f \n`);
    for (let id = 1; id < this.objects.length; id++) {
      push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
    }
    push(`trailer\n<< /Size ${this.objects.length} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

    return this.toBytes(chunks);
  }
}

/**
 * Adds an interactive AcroForm text widget (/FT /Tx) with both /V value AND a clean
 * /AP /N Form XObject appearance stream so all viewers display & edit without ghost text.
 */
function addPdfTextField(pdf, {
  pageId, fontId, fontName = 'F1', name, x, y, w, h,
  value = '', fontSize = 8.5, multiline = false, alignCenter = false, combSlots = 0
}) {
  const rawVal = String(value ?? '');
  const safeVal = combSlots > 0 ? rawVal.slice(0, combSlots) : rawVal;
  const safeName = pdfSafeText(name);
  const encodedVal = pdfSafeText(safeVal);

  const apOps = ['q', '/Tx BMC'];
  if (safeVal.trim()) {
    apOps.push('0.03 0.06 0.14 rg');
    if (combSlots > 0) {
      const slotW = w / combSlots;
      const ty = Math.max(2.5, (h - fontSize) / 2 + 1.0);
      for (let i = 0; i < safeVal.length && i < combSlots; i++) {
        const ch = safeVal[i];
        if (!ch || ch === ' ') continue;
        const cx = i * slotW + (slotW - fontSize * 0.56) / 2;
        apOps.push(`BT /${fontName} ${fontSize.toFixed(1)} Tf 1 0 0 1 ${cx.toFixed(2)} ${ty.toFixed(2)} Tm (${pdfSafeText(ch)}) Tj ET`);
      }
    } else if (multiline) {
      const lines = wrapTextLines(safeVal, Math.max(18, Math.floor(w / (fontSize * 0.52))), 3);
      let lineY = h - fontSize - 3;
      for (const ln of lines) {
        apOps.push(`BT /${fontName} ${fontSize.toFixed(1)} Tf 1 0 0 1 3 ${Math.max(2, lineY).toFixed(1)} Tm (${pdfSafeText(ln)}) Tj ET`);
        lineY -= (fontSize + 2.2);
      }
    } else {
      const approxTextW = safeVal.length * fontSize * 0.52;
      const tx = alignCenter ? Math.max(2, (w - approxTextW) / 2) : 2.5;
      const ty = Math.max(2.2, (h - fontSize) / 2 + 1.0);
      apOps.push(`BT /${fontName} ${fontSize.toFixed(1)} Tf 1 0 0 1 ${tx.toFixed(1)} ${ty.toFixed(1)} Tm (${encodedVal}) Tj ET`);
    }
  }
  apOps.push('EMC', 'Q');
  const apBytes = new TextEncoder().encode(apOps.join('\n'));

  const apId = pdf.addObject([
    `<< /Type /XObject /Subtype /Form /FormType 1 /BBox [0 0 ${w.toFixed(2)} ${h.toFixed(2)}] /Resources << /Font << /${fontName} ${fontId} 0 R >> >> /Length ${apBytes.length} >>\nstream\n`,
    apBytes,
    '\nendstream'
  ]);

  // Comb = DoNotScroll (8388608) | Comb (16777216) = 25165824
  const ff = combSlots > 0 ? `/Ff 25165824 /MaxLen ${combSlots} ` : (multiline ? '/Ff 4096 ' : '');
  const quadding = alignCenter ? '/Q 1 ' : '/Q 0 ';
  return pdf.addObject(
    `<< /Type /Annot /Subtype /Widget /FT /Tx /Parent ${pageId} 0 R /P ${pageId} 0 R ` +
    `/Rect [${x.toFixed(2)} ${y.toFixed(2)} ${(x + w).toFixed(2)} ${(y + h).toFixed(2)}] ` +
    `/T (${safeName}) /V (${encodedVal}) /DV (${encodedVal}) ` +
    `/DA (/${fontName} ${fontSize.toFixed(1)} Tf 0.03 0.06 0.14 rg) ` +
    `${ff}${quadding}/F 4 /AP << /N ${apId} 0 R >> >>`
  );
}

/* ==================== 1. PS FORM 3971 ENGINE (AUDITED) ==================== */

function loadPs3971TemplateImage() {
  if (cached3971Image && cached3971Image.complete && cached3971Image.naturalWidth > 0) {
    return Promise.resolve(cached3971Image);
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      cached3971Image = img;
      resolve(img);
    };
    img.onerror = () => reject(new Error('Could not load PS Form 3971 template image.'));
    img.src = 'assets/ps3971-template.webp';
  });
}

function labelFor3971Charge(charge) {
  switch (charge) {
    case 'admin': return 'Other Paid Leave (Code 86)';
    case 'wounded-warrior': return 'Wounded Warrior (Code 86)';
    case 'military': return 'Military Leave (Code 67)';
    case 'union-lwop': return 'Union Official LWOP (84)';
    case 'court-duty': return 'Court Duty (Code 61)';
    case 'hq-admin': return 'HQ Authorized Admin (79)';
    case 'act-of-nature': return 'Act of Nature (Code 78)';
    case 'holiday': return 'Holiday / AL Lv Exch (28)';
    case 'holiday-leave': return 'Holiday Leave (Code 58)';
    case 'blood-donor': return 'Blood Donor (Code 69)';
    case 'voting': return 'Voting Leave (Code 85)';
    case 'donated': return 'Donated Leave (45/46)';
    case 'civil-defense': return 'Civil Defense (Code 77)';
    case 'civil-disorder': return 'Civil Disorder (Code 81)';
    case 'relocation': return 'Relocation (Code 80)';
    case 'awol': return 'AWOL (Code 24)';
    case 'none': return 'Unavailable / N/S';
    default: return String(charge || 'Other').replace(/-/g, ' ');
  }
}

function wrapTextLines(text, maxChars, maxLines) {
  const clean = String(text || '').trim().replace(/\s+/g, ' ');
  if (!clean) return [];
  const words = clean.split(' ');
  const lines = [];
  let line = '';
  let idx = 0;
  while (idx < words.length && lines.length < maxLines) {
    const candidate = line ? `${line} ${words[idx]}` : words[idx];
    if (candidate.length <= maxChars) {
      line = candidate;
      idx++;
    } else if (line) {
      lines.push(line);
      line = '';
    } else {
      lines.push(words[idx].slice(0, maxChars));
      idx++;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (idx < words.length && lines.length) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = (last.length > maxChars - 3 ? last.slice(0, maxChars - 3) : last) + '...';
  }
  return lines;
}

/**
 * Audited PS Form 3971 field & checkbox coordinates (612 x 792 bottom-up PDF points):
 * - Separates D/A Code (employee designation/activity) from Leave Code
 * - Splits From Date | From Hour and Thru Date | Thru Hour into their dedicated sub-boxes
 * - Populates regular scheduled N/S Days (e.g. Sat/Sun)
 * - Populates Time of Call or Request
 * - Separates Page 2 Dependent Care ("Sick Leave for Dependent Care" vs "To Care for a Family Member")
 * - Supports FMLA New Condition vs Approved/Pending Case Number
 * - Populates right-hand PP & Year boxes on Page 1 & Page 2
 */
function buildPs3971Operations(data) {
  const texts = [];
  const checks = [];

  const field = (x, rectBottom, val, size = 6.3, maxChars = 48) => {
    const v = String(val ?? '').trim();
    if (!v) return;
    const trimmed = v.length > maxChars ? v.slice(0, maxChars - 2) + '..' : v;
    texts.push({ x: x + 2, pdfY: rectBottom + 2.3, text: trimmed, size });
  };

  const check = (x0, y0, x1, y1) => {
    checks.push({
      xMin: Math.min(x0, x1) + 1.7,
      xMax: Math.max(x0, x1) - 1.7,
      yMin: Math.min(y0, y1) + 1.7,
      yMax: Math.max(y0, y1) - 1.7
    });
  };

  // Top Identification Rows (aligned cleanly above bottom cell borders)
  field(22.5064, 726.84, data.employeeName, 6.4, 42);
  field(227.82, 726.3, data.employeeId, 6.4, 18);
  field(302.88, 726.3, data.dateSubmitted, 6.0, 16);
  field(394.68, 726.3, data.hoursRequested, 6.5, 12);

  // Right-hand PP & Year boxes (Page 1 top-right & Page 2 bottom-right)
  if (data.payPeriod) {
    field(515.5, 718.0, data.payPeriod, 6.1, 4);
    field(515.5, 349.0, data.payPeriod, 6.1, 4);
  }
  if (data.payYear) {
    field(540.0, 718.0, data.payYear, 6.1, 6);
    field(540.0, 349.0, data.payYear, 6.1, 6);
  }

  field(22.5064, 702.12, data.installation, 6.2, 44);
  field(232.859, 702.224, data.nonScheduledDay, 6.0, 14);
  field(302.88, 702.433, data.payLocation, 6.2, 10);
  field(346.163, 702.224, data.daCode, 6.2, 10);

  // Split From: Date (left of x≈450 divider) | Hour (right of x≈450 divider)
  field(393.599, 702.344, data.fromDate, 5.9, 12);
  field(453.5, 702.344, data.fromHour, 6.1, 9);

  // Time of Call/Request, Scheduled Reporting Time, Contact, and split Thru: Date | Hour
  field(22.5064, 677.16, data.timeOfRequest, 6.1, 18);
  field(128.52, 677.16, data.scheduledReportingTime, 6.2, 18);
  field(231.599, 678.24, data.contact, 5.9, 26);
  field(393.899, 677.64, data.thruDate, 5.9, 12);
  field(453.5, 677.64, data.thruHour, 6.1, 9);

  if (data.doNotCall) check(349.56, 677.52, 359.04, 687.0);
  if (data.late) check(22.68, 603.96, 34.56, 615.84);

  // Type of Absence (Charge)
  const charge = String(data.charge || '');
  switch (charge) {
    case 'annual':
      check(22.68, 655.56, 34.56, 667.44);
      break;
    case 'holiday':
      check(22.68, 644.64, 34.56, 656.52);
      break;
    case 'sick':
      check(22.68, 613.08, 34.56, 624.96);
      break;
    case 'lwop':
    case 'lwop-sick':
    case 'lwop-maternity':
    case 'lwop-personal':
    case 'lwop-proffered':
    case 'union-lwop':
    case 'military-lwop':
    case 'iod-owcp':
      check(22.68, 624.0, 34.56, 635.88);
      break;
    case 'cop':
      check(22.68, 593.28, 34.56, 605.16);
      break;
    default: {
      check(22.68, 582.72, 34.56, 594.6);
      const other = String(data.otherType || '').trim() || labelFor3971Charge(charge);
      field(53.76, 581.656, other, 5.8, 34);
      break;
    }
  }

  // Remarks (3 wrapped lines)
  const remarkLines = wrapTextLines(data.remarks, 118, 3);
  let remarkPdfY = 561.25;
  for (const line of remarkLines) {
    texts.push({ x: 23.5, pdfY: remarkPdfY, text: line, size: 5.9 });
    remarkPdfY -= 7.4;
  }

  // Revised Schedule / Recorded Work Rings
  if (data.includeWork) {
    field(303.24, 653.04, data.revisedScheduleDate, 5.9, 18);
    field(303.24, 635.16, data.beginWork, 6.3, 14);
    field(303.24, 617.16, data.lunchOut, 6.3, 14);
    field(395.16, 617.16, data.lunchIn, 6.3, 14);
    field(303.24, 599.28, data.endWork, 6.3, 14);
    field(303.24, 581.28, data.totalHours, 6.3, 14);
  }

  // Page 2 — Reason for Incapacity / Unavailability
  if (data.reason === 'own-illness') {
    check(24.6, 358.32, 35.16, 367.68); // Sickness
  } else if (data.reason === 'dependent-care') {
    if (charge === 'sick') {
      // Sick Leave for Dependent Care (See ELM)
      check(24.6, 267.84, 35.16, 277.2);
    } else {
      // To Care for a Family Member (See ELM) — used for Annual/LWOP family/dependent care
      check(24.6, 227.2, 35.16, 236.6);
    }
  }

  // Page 2 — FMLA Protection
  if (String(data.protection || '').startsWith('fmla')) {
    const caseNum = String(data.fmlaCaseNumber || '').trim();
    if (data.fmlaNewCondition || !caseNum) {
      check(25.2, 178.44, 35.76, 187.8);
    } else {
      check(24.6, 156.24, 35.16, 165.6);
      field(27.0, 141.72, caseNum, 6.3, 28);
    }
  }

  return { texts, checks };
}

async function renderPs3971PreviewCanvas(canvas, payload) {
  if (!canvas || !payload) return;
  const img = await loadPs3971TemplateImage();
  const scale = 1.5;
  canvas.width = Math.round(PS3971_PAGE_W * scale);
  canvas.height = Math.round(PS3971_PAGE_H * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const ops = buildPs3971Operations(payload);
  ctx.fillStyle = '#0B132B';
  ctx.strokeStyle = '#0B132B';
  ctx.lineWidth = 1.4 * scale;
  ctx.lineCap = 'round';

  for (const t of ops.texts) {
    ctx.font = `600 ${(t.size * scale).toFixed(1)}px Helvetica, Arial, sans-serif`;
    const canvasY = (PS3971_PAGE_H - t.pdfY) * scale;
    ctx.fillText(t.text, t.x * scale, canvasY);
  }

  for (const c of ops.checks) {
    const left = c.xMin * scale;
    const right = c.xMax * scale;
    const top = (PS3971_PAGE_H - c.yMax) * scale;
    const bottom = (PS3971_PAGE_H - c.yMin) * scale;
    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(right, bottom);
    ctx.moveTo(left, bottom);
    ctx.lineTo(right, top);
    ctx.stroke();
  }
}

function dataUrlToUint8Array(dataUrl) {
  const comma = dataUrl.indexOf(',');
  const bin = atob(dataUrl.slice(comma + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function generatePs3971PdfBytes(payload) {
  const img = await loadPs3971TemplateImage();
  const offscreen = document.createElement('canvas');
  const imgW = img.naturalWidth || 1700;
  const imgH = img.naturalHeight || 2200;
  offscreen.width = imgW;
  offscreen.height = imgH;
  const ctx = offscreen.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, imgW, imgH);
  ctx.drawImage(img, 0, 0, imgW, imgH);
  const jpegBytes = dataUrlToUint8Array(offscreen.toDataURL('image/jpeg', 0.92));

  const ops = buildPs3971Operations(payload);
  const streamLines = [
    'q',
    `${PS3971_PAGE_W} 0 0 ${PS3971_PAGE_H} 0 0 cm`,
    '/Im0 Do',
    'Q',
    '0 0 0 rg',
    '0 0 0 RG',
    '1.35 w',
    '1 J'
  ];

  for (const c of ops.checks) {
    streamLines.push(
      `${c.xMin.toFixed(2)} ${c.yMax.toFixed(2)} m ${c.xMax.toFixed(2)} ${c.yMin.toFixed(2)} l S`,
      `${c.xMin.toFixed(2)} ${c.yMin.toFixed(2)} m ${c.xMax.toFixed(2)} ${c.yMax.toFixed(2)} l S`
    );
  }

  for (const t of ops.texts) {
    streamLines.push(
      'BT',
      `/F1 ${t.size.toFixed(2)} Tf`,
      `1 0 0 1 ${t.x.toFixed(2)} ${t.pdfY.toFixed(2)} Tm`,
      `(${pdfSafeText(t.text)}) Tj`,
      'ET'
    );
  }

  const contentBytes = new TextEncoder().encode(streamLines.join('\n'));
  const pdf = new BinaryPdfAssembler();
  const catalogId = pdf.addObject('');
  const pagesId = pdf.addObject('');
  const fontId = pdf.addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const imageId = pdf.addObject([
    `<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`,
    jpegBytes,
    '\nendstream'
  ]);
  const contentId = pdf.addObject([
    `<< /Length ${contentBytes.length} >>\nstream\n`,
    contentBytes,
    '\nendstream'
  ]);
  const pageId = pdf.addObject(
    `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PS3971_PAGE_W} ${PS3971_PAGE_H}] /Resources << /Font << /F1 ${fontId} 0 R >> /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`
  );

  pdf.setObject(pagesId, `<< /Type /Pages /Kids [${pageId} 0 R] /Count 1 >>`);
  pdf.setObject(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  return pdf.build(catalogId);
}

/* ==================== 2. OFFICIAL PS FORM 1260 (MARCH 1993) ENGINE ==================== */

/**
 * Formats USPS hundredths ("05.25" or "5.25") into 4 comb digits ("0525") for PS Form 1260's
 * 4-digit Time (HRs./100s) comb boxes.
 */
function to1260FourDigits(uspsStr) {
  const raw = String(uspsStr ?? '').trim();
  if (!raw) return '';
  if (/^\d{4}$/.test(raw)) return raw;
  const m = raw.match(/^(\d{1,2})\.(\d{2})$/);
  if (m) return `${m[1].padStart(2, '0')}${m[2]}`;
  const digits = raw.replace(/\D/g, '');
  return digits ? digits.padStart(4, '0').slice(0, 4) : '';
}

/**
 * Renders an exact live visual preview of the official PS Form 1260, March 1993 (360 x 216 pt card)
 * onto an HTML5 <canvas> using the exact vector coordinates from the official USPS form.
 */
function renderPs1260PreviewCanvas(canvas, payload) {
  if (!canvas || !payload) return;
  const W = 360, H = 216, scale = 2.5;
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(scale, scale);

  const py = pdfY => H - pdfY;
  const line = (x1, y1, x2, y2) => {
    ctx.beginPath();
    ctx.moveTo(x1, py(y1));
    ctx.lineTo(x2, py(y2));
    ctx.stroke();
  };

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 0.55;

  // Exact horizontal grid lines from official OBJ 19
  for (const y of [18, 54, 72, 90, 108, 126, 144, 162, 180]) {
    line(7.2, y, 352.8, y);
  }
  // Exact main vertical column lines
  for (const x of [25.2, 86.4, 118.8, 190.8, 280.8]) {
    line(x, 180, x, 54);
  }
  // Exact 6pt comb ticks in Route Number (208.8..262.8) and Time HRs./100s (298.8..334.8)
  for (const rowBottom of [54, 72, 90, 108, 126, 144]) {
    for (const tx of [208.8, 226.8, 244.8, 262.8, 298.8, 316.8, 334.8]) {
      line(tx, rowBottom + 5.976, tx, rowBottom);
    }
  }
  // Bottom row dividers
  for (const bx of [46.8, 97.2, 262.8, 302.4]) {
    line(bx, 54, bx, 18);
  }
  // Top header dividers
  line(151.2, 203.976, 151.2, 180);
  line(201.6, 192.024, 201.6, 180);
  line(237.6, 192.024, 237.6, 180);
  line(302.4, 203.976, 302.4, 180);

  // Official captions (exact Helvetica 7.992pt positions)
  ctx.fillStyle = '#000000';
  ctx.font = '8px Helvetica, Arial, sans-serif';
  ctx.fillText('Name (Last, First, MI)', 7.2, py(182.232));
  ctx.fillText('SSN', 153.2, py(182.232));
  ctx.fillText('DES/ACT', 304.2, py(182.232));

  ctx.textAlign = 'center';
  ctx.fillText('DPP (PSDS)', 55.8, py(171.8));
  ctx.fillText('MMDD (ETC)', 55.8, py(163.5));
  ctx.fillText('Tr.', 102.6, py(171.8));
  ctx.fillText('Code', 102.6, py(163.5));
  ctx.fillText('FON-LU', 154.8, py(167.8));
  ctx.fillText('Route Number', 235.8, py(167.8));
  ctx.fillText('Time (HRs./100s)', 316.8, py(167.8));

  ctx.fillText('Input by', 27.0, py(45.6));
  ctx.fillText('(Initials)', 27.0, py(37.2));
  ctx.textAlign = 'left';
  ctx.fillText('Date', 49.0, py(45.648));
  ctx.fillText('Signature of Supervisor', 99.5, py(45.648));
  ctx.fillText('Pay Loc.', 265.0, py(45.648));
  ctx.fillText('Date', 304.8, py(45.648));

  ctx.font = '8px Helvetica, Arial, sans-serif';
  ctx.fillText('PS Form ', 7.2, py(9.7));
  ctx.font = 'bold 8px Helvetica, Arial, sans-serif';
  ctx.fillText('1260,', 41.0, py(9.7));
  ctx.font = '8px Helvetica, Arial, sans-serif';
  ctx.fillText(' March 1993', 61.2, py(9.7));
  ctx.font = 'bold 8px Helvetica, Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('NONTRANSACTOR CARD', 352.8, py(9.7));
  ctx.textAlign = 'left';

  // Populated Fillable Values Preview (in crisp dark navy ink)
  ctx.fillStyle = '#0B2559';
  ctx.font = 'bold 8.6px Helvetica, Arial, sans-serif';
  if (payload.employeeName) ctx.fillText(payload.employeeName.slice(0, 28), 8.5, py(193.5));
  ctx.font = 'bold 8.6px Consolas, Courier, monospace';
  if (payload.employeeId) ctx.fillText(payload.employeeId.slice(0, 18), 154.5, py(194.2));
  if (payload.desAct) {
    ctx.textAlign = 'center';
    ctx.fillText(payload.desAct.slice(0, 6), 327.6, py(193.5));
    ctx.textAlign = 'left';
  }

  const rows = payload.rows || [];
  for (let r = 0; r < 6; r++) {
    const item = rows[r] || {};
    const rowBottom = 144 - r * 18;
    const base = py(rowBottom + 5.2);
    ctx.font = 'bold 8.8px Consolas, Courier, monospace';
    ctx.textAlign = 'center';
    if (item.dayIndicator) ctx.fillText(String(item.dayIndicator).slice(0, 2), 16.2, base);
    if (item.mmdd) ctx.fillText(String(item.mmdd).slice(0, 10), 55.8, base);
    if (item.ringType) ctx.fillText(String(item.ringType).slice(0, 4), 102.6, base);
    if (item.opnLu) ctx.fillText(String(item.opnLu).slice(0, 10), 154.8, base);

    const routeChars = String(item.routeNo ?? payload.route ?? '').slice(0, 5);
    for (let i = 0; i < routeChars.length; i++) {
      ctx.fillText(routeChars[i], 190.8 + i * 18 + 9, base);
    }

    const digits = to1260FourDigits(item.uspsTime);
    for (let i = 0; i < digits.length && i < 4; i++) {
      ctx.fillText(digits[i], 280.8 + i * 18 + 9, base);
    }
    ctx.textAlign = 'left';
  }

  ctx.font = 'bold 8.4px Consolas, Courier, monospace';
  ctx.textAlign = 'center';
  if (payload.initials) ctx.fillText(payload.initials.slice(0, 5), 27.0, py(23.5));
  if (payload.inputDate) ctx.fillText(payload.inputDate.slice(0, 10), 72.0, py(27.0));
  if (payload.payLocation) ctx.fillText(payload.payLocation.slice(0, 6), 282.6, py(27.0));
  if (payload.dateSubmitted) ctx.fillText(payload.dateSubmitted.slice(0, 10), 327.6, py(27.0));
  ctx.textAlign = 'left';
  if (payload.supervisorName) {
    ctx.font = '8.4px Helvetica, Arial, sans-serif';
    ctx.fillText(payload.supervisorName.slice(0, 30), 100.5, py(27.0));
  }

  ctx.restore();
}

/**
 * Generates the authentic 2-Page Official USPS PS Form 1260 (March 1993) PDF:
 * - Page 1 (360 x 216 pt): Verbatim official vector PS Form 1260 front card + interactive
 *   AcroForm fillable fields (including exact 18pt Comb fields for Route Number & Time HRs./100s)
 * - Page 2 (216 x 360 pt): Verbatim official vector PS Form 1260 Reverse (Time Conversion Table & Privacy Act)
 */
function generatePs1260PdfBytes(payload) {
  const streams = typeof PS1260_OFFICIAL_STREAMS !== 'undefined'
    ? PS1260_OFFICIAL_STREAMS
    : { page1: '', page2: '' };

  const pdf = new BinaryPdfAssembler();
  const catalogId = pdf.addObject('');
  const pagesId = pdf.addObject('');

  // Official stream font aliases: /F2 = Helvetica, /F3 = Helvetica-Bold, /F4 = Helvetica-Oblique, plus /F5 = Courier-Bold for fillable comb digits
  const f2 = pdf.addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f3 = pdf.addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const f4 = pdf.addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>');
  const f5 = pdf.addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>');
  const gs1 = pdf.addObject('<< /Type /ExtGState /SA false /SM 0.02 /OP false /op false /OPM 1 >>');

  const page1Id = pdf.addObject('');
  const page2Id = pdf.addObject('');

  const p1Bytes = new TextEncoder().encode(streams.page1);
  const p1ContentId = pdf.addObject([`<< /Length ${p1Bytes.length} >>\nstream\n`, p1Bytes, '\nendstream']);

  const p2Bytes = new TextEncoder().encode(streams.page2);
  const p2ContentId = pdf.addObject([`<< /Length ${p2Bytes.length} >>\nstream\n`, p2Bytes, '\nendstream']);

  const annots = [];
  const addField = opts => {
    annots.push(addPdfTextField(pdf, { pageId: page1Id, ...opts }));
  };

  // Top Header Fillable Fields (exact coordinates above official captions at y=182.232)
  addField({ fontId: f3, fontName: 'F3', name: 'Name', x: 7.5, y: 190.2, w: 143.0, h: 13.5, value: payload.employeeName || '', fontSize: 8.5 });
  addField({ fontId: f5, fontName: 'F5', name: 'SSN_or_EIN', x: 152.5, y: 192.4, w: 148.5, h: 11.5, value: payload.employeeId || '', fontSize: 8.5 });
  addField({ fontId: f5, fontName: 'F5', name: 'DES_ACT', x: 303.2, y: 190.2, w: 49.0, h: 13.5, value: payload.desAct || '', fontSize: 8.5, alignCenter: true });

  // 6 Official Transaction Rows (y = 144 down to 54 in 18pt steps)
  const rows = payload.rows || [];
  for (let r = 0; r < 6; r++) {
    const item = rows[r] || {};
    const ry = 144 - r * 18;
    const digits = to1260FourDigits(item.uspsTime);
    const routeStr = String(item.routeNo ?? payload.route ?? '').slice(0, 5);

    addField({ fontId: f5, fontName: 'F5', name: `Row${r + 1}_Ind`, x: 7.6, y: ry + 1.5, w: 17.2, h: 15.0, value: item.dayIndicator || '', fontSize: 8.2, alignCenter: true });
    addField({ fontId: f5, fontName: 'F5', name: `Row${r + 1}_DPP_MMDD`, x: 25.8, y: ry + 1.5, w: 60.0, h: 15.0, value: item.mmdd || '', fontSize: 8.4, alignCenter: true });
    addField({ fontId: f5, fontName: 'F5', name: `Row${r + 1}_TrCode`, x: 87.0, y: ry + 1.5, w: 31.2, h: 15.0, value: item.ringType || '', fontSize: 8.8, alignCenter: true });
    addField({ fontId: f5, fontName: 'F5', name: `Row${r + 1}_FON_LU`, x: 119.4, y: ry + 1.5, w: 70.8, h: 15.0, value: item.opnLu || '', fontSize: 8.4, alignCenter: true });
    addField({ fontId: f5, fontName: 'F5', name: `Row${r + 1}_Route`, x: 190.8, y: ry + 1.2, w: 90.0, h: 15.4, value: routeStr, fontSize: 9.0, combSlots: 5 });
    addField({ fontId: f5, fontName: 'F5', name: `Row${r + 1}_Time100s`, x: 280.8, y: ry + 1.2, w: 72.0, h: 15.4, value: digits, fontSize: 9.2, combSlots: 4 });
  }

  // Bottom Certification & Pay Location Row (y = 18..54, below captions at y=45.648)
  addField({ fontId: f5, fontName: 'F5', name: 'Input_By_Initials', x: 8.0, y: 19.0, w: 38.0, h: 15.5, value: payload.initials || '', fontSize: 8.2, alignCenter: true });
  addField({ fontId: f5, fontName: 'F5', name: 'Input_Date', x: 47.6, y: 19.5, w: 48.8, h: 23.0, value: payload.inputDate || '', fontSize: 7.8, alignCenter: true });
  addField({ fontId: f2, fontName: 'F2', name: 'Supervisor_Signature', x: 98.2, y: 19.5, w: 163.6, h: 23.0, value: payload.supervisorName || '', fontSize: 8.4 });
  addField({ fontId: f5, fontName: 'F5', name: 'Pay_Loc', x: 263.6, y: 19.5, w: 38.0, h: 23.0, value: payload.payLocation || '', fontSize: 8.5, alignCenter: true });
  addField({ fontId: f5, fontName: 'F5', name: 'Supervisor_Date', x: 303.2, y: 19.5, w: 48.8, h: 23.0, value: payload.dateSubmitted || '', fontSize: 7.8, alignCenter: true });

  const annotRefs = annots.map(id => `${id} 0 R`).join(' ');
  const resDict = `<< /ProcSet [/PDF /Text] /Font << /F2 ${f2} 0 R /F3 ${f3} 0 R /F4 ${f4} 0 R /F5 ${f5} 0 R >> /ExtGState << /GS1 ${gs1} 0 R >> >>`;

  pdf.setObject(
    page1Id,
    `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 360 216] /CropBox [0 0 360 216] /Resources ${resDict} /Contents ${p1ContentId} 0 R /Annots [${annotRefs}] >>`
  );
  pdf.setObject(
    page2Id,
    `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 216 360] /CropBox [0 0 216 360] /Resources ${resDict} /Contents ${p2ContentId} 0 R >>`
  );
  pdf.setObject(pagesId, `<< /Type /Pages /Kids [${page1Id} 0 R ${page2Id} 0 R] /Count 2 >>`);

  const acroFormId = pdf.addObject(
    `<< /Fields [${annotRefs}] /NeedAppearances true ` +
    `/DR << /Font << /F2 ${f2} 0 R /F3 ${f3} 0 R /F5 ${f5} 0 R >> >> ` +
    `/DA (/F5 8.5 Tf 0.03 0.06 0.14 rg) >>`
  );

  pdf.setObject(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R /AcroForm ${acroFormId} 0 R >>`);
  return pdf.build(catalogId);
}

/* ==================== 3. MULTI-PAGE REPORT PDF ENGINE ==================== */

function generateReportPdfBytes({ from, to, privacyMode }) {
  const PAGE_W = 612, PAGE_H = 792, MARGIN = 36;
  const pages = [];
  let currentOps = [];
  let y = PAGE_H - MARGIN;

  const startPage = isFirst => {
    currentOps = [];
    pages.push(currentOps);
    if (isFirst) {
      currentOps.push('0.059 0.090 0.165 rg');
      currentOps.push(`${MARGIN} ${PAGE_H - 86} ${PAGE_W - MARGIN * 2} 52 re f`);
      currentOps.push('1 1 1 rg');
      currentOps.push(`BT /F2 16 Tf 1 0 0 1 ${MARGIN + 14} ${PAGE_H - 56} Tm (TOURCLICKS TIMECARD & LEAVE REPORT) Tj ET`);
      currentOps.push('0.68 0.78 0.90 rg');
      currentOps.push(`BT /F1 9.5 Tf 1 0 0 1 ${MARGIN + 14} ${PAGE_H - 72} Tm (${pdfSafeText(`${from} through ${to}  |  Generated ${todayIso()}  |  TourClicks v${TC_VERSION}`)}) Tj ET`);
      y = PAGE_H - 104;
    } else {
      currentOps.push('0.35 0.41 0.50 rg');
      currentOps.push(`BT /F2 9 Tf 1 0 0 1 ${MARGIN} ${PAGE_H - 34} Tm (${pdfSafeText(`TourClicks Report  (${from} to ${to})`)}) Tj ET`);
      currentOps.push('0.82 0.86 0.91 RG 0.6 w');
      currentOps.push(`${MARGIN} ${PAGE_H - 40} m ${PAGE_W - MARGIN} ${PAGE_H - 40} l S`);
      y = PAGE_H - 56;
    }
  };

  const ensureSpace = needed => {
    if (y - needed < 46) startPage(false);
  };

  const drawSectionHeading = title => {
    ensureSpace(28);
    y -= 6;
    currentOps.push('0.09 0.36 0.82 rg');
    currentOps.push(`BT /F2 11 Tf 1 0 0 1 ${MARGIN} ${y} Tm (${pdfSafeText(title)}) Tj ET`);
    y -= 5;
    currentOps.push('0.82 0.86 0.91 RG 0.8 w');
    currentOps.push(`${MARGIN} ${y} m ${PAGE_W - MARGIN} ${y} l S`);
    y -= 13;
  };

  startPage(true);

  const p = state.settings.profile || PROFILE_DEFAULTS;
  const fullName = [p.firstName, p.middleInitial ? `${p.middleInitial}.` : '', p.lastName].filter(Boolean).join(' ') || 'Employee profile not set';
  const einDisplay = privacyMode === 'private' ? (p.ein || '--') : privacyMode === 'union' ? maskEin(p.ein) : 'Omitted (Shareable)';
  const craftUnion = [p.craft, p.union, p.careerStatus, formatProfileLevelStep(p)].filter(Boolean).join(' · ') || '--';
  const facility = [p.installation, p.workLocation, [p.city, p.stateCode, p.zip].filter(Boolean).join(' ')].filter(Boolean).join(' · ') || '--';

  currentOps.push('0.96 0.97 0.99 rg 0.84 0.88 0.93 RG 0.7 w');
  currentOps.push(`${MARGIN} ${y - 46} ${PAGE_W - MARGIN * 2} 54 re B`);
  currentOps.push('0.06 0.09 0.16 rg');
  currentOps.push(`BT /F2 11 Tf 1 0 0 1 ${MARGIN + 10} ${y - 8} Tm (${pdfSafeText(fullName)}) Tj ET`);
  currentOps.push('0.30 0.36 0.45 rg');
  currentOps.push(`BT /F1 8.8 Tf 1 0 0 1 ${MARGIN + 10} ${y - 22} Tm (${pdfSafeText(`EIN: ${einDisplay}   |   Craft/Union: ${craftUnion}`)}) Tj ET`);
  currentOps.push(`BT /F1 8.8 Tf 1 0 0 1 ${MARGIN + 10} ${y - 35} Tm (${pdfSafeText(`Installation: ${facility}`)}) Tj ET`);
  y -= 62;

  const reportRows = [];
  const activeHolidaySummaries = [];
  let totalWorkedMin = 0, totalLateMin = 0, totalOt = 0, totalPot = 0, totalNight = 0;
  let totalHolCode58 = 0, totalHolAlExch = 0;
  const weekKeys = new Set();

  for (let dt = parseDate(from); dt <= parseDate(to); dt = addDays(dt, 1)) {
    const iso = isoDate(dt);
    const d = state.days[iso];
    const hasPunches = Boolean(d && (d.beginTour || d.endTour));
    const hCalc = calcHolidayForDate(iso);
    const isActiveHol = Boolean(hCalc?.isActive && (hCalc.totalHolidayLeaveCode58 > 0 || hCalc.exchange || hCalc.worked));
    if (!hasPunches && !isActiveHol) continue;

    const c = hasPunches ? calcDay(d) : { worked: null, startVariance: null, regularOt: 0, penaltyOt: 0, nightHours: 0, late: 0 };
    if (hasPunches) {
      totalWorkedMin += c.worked || 0;
      totalLateMin += c.late || 0;
      totalOt += Number(c.regularOt || 0);
      totalPot += Number(c.penaltyOt || 0);
      totalNight += Number(c.nightHours || 0);
    }
    if (hCalc?.isActive) {
      totalHolCode58 += Number(hCalc.totalHolidayLeaveCode58 || 0);
      totalHolAlExch += Number(hCalc.alCreditHours || 0);
      activeHolidaySummaries.push(hCalc);
    }
    weekKeys.add(payPeriodFor(iso).weekStart);
    reportRows.push({ date: iso, day: d || { date: iso }, calc: c, hasPunches, hCalc: hCalc?.isActive ? hCalc : null });
  }

  const leaves = state.leaves.filter(l => l.date >= from && l.date <= to && leaveCharge(l) !== 'holiday').sort((a, b) => a.date.localeCompare(b.date));
  const entries = state.entries.filter(e => e.date >= from && e.date <= to).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  for (const l of leaves) weekKeys.add(payPeriodFor(l.date).weekStart);
  const totalLeaveHours = leaves.reduce((s, l) => s + Number(l.hours || 0), 0);

  drawSectionHeading('RANGE SUMMARY');
  const holKpiVal = totalHolAlExch > 0 && totalHolCode58 === 0
    ? `+${totalHolAlExch.toFixed(2)}h AL`
    : `${totalHolCode58.toFixed(2)} h`;
  const kpis = [
    ['Worked Hours', `${(totalWorkedMin / 60).toFixed(2)} h`],
    ['Daily OT', `${totalOt.toFixed(2)} h`],
    ['Penalty OT', `${totalPot.toFixed(2)} h`],
    ['Night Diff', `${totalNight.toFixed(2)} h`],
    ['Holiday (58/28)', holKpiVal],
    ['Leave Hours', `${totalLeaveHours.toFixed(2)} h`]
  ];
  const boxW = (PAGE_W - MARGIN * 2 - 25) / 6;
  for (let i = 0; i < kpis.length; i++) {
    const bx = MARGIN + i * (boxW + 5);
    currentOps.push('0.96 0.97 0.99 rg 0.85 0.89 0.94 RG 0.6 w');
    currentOps.push(`${bx.toFixed(1)} ${y - 26} ${boxW.toFixed(1)} 34 re B`);
    currentOps.push('0.38 0.45 0.54 rg');
    currentOps.push(`BT /F1 7.5 Tf 1 0 0 1 ${(bx + 6).toFixed(1)} ${y - 5} Tm (${pdfSafeText(kpis[i][0])}) Tj ET`);
    currentOps.push('0.06 0.09 0.16 rg');
    currentOps.push(`BT /F2 10.5 Tf 1 0 0 1 ${(bx + 6).toFixed(1)} ${y - 19} Tm (${pdfSafeText(kpis[i][1])}) Tj ET`);
  }
  y -= 42;

  const sortedWeeks = [...weekKeys].sort();
  if (sortedWeeks.length) {
    drawSectionHeading('POSTAL WEEK (SAT-FRI) 40H OT / 56H PENALTY OT ROLLUP');
    for (const wkStart of sortedWeeks) {
      ensureSpace(16);
      const wk = calcPostalWeekSummary(wkStart);
      const holPart = wk.holidayLeaveOffHours > 0 ? `  |  Hol(58) ${wk.holidayLeaveOffHours.toFixed(2)}h` : '';
      const exchPart = wk.holidayAlExchangeHours > 0 ? `  |  AL-Exch +${wk.holidayAlExchangeHours.toFixed(2)}h` : '';
      const line = `PP${pad(wk.pp.pp)}-WK${wk.pp.week} (${wk.weekStart} to ${wk.weekEnd}):  Work ${wk.workedHours.toFixed(2)}h  |  PaidStr ${wk.totalPaidStraightCredit.toFixed(2)}h  |  OT ${wk.effectiveOt.toFixed(2)}h  |  POT ${wk.effectivePot.toFixed(2)}h${holPart}${exchPart}  |  Leave ${wk.leaveHours.toFixed(2)}h`;
      currentOps.push('0.12 0.16 0.23 rg');
      currentOps.push(`BT /F3 7.7 Tf 1 0 0 1 ${MARGIN + 4} ${y} Tm (${pdfSafeText(line)}) Tj ET`);
      y -= 13;
    }
    y -= 4;
  }

  drawSectionHeading(`DAILY TIMECARD & HOLIDAY RECORDS (${reportRows.length})`);
  if (!reportRows.length) {
    currentOps.push('0.40 0.45 0.52 rg');
    currentOps.push(`BT /F1 9 Tf 1 0 0 1 ${MARGIN + 4} ${y} Tm (No recorded punches or holidays in this date range.) Tj ET`);
    y -= 16;
  } else {
    ensureSpace(20);
    currentOps.push('0.91 0.94 0.97 rg');
    currentOps.push(`${MARGIN} ${y - 4} ${PAGE_W - MARGIN * 2} 15 re f`);
    currentOps.push('0.15 0.20 0.28 rg');
    const hdr = 'DATE        PP-WK      BT     OL     IL     ET     WORK/HOL    VAR     OT    POT   NIGHT';
    currentOps.push(`BT /F3 8.0 Tf 1 0 0 1 ${MARGIN + 5} ${y} Tm (${hdr}) Tj ET`);
    y -= 15;

    reportRows.forEach((r, idx) => {
      ensureSpace(15);
      if (idx % 2 === 1) {
        currentOps.push('0.97 0.98 0.99 rg');
        currentOps.push(`${MARGIN} ${y - 3} ${PAGE_W - MARGIN * 2} 13 re f`);
      }
      const d = r.day, c = r.calc;
      const pp = payPeriodFor(r.date);
      const bt = (d.beginTour ? formatUspsFromClock(d.beginTour) : '--').padEnd(6);
      const ol = (d.outLunch ? formatUspsFromClock(d.outLunch) : '--').padEnd(6);
      const il = (d.inLunch ? formatUspsFromClock(d.inLunch) : '--').padEnd(6);
      const et = (d.endTour ? formatUspsFromClock(d.endTour) : '--').padEnd(6);
      const wkLabel = r.hasPunches
        ? `${(c.worked / 60).toFixed(2)}h${r.hCalc ? '*' : ''}`
        : (r.hCalc ? `H58 ${r.hCalc.totalHolidayLeaveCode58.toFixed(1)}h` : '--');
      const wk = wkLabel.padEnd(10);
      const vr = (!r.hasPunches || c.startVariance == null ? '--' : Math.abs(c.startVariance) < 0.5 ? '0m' : `${c.startVariance > 0 ? '+' : ''}${Math.round(c.startVariance)}m`).padEnd(7);
      const ot = Number(c.regularOt || 0).toFixed(2).padEnd(5);
      const pot = Number(c.penaltyOt || 0).toFixed(2).padEnd(5);
      const ngt = Number(c.nightHours || 0).toFixed(2);
      const rowStr = `${r.date}  ${`PP${pad(pp.pp)}-W${pp.week}`.padEnd(9)}  ${bt} ${ol} ${il} ${et} ${wk} ${vr} ${ot} ${pot} ${ngt}`;
      currentOps.push('0.08 0.11 0.18 rg');
      currentOps.push(`BT /F3 8.0 Tf 1 0 0 1 ${MARGIN + 5} ${y} Tm (${pdfSafeText(rowStr)}) Tj ET`);
      y -= 13;
    });
    y -= 6;
  }

  if (activeHolidaySummaries.length) {
    drawSectionHeading(`HOLIDAY & DESIGNATED HOLIDAY COMPENSATION (${activeHolidaySummaries.length})`);
    for (const hc of activeHolidaySummaries) {
      ensureSpace(15);
      const desigTxt = hc.isDesignatedShift ? `Designated (Actual ${hc.holiday.actual})` : 'Official Holiday';
      const compTxt = hc.exchange
        ? `Worked (Code 57: ${hc.holidayWorkHours.toFixed(2)}h)  |  +${hc.alCreditHours.toFixed(2)} h Credited to Annual Leave (Code ${hc.exchangeCode})`
        : hc.hasWorkedPunches
          ? `Worked (Code 57: ${hc.holidayWorkHours.toFixed(2)}h)  |  ${hc.totalHolidayLeaveCode58.toFixed(2)} h Holiday Leave Pay (Code 58)`
          : `Day Off  |  ${hc.totalHolidayLeaveCode58.toFixed(2)} h Paid Holiday Leave (Code 58)`;
      const line = `${hc.date}  |  ${hc.holiday.name} [${desigTxt}]  |  ${compTxt}`;
      currentOps.push('0.10 0.14 0.20 rg');
      currentOps.push(`BT /F1 8.4 Tf 1 0 0 1 ${MARGIN + 4} ${y} Tm (${pdfSafeText(line.slice(0, 114))}) Tj ET`);
      y -= 13;
    }
    y -= 4;
  }

  if (leaves.length) {
    drawSectionHeading(`LEAVE & ABSENCE RECORDS (${leaves.length})`);
    for (const l of leaves) {
      ensureSpace(15);
      const interval = l.fromTime && l.thruTime ? ` [${formatUspsFromClock(l.fromTime)}-${formatUspsFromClock(l.thruTime)}]` : '';
      const line = `${l.date}  |  ${Number(l.hours || 0).toFixed(2)} h${interval}  |  ${leaveDisplay(l)}${l.note ? `  —  ${l.note}` : ''}`;
      currentOps.push('0.10 0.14 0.20 rg');
      currentOps.push(`BT /F1 8.5 Tf 1 0 0 1 ${MARGIN + 4} ${y} Tm (${pdfSafeText(line.slice(0, 112))}) Tj ET`);
      y -= 13;
    }
    y -= 4;
  }

  if (entries.length) {
    drawSectionHeading(`TIMELINE DOCUMENTATION (${entries.length})`);
    for (const e of entries) {
      const wrapped = wrapTextLines(`[${e.date} ${e.time}] ${e.type}: ${e.text || '(photo attachment)'}`, 106, 3);
      ensureSpace(wrapped.length * 12 + 4);
      currentOps.push('0.12 0.16 0.24 rg');
      for (const wl of wrapped) {
        currentOps.push(`BT /F1 8.4 Tf 1 0 0 1 ${MARGIN + 4} ${y} Tm (${pdfSafeText(wl)}) Tj ET`);
        y -= 11.5;
      }
      y -= 3;
    }
  }

  const pdfCarrierLogs = (state.carrierLogs || []).filter(l => l.date >= from && l.date <= to).sort((a, b) => a.date.localeCompare(b.date));
  const pdfProofs = (state.scheduleProofs || []).filter(p => p.date >= from && p.date <= to).sort((a, b) => a.date.localeCompare(b.date));
  if (pdfCarrierLogs.length || pdfProofs.length) {
    drawSectionHeading(`CARRIER QUICK-LOGS & SCHEDULE PROOFS (${pdfCarrierLogs.length + pdfProofs.length})`);
    for (const item of pdfCarrierLogs) {
      const kindLbl = item.type === 'form_3996' ? 'PS Form 3996' : item.type === 'bump_pivot' ? 'Bump/Pivot' : 'PS Form 1571';
      const routeTxt = item.routeId ? ` Rte ${item.routeId}` : '';
      const qtyTxt = item.type === 'form_1571'
        ? [item.mailQuantity, item.mailType].filter(Boolean).join(' ')
        : `${Number(item.durationMinutes || item.requestedMinutes || 0)}m`;
      const detailTxt = [item.status, item.reason, item.notes, item.photoDataUrl ? '[Photo attached]' : ''].filter(Boolean).join(' | ');
      const wrapped = wrapTextLines(`[${item.date}] ${kindLbl}${routeTxt}: ${qtyTxt}${detailTxt ? ' — ' + detailTxt : ''}`, 106, 3);
      ensureSpace(wrapped.length * 12 + 4);
      currentOps.push('0.12 0.16 0.24 rg');
      for (const wl of wrapped) {
        currentOps.push(`BT /F1 8.4 Tf 1 0 0 1 ${MARGIN + 4} ${y} Tm (${pdfSafeText(wl)}) Tj ET`);
        y -= 11.5;
      }
      y -= 3;
    }
    for (const p of pdfProofs) {
      const wrapped = wrapTextLines(`[${p.date}] Posted Schedule Proof: ${p.note || '(photo proof recorded)'}${p.imageUriOrBlob ? ' [Photo attached]' : ''}`, 106, 2);
      ensureSpace(wrapped.length * 12 + 4);
      currentOps.push('0.12 0.16 0.24 rg');
      for (const wl of wrapped) {
        currentOps.push(`BT /F1 8.4 Tf 1 0 0 1 ${MARGIN + 4} ${y} Tm (${pdfSafeText(wl)}) Tj ET`);
        y -= 11.5;
      }
      y -= 3;
    }
  }

  const pdf = new BinaryPdfAssembler();
  const catalogId = pdf.addObject('');
  const pagesId = pdf.addObject('');
  const f1 = pdf.addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = pdf.addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const f3 = pdf.addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');

  const pageIds = [];
  pages.forEach((ops, index) => {
    ops.push('0.50 0.55 0.62 rg');
    ops.push(`BT /F1 8 Tf 1 0 0 1 ${MARGIN} 20 Tm (TourClicks Local-First Recordkeeping  |  Page ${index + 1} of ${pages.length}) Tj ET`);
    const bytes = new TextEncoder().encode(ops.join('\n'));
    const cId = pdf.addObject([`<< /Length ${bytes.length} >>\nstream\n`, bytes, '\nendstream']);
    const pId = pdf.addObject(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R /F3 ${f3} 0 R >> >> /Contents ${cId} 0 R >>`
    );
    pageIds.push(pId);
  });

  pdf.setObject(pagesId, `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`);
  pdf.setObject(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  return pdf.build(catalogId);
}
