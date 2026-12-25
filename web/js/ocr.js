/* ==========================================================================
   TourClicks 2.0 — Pure-Web On-Device Screenshot OCR & USPS Comparison Engine
   Powered by on-device Tesseract.js (WASM) + Multi-line LiteBlue Parser
   ========================================================================== */
'use strict';

let ocrImage = null;
let ocrRotation = 0;
let ocrEvidenceData = '';
let ocrLastDifferences = [];
let ocrLastEpayrollBalances = null;
let tesseractLoaderPromise = null;

function loadTesseractScript() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (tesseractLoaderPromise) return tesseractLoaderPromise;
  tesseractLoaderPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    script.async = true;
    script.onload = () => {
      if (window.Tesseract) resolve(window.Tesseract);
      else reject(new Error('OCR library loaded without Tesseract global.'));
    };
    script.onerror = () => {
      tesseractLoaderPromise = null;
      reject(new Error('Offline before first OCR download. Connect once to cache the on-device OCR model, or paste text manually.'));
    };
    document.head.appendChild(script);
  });
  return tesseractLoaderPromise;
}

function ocrNumber(value) {
  const match = String(value ?? '').replace(/,/g, '.').match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

function ocrClock(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  // Try standard clock first (e.g. 5:00 AM, 13:30, 05:27:00)
  if (raw.includes(':') || /AM|PM/i.test(raw)) {
    const parsed = parseClockText(raw);
    if (parsed) return parsed;
  }
  // Try USPS hundredths (e.g. 05.00, 13.44)
  const compact = raw.replace(/\s+/g, '');
  if (/^\d{1,2}\.\d{2}$/.test(compact)) {
    const fromUsps = uspsToClock(compact);
    if (fromUsps) return fromUsps;
  }
  // Try 3-4 digit clock (e.g. 0500, 1330)
  if (/^\d{3,4}$/.test(compact)) {
    const padded = compact.padStart(4, '0');
    return parseClockText(`${padded.slice(0, 2)}:${padded.slice(2)}`) || '';
  }
  return parseClockText(raw) || '';
}

/**
 * Matches both same-line ("Begin Tour: 05.00") AND multi-line LiteBlue tables ("Begin Tour\n05.00")
 */
function ocrMatchUsps(text, labelPatterns, kind = 'clock') {
  const timeToken = '([0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?:\\s*[AP]M)?|[0-9]{1,2}\\.[0-9]{2}|[0-2][0-9][0-5][0-9])';
  const numToken = '([0-9]{1,3}(?:[.,][0-9]{1,2})?)';
  const token = kind === 'clock' ? timeToken : numToken;

  for (const label of labelPatterns) {
    // Allow colon/dash/spaces OR a single newline between label and value
    const rx = new RegExp(`(?:^|\\n|\\b)(?:${label})(?:[ \\t]*[:#\\-]?[ \\t]*|[ \\t]*\\n[ \\t]*)${token}`, 'i');
    const m = text.match(rx);
    if (m && m[1]) {
      const parsed = kind === 'clock' ? ocrClock(m[1]) : ocrNumber(m[1]);
      if (kind === 'clock' && parsed) return parsed;
      if (kind !== 'clock' && parsed != null) return parsed;
    }
  }
  return kind === 'clock' ? '' : null;
}

function parseOcrReviewedText() {
  const rawText = document.getElementById('ocrRawText')?.value || '';
  const clean = rawText
    .replace(/\r/g, '\n')
    .replace(/[|]/g, ' ')
    .replace(/\n{3,}/g, '\n\n');

  const dateMatch =
    clean.match(/\b(20\d{2})[-\/.](\d{1,2})[-\/.](\d{1,2})\b/) ||
    clean.match(/\b(\d{1,2})[-\/.](\d{1,2})[-\/.](20\d{2})\b/);
  let date = '';
  if (dateMatch) {
    if (dateMatch[1].length === 4) {
      date = `${dateMatch[1]}-${pad(Number(dateMatch[2]))}-${pad(Number(dateMatch[3]))}`;
    } else {
      date = `${dateMatch[3]}-${pad(Number(dateMatch[1]))}-${pad(Number(dateMatch[2]))}`;
    }
  }

  const fallbackDate = document.getElementById('ocrComparisonDate')?.value || document.getElementById('workDate')?.value || todayIso();

  const bt = ocrMatchUsps(clean, ['BEGIN\\s*TOUR', 'BT', 'BEGIN\\s*WORK'], 'clock');
  const ol = ocrMatchUsps(clean, ['OUT\\s*(?:TO\\s*)?LUNCH', 'LUNCH\\s*OUT', 'OL'], 'clock');
  const il = ocrMatchUsps(clean, ['IN\\s*(?:FROM\\s*)?LUNCH', 'LUNCH\\s*IN', 'IL'], 'clock');
  const et = ocrMatchUsps(clean, ['END\\s*TOUR', 'ET', 'END\\s*WORK'], 'clock');

  const regularRaw = ocrMatchUsps(clean, [
    '(?:52[\\s\\-]*)?WORK(?:ED)?\\s*HOURS?(?:\\s*TOTAL)?',
    'REG(?:ULAR)?(?:\\s*HOURS?)?(?:\\s*TOTAL)?',
    'STRAIGHT(?:\\s*TIME)?(?:\\s*TOTAL)?'
  ], 'number');

  const holWork = ocrMatchUsps(clean, [
    '(?:57[\\s\\-]*)?HOLIDAY[\\s\\-]*WORK(?:ED)?(?:\\s*(?:PAY|HOURS?))?'
  ], 'number');

  const regular = regularRaw != null ? regularRaw : holWork;

  const ot = ocrMatchUsps(clean, [
    '(?:53[\\s\\-]*)?OVERTIME(?:\\s*HOURS?)?',
    'OT\\s*HOURS?',
    '\\bOT\\b'
  ], 'number');

  const pot = ocrMatchUsps(clean, [
    '(?:43[\\s\\-]*)?PENALTY\\s*(?:OVERTIME|OT)(?:\\s*HOURS?)?',
    '\\bPOT\\b'
  ], 'number');

  const night = ocrMatchUsps(clean, [
    '(?:54[\\s\\-]*)?NIGHT\\s*(?:WORK|DIFFERENTIAL|DIFF|HOURS?)(?:\\s*TOTAL)?',
    '\\bND\\b'
  ], 'number');

  const holiday = ocrMatchUsps(clean, [
    '(?:(?:28|106)[\\s\\-]*)?HOLIDAY[\\s\\-]*(?:ANNUAL\\s*LEAVE|AL)(?:[\\s\\-]*(?:LEAVE\\s*)?(?:EXCHANGE|EXCH))?(?:\\s*HOURS?)?',
    '(?:28|106)[\\s\\-]*(?:AL|ANNUAL\\s*LEAVE)[\\s\\-]*(?:EXCHANGE|EXCH)',
    '(?:58[\\s\\-]*)?HOLIDAY[\\s\\-]*LEAVE(?:[\\s\\-]*PAY)?(?:\\s*HOURS?)?'
  ], 'number');

  const leave = ocrMatchUsps(clean, [
    '(?:55|56)[\\s\\-]*(?:ANNUAL|SICK)\\s*LEAVE',
    '(?:ANNUAL|SICK)\\s*LEAVE(?:\\s*HOURS?)?',
    '(?!HOLIDAY\\s*)\\b(?:55|56)[\\s\\-]*LEAVE(?:\\s*HOURS?)?'
  ], 'number');

  const values = {
    date: date || fallbackDate,
    bt: bt ? formatUspsFromClock(bt) : '',
    ol: ol ? formatUspsFromClock(ol) : '',
    il: il ? formatUspsFromClock(il) : '',
    et: et ? formatUspsFromClock(et) : '',
    regular, ot, pot, night, leave, holiday
  };

  const ids = {
    date: 'ocrDate', bt: 'ocrBt', ol: 'ocrOl', il: 'ocrIl', et: 'ocrEt',
    regular: 'ocrRegular', ot: 'ocrOt', pot: 'ocrPot', night: 'ocrNight', leave: 'ocrLeave', holiday: 'ocrHoliday'
  };
  for (const [key, id] of Object.entries(ids)) {
    const el = document.getElementById(id);
    if (el) el.value = values[key] ?? '';
  }

  const status = document.getElementById('ocrStatus');
  if (status) status.textContent = 'Values extracted into fields. Review any field, then tap Compare with TourClicks.';

  // Extract ePayroll Leave Status balances (Available AL / Current SL / WWL) if present in screenshot text
  const availAl = ocrMatchUsps(clean, [
    'ANNUAL\\s*LEAVE[^\\n]{0,60}AVAIL(?:ABLE)?(?:\\s*BAL(?:ANCE)?)?',
    'AVAIL(?:ABLE)?\\s*(?:ANNUAL\\s*LEAVE|AL)(?:\\s*BAL(?:ANCE)?)?'
  ], 'number');
  const curSl = ocrMatchUsps(clean, [
    'SICK\\s*LEAVE[^\\n]{0,60}(?:CURRENT|AVAIL(?:ABLE)?)(?:\\s*BAL(?:ANCE)?)?',
    '(?:CURRENT|AVAIL(?:ABLE)?)\\s*(?:SICK\\s*LEAVE|SL)(?:\\s*BAL(?:ANCE)?)?'
  ], 'number');
  const curWwl = ocrMatchUsps(clean, [
    'WOUNDED\\s*WARRIOR(?:S)?(?:\\s*LEAVE)?[^\\n]{0,60}(?:CURRENT|AVAIL(?:ABLE)?)(?:\\s*BAL(?:ANCE)?)?'
  ], 'number');
  const syncBtn = document.getElementById('sendOcrToLeaveSyncBtn');
  if (availAl != null || curSl != null || curWwl != null) {
    ocrLastEpayrollBalances = { date: values.date, al: availAl, sl: curSl, wwl: curWwl };
    if (syncBtn) {
      const parts = [];
      if (availAl != null) parts.push(`AL ${Number(availAl).toFixed(2)}h`);
      if (curSl != null) parts.push(`SL ${Number(curSl).toFixed(2)}h`);
      syncBtn.textContent = `Send to Leave Sync (${parts.join(' / ') || 'WWL'})`;
      syncBtn.classList.remove('hidden');
    }
  } else {
    ocrLastEpayrollBalances = null;
    syncBtn?.classList.add('hidden');
  }

  return values;
}

function ocrFieldValues() {
  const num = id => {
    const v = String(document.getElementById(id)?.value ?? '').trim();
    return v === '' ? null : Number(v.replace(',', '.'));
  };
  return {
    date: document.getElementById('ocrDate')?.value || document.getElementById('ocrComparisonDate')?.value || todayIso(),
    bt: ocrClock(document.getElementById('ocrBt')?.value),
    ol: ocrClock(document.getElementById('ocrOl')?.value),
    il: ocrClock(document.getElementById('ocrIl')?.value),
    et: ocrClock(document.getElementById('ocrEt')?.value),
    regular: num('ocrRegular'),
    ot: num('ocrOt'),
    pot: num('ocrPot'),
    night: num('ocrNight'),
    leave: num('ocrLeave'),
    holiday: num('ocrHoliday')
  };
}

function comparisonRow(label, ocrVal, tcVal, kind = 'number') {
  let status = 'missing', detail = 'Not in screenshot / left blank', deltaSeconds = null;
  if (ocrVal !== null && ocrVal !== '') {
    if (tcVal === null || tcVal === '') {
      const disp = kind === 'clock' ? `${formatUspsFromClock(ocrVal)} (${formatClockShort(ocrVal)})` : Number(ocrVal).toFixed(2);
      status = 'difference';
      detail = `TourClicks has no value; screenshot shows ${disp}`;
    } else if (kind === 'clock') {
      const a = secondsOf(ocrVal), b = secondsOf(tcVal);
      deltaSeconds = a == null || b == null ? null : Math.abs(a - b);
      const dispOcr = `${formatUspsFromClock(ocrVal)} (${formatClockShort(ocrVal)})`;
      const dispTc = `${formatUspsFromClock(tcVal)} (${formatClockShort(tcVal)})`;
      if (deltaSeconds === 0) {
        status = 'match';
        detail = `Exact match: ${dispOcr}`;
      } else if (deltaSeconds !== null && deltaSeconds <= 90) {
        status = 'close';
        detail = `Small clock variance (${deltaSeconds}s): Screenshot ${dispOcr} vs TourClicks ${dispTc}`;
      } else {
        status = 'difference';
        detail = `Screenshot ${dispOcr} vs TourClicks ${dispTc}${deltaSeconds != null ? ` (${deltaSeconds}s)` : ''}`;
      }
    } else {
      const same = Math.abs(Number(ocrVal) - Number(tcVal)) <= 0.011;
      status = same ? 'match' : 'difference';
      detail = same
        ? `Match: ${Number(ocrVal).toFixed(2)} h`
        : `Screenshot ${Number(ocrVal).toFixed(2)} h vs TourClicks ${Number(tcVal).toFixed(2)} h`;
    }
  }
  return { label, status, detail, ocrValue: ocrVal, janusValue: tcVal, deltaSeconds };
}

function compareOcrValues() {
  const v = ocrFieldValues();
  const date = v.date;
  const day = getDay(date);
  const c = calcDay(day);
  const hCalc = calcHolidayForDate(date);
  const absenceLeave = state.leaves.filter(l => l.date === date && leaveCharge(l) !== 'holiday').reduce((sum, l) => sum + Number(l.hours || 0), 0);
  const holHours = hCalc?.isActive
    ? (hCalc.exchange ? Number(hCalc.alCreditHours || 0) : Number(hCalc.totalHolidayLeaveCode58 || 0))
    : 0;
  // If user pasted 8.00 into Leave h instead of Holiday h on an unworked holiday with 0 AL/SL leave, match cleanly
  const leaveTarget = (v.holiday == null && v.leave != null && absenceLeave === 0 && hCalc?.isActive && !day.beginTour)
    ? holHours
    : absenceLeave;
  const tc = {
    bt: day.beginTour || '',
    ol: day.outLunch || '',
    il: day.inLunch || '',
    et: day.endTour || '',
    regular: Number(c.straight || 0),
    ot: Number(c.regularOt || 0),
    pot: Number(c.penaltyOt || 0),
    night: Number(c.nightHours || 0),
    leave: leaveTarget,
    holiday: holHours
  };

  const holLabel = hCalc?.isActive && hCalc.exchange
    ? `Holiday AL Exchange (Code ${hCalc.exchangeCode})`
    : 'Holiday Leave / Pay (Code 58)';

  const rows = [
    comparisonRow('Begin Tour', v.bt, tc.bt, 'clock'),
    comparisonRow('Out Lunch', v.ol, tc.ol, 'clock'),
    comparisonRow('In Lunch', v.il, tc.il, 'clock'),
    comparisonRow('End Tour', v.et, tc.et, 'clock'),
    comparisonRow('Regular / straight hours', v.regular, tc.regular),
    comparisonRow('Overtime', v.ot, tc.ot),
    comparisonRow('Penalty overtime', v.pot, tc.pot),
    comparisonRow('Night differential', v.night, tc.night),
    comparisonRow('Leave', v.leave, tc.leave),
    comparisonRow(holLabel, v.holiday, tc.holiday)
  ];
  ocrLastDifferences = rows;

  const results = document.getElementById('ocrComparisonResults');
  if (results) {
    results.innerHTML = `
      <div class="ocr-result-summary">
        <b>${rows.filter(r => r.status === 'difference').length} differences</b>
        <span>${rows.filter(r => r.status === 'close').length} small clock variances</span>
        <span>${rows.filter(r => r.status === 'match').length} matches</span>
        <span class="muted">${rows.filter(r => r.status === 'missing').length} blank</span>
      </div>
      <div class="ocr-result-list">
        ${rows.map(r => `
          <div class="ocr-result-row ${r.status}">
            <span class="ocr-result-icon">${r.status === 'match' ? '✓' : r.status === 'close' ? '~' : r.status === 'difference' ? '!' : '·'}</span>
            <div><b>${escHtml(r.label)}</b><div class="smalltext">${escHtml(r.detail)}</div></div>
          </div>
        `).join('')}
      </div>
      <div class="footer-note"><b>Clock-source note:</b> Differences of 90 seconds or less between your phone clock and USPS clock rings are labeled as a <b>Small clock variance</b> for review rather than a discrepancy.</div>
    `;
  }
  const saveBtn = document.getElementById('saveOcrComparison');
  if (saveBtn) saveBtn.disabled = false;
  return { values: v, janus: tc, rows };
}

function renderOcrCanvas() {
  const canvas = document.getElementById('ocrCanvas');
  const wrap = document.getElementById('ocrCanvasWrap');
  if (!canvas || !ocrImage) return;

  const left = Number(document.getElementById('ocrCropLeft').value) / 100;
  const top = Number(document.getElementById('ocrCropTop').value) / 100;
  const right = Number(document.getElementById('ocrCropRight').value) / 100;
  const bottom = Number(document.getElementById('ocrCropBottom').value) / 100;

  if (right <= left + 0.05 || bottom <= top + 0.05) {
    document.getElementById('ocrStatus').textContent = 'Adjust crop sliders so a visible area remains.';
    return;
  }

  const sx = Math.round(ocrImage.naturalWidth * left);
  const sy = Math.round(ocrImage.naturalHeight * top);
  const sw = Math.max(1, Math.round(ocrImage.naturalWidth * (right - left)));
  const sh = Math.max(1, Math.round(ocrImage.naturalHeight * (bottom - top)));
  const rot = mod(ocrRotation, 360);
  const max = 1600;
  const scale = Math.min(1, max / Math.max(sw, sh));
  const cw = Math.max(1, Math.round((rot % 180 ? sh : sw) * scale));
  const ch = Math.max(1, Math.round((rot % 180 ? sw : sh) * scale));

  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, cw, ch);
  ctx.save();
  ctx.translate(cw / 2, ch / 2);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(ocrImage, sx, sy, sw, sh, (-sw * scale) / 2, (-sh * scale) / 2, sw * scale, sh * scale);
  ctx.restore();

  wrap?.classList.add('has-image');
  ocrEvidenceData = canvas.toDataURL('image/jpeg', 0.86);
  document.getElementById('ocrStatus').textContent = `Prepared ${cw} × ${ch} region. Tap "Recognize text (OCR)" to run on-device OCR.`;
}

/**
 * Produces an enhanced canvas (upscaled, dark-mode auto-inverted, high-contrast) for Tesseract OCR.
 */
function buildPreprocessedOcrCanvas(sourceCanvas, enhance) {
  const factor = sourceCanvas.width < 1100 ? 1.75 : 1;
  const w = Math.round(sourceCanvas.width * factor);
  const h = Math.round(sourceCanvas.height * factor);
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(sourceCanvas, 0, 0, w, h);

  if (!enhance) return out;

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  let lumaSum = 0;
  const pixelCount = w * h;
  for (let i = 0; i < d.length; i += 4) {
    lumaSum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  }
  const invert = (lumaSum / Math.max(1, pixelCount)) < 115;

  for (let i = 0; i < d.length; i += 4) {
    let gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (invert) gray = 255 - gray;
    // Contrast stretch centered around 148 so dark digits pop and pale gray backgrounds turn clean white
    let stretched = (gray - 140) * 1.55 + 148;
    stretched = Math.max(0, Math.min(255, Math.round(stretched)));
    d[i] = stretched;
    d[i + 1] = stretched;
    d[i + 2] = stretched;
    d[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
  return out;
}

function loadOcrImage(file) {
  if (!file) return;
  const label = document.getElementById('ocrFileNameLabel');
  if (label) label.textContent = `Selected: ${file.name}`;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      ocrImage = img;
      ocrRotation = 0;
      document.getElementById('ocrCropLeft').value = 0;
      document.getElementById('ocrCropTop').value = 0;
      document.getElementById('ocrCropRight').value = 100;
      document.getElementById('ocrCropBottom').value = 100;
      renderOcrCanvas();
    };
    img.onerror = () => {
      document.getElementById('ocrStatus').textContent = 'Could not decode this image file.';
      showToast('Could not decode that screenshot.', 'bad');
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

async function runBrowserOcr() {
  const sourceCanvas = document.getElementById('ocrCanvas');
  if (!ocrImage || !sourceCanvas) {
    showToast('Select a LiteBlue screenshot first, or paste text directly.', 'warn');
    return;
  }

  const runBtn = document.getElementById('runOcr');
  const status = document.getElementById('ocrStatus');
  const progWrap = document.getElementById('ocrProgressWrap');
  const progBar = document.getElementById('ocrProgressBar');

  runBtn.disabled = true;
  progWrap?.classList.remove('hidden');
  if (progBar) progBar.style.width = '8%';
  status.textContent = 'Loading on-device WebAssembly OCR engine...';

  try {
    const Tesseract = await loadTesseractScript();
    const enhance = Boolean(document.getElementById('ocrEnhanceContrast')?.checked);
    const preparedCanvas = buildPreprocessedOcrCanvas(sourceCanvas, enhance);

    const result = await Tesseract.recognize(preparedCanvas, 'eng', {
      logger: m => {
        if (m && typeof m.progress === 'number') {
          const pct = Math.max(10, Math.round(m.progress * 100));
          if (progBar) progBar.style.width = `${pct}%`;
          status.textContent = `${m.status || 'Recognizing text'}: ${pct}%`;
        }
      }
    });

    const recognized = (result?.data?.text || '').trim();
    document.getElementById('ocrRawText').value = recognized;
    if (progBar) progBar.style.width = '100%';
    parseOcrReviewedText();
    status.textContent = recognized
      ? 'On-device OCR complete. Review extracted values on the right, then compare.'
      : 'No readable text found — try cropping tighter around the timecard numbers.';
    showToast('OCR complete — values extracted for review.', 'good');
  } catch (err) {
    console.error('Web OCR error:', err);
    status.textContent = err?.message || 'OCR could not run. You can still paste recognized text manually.';
    showToast(status.textContent, 'warn');
  } finally {
    runBtn.disabled = false;
    setTimeout(() => progWrap?.classList.add('hidden'), 1200);
  }
}

function renderComparisonHistory() {
  const target = document.getElementById('ocrComparisonHistory');
  if (!target) return;
  const list = [...(state.comparisons || [])].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  if (!list.length) {
    target.innerHTML = '<div class="muted smalltext">No reviewed comparisons saved yet.</div>';
    return;
  }
  target.innerHTML = `<div class="comparison-history-list">${list.map(item => `
    <div class="comparison-history-item">
      <div class="row between">
        <div>
          <b>${escHtml(item.type === 'epayroll' ? 'ePayroll' : 'Virtual Timecard')} — ${escHtml(item.date)}</b>
          <div class="smalltext muted">Saved ${new Date(item.createdAt).toLocaleString()}</div>
        </div>
        <span class="tag">${(item.rows || []).filter(r => r.status === 'difference').length} diff · ${(item.rows || []).filter(r => r.status === 'close').length} variance</span>
      </div>
      <div class="comparison-history-grid">
        ${(item.rows || []).filter(r => r.status !== 'missing').map(r => `<span class="${r.status}">${escHtml(r.label)}: ${escHtml(r.detail)}</span>`).join('')}
      </div>
      <div class="leave-entry-actions">
        <button class="btn small secondary" type="button" data-open-comparison="${item.id}">Load</button>
        <button class="btn small danger" type="button" data-delete-comparison="${item.id}">Delete</button>
      </div>
    </div>
  `).join('')}</div>`;
}

function saveReviewedComparison() {
  if (!ocrLastDifferences.length) {
    showToast('Tap Compare with TourClicks first.', 'warn');
    return;
  }
  const checked = compareOcrValues();
  const record = {
    id: uid(),
    type: document.getElementById('ocrRecordType').value,
    date: checked.values.date,
    createdAt: new Date().toISOString(),
    rawText: document.getElementById('ocrRawText').value,
    values: checked.values,
    janus: checked.janus,
    rows: checked.rows,
    imageDataUrl: ocrEvidenceData || '',
    imageName: document.getElementById('ocrImageInput').files?.[0]?.name || ''
  };
  state.comparisons.push(record);
  state.entries.push({
    id: uid(),
    date: record.date,
    time: nowTime(),
    type: 'OCR comparison',
    text: `${record.type === 'epayroll' ? 'ePayroll' : 'Virtual Timecard'} comparison saved: ${record.rows.filter(r => r.status === 'difference').length} differences, ${record.rows.filter(r => r.status === 'close').length} small clock variances, ${record.rows.filter(r => r.status === 'match').length} matches.`,
    images: record.imageDataUrl ? [{ name: record.imageName || 'ocr-screenshot.jpg', data: record.imageDataUrl }] : [],
    createdAt: record.createdAt
  });
  queueSave();
  renderComparisonHistory();
  showToast('Comparison saved to history & daily timeline.', 'good');
}

function openSavedComparison(id) {
  const item = state.comparisons.find(c => c.id === id);
  if (!item) return;
  if (typeof switchReportsTab === 'function') switchReportsTab('ocr');
  document.getElementById('ocrRecordType').value = item.type;
  document.getElementById('ocrComparisonDate').value = item.date;
  document.getElementById('ocrRawText').value = item.rawText || '';
  const ids = {
    date: 'ocrDate', bt: 'ocrBt', ol: 'ocrOl', il: 'ocrIl', et: 'ocrEt',
    regular: 'ocrRegular', ot: 'ocrOt', pot: 'ocrPot', night: 'ocrNight', leave: 'ocrLeave', holiday: 'ocrHoliday'
  };
  for (const [key, id2] of Object.entries(ids)) {
    const val = item.values?.[key];
    document.getElementById(id2).value = key !== 'date' && typeof val === 'string' && val.includes(':')
      ? formatUspsFromClock(val)
      : (val ?? '');
  }
  compareOcrValues();
  document.getElementById('ocrComparisonPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
