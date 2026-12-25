/* ==========================================================================
   TourClicks 2.0 — Core State, IndexedDB, USPS Time & Weekly 40h/56h Engine
   ========================================================================== */
'use strict';

const TC_VERSION = '2.1.0';
// Keep DB_NAME='janus-timebook-db' so existing IndexedDB records & JSON backups migrate 100% intact
const DB_NAME = 'janus-timebook-db';
const DB_VERSION = 2;
const STORE = 'state';
const STATE_KEY = 'appState';

const pad = n => String(n).padStart(2, '0');
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = s => {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
};
const todayIso = () => isoDate(new Date());
const addDays = (date, n) => {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
};
const addDaysIso = (iso, n) => isoDate(addDays(parseDate(iso), n));
const dateDiff = (a, b) => Math.round((parseDate(a) - parseDate(b)) / 86400000);
const mod = (n, m) => ((n % m) + m) % m;
const escHtml = s => String(s ?? '').replace(/[&<>'"]/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
}[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

const PROFILE_DEFAULTS = {
  firstName: '', middleInitial: '', lastName: '', ein: '',
  craft: 'Maintenance', union: 'APWU', careerStatus: 'Career',
  position: '', payLevel: '', payStep: '', levelStep: '', hourlyPayRate: '',
  installation: '', facilityType: '', workLocation: '',
  city: '', stateCode: 'PR', zip: '', financeNumber: '', supervisor: ''
};

const RETIREMENT_DEFAULTS = {
  enabled: false,
  targetDate: '',
  targetTime: '',
  label: 'Countdown to Retirement',
  position: 'bottom' // 'bottom' (below Lunch Timer) | 'top' (very top of Today)
};

const SUPPORT_DEFAULTS = {
  email: 'Ausuba3D@gmail.com',
  linksUrl: 'https://linktr.ee/ausuba3d',
  coffeeUrl: 'https://buymeacoffee.com/Ausuba3D',
  githubUrl: 'https://github.com/Ausuba3D/TourClicks'
};

const TIMER_DEFAULTS = {
  lunch: { active: false, startedAt: null, accumulatedMs: 0, durationMinutes: 30, preset: '30', alertedRunAt: 0 }
};

const HOLIDAY_POLICY_DEFAULTS = {
  holidayLeaveMode: 'auto', // 'auto' (Career = paid Code 58, Noncareer = 0h unless overridden), 'always', 'off'
  scheduleAwareDesignated: true,
  defaultHolidayHours: 8,
  defaultExchangeCode: '28'
};

const TOUR_SCHEDULE_PRESETS = {
  tour2:   { label: 'Tour 2 · Day (5:00a–1:30p)',       start: '05:00:00', end: '13:30:00', lunchMinutes: 30, nsDays: [0, 6] },
  carrier: { label: 'Carrier / Window (7:30a–4:00p)',   start: '07:30:00', end: '16:00:00', lunchMinutes: 30, nsDays: [0, 3] },
  tour3:   { label: 'Tour 3 · Evening (2:00p–10:30p)',  start: '14:00:00', end: '22:30:00', lunchMinutes: 30, nsDays: [0, 6] },
  tour1:   { label: 'Tour 1 · Overnight (10:00p–6:30a)',start: '22:00:00', end: '06:30:00', lunchMinutes: 30, nsDays: [5, 6] }
};

const defaultScheduleByWeekday = {
  0: { isNonScheduled: true,  start: '05:00:00', end: '13:30:00', lunchMinutes: 30 },
  1: { isNonScheduled: false, start: '05:00:00', end: '13:30:00', lunchMinutes: 30 },
  2: { isNonScheduled: false, start: '05:00:00', end: '13:30:00', lunchMinutes: 30 },
  3: { isNonScheduled: false, start: '05:00:00', end: '13:30:00', lunchMinutes: 30 },
  4: { isNonScheduled: false, start: '05:00:00', end: '13:30:00', lunchMinutes: 30 },
  5: { isNonScheduled: false, start: '05:00:00', end: '13:30:00', lunchMinutes: 30 },
  6: { isNonScheduled: true,  start: '05:00:00', end: '13:30:00', lunchMinutes: 30 }
};

const defaultSchedule = {
  0: { work: false, start: '05:00:00', end: '13:30:00' },
  1: { work: true,  start: '05:00:00', end: '13:30:00' },
  2: { work: true,  start: '05:00:00', end: '13:30:00' },
  3: { work: true,  start: '05:00:00', end: '13:30:00' },
  4: { work: true,  start: '05:00:00', end: '13:30:00' },
  5: { work: true,  start: '05:00:00', end: '13:30:00' },
  6: { work: false, start: '05:00:00', end: '13:30:00' }
};

const DEFAULT_STATE = {
  settings: {
    schemaVersion: 7,
    setupComplete: false,
    uiMode: 'simple',
    simpleTimeFormat: 'usps',
    retirement: RETIREMENT_DEFAULTS,
    scheduleByWeekday: defaultScheduleByWeekday,
    schedule: defaultSchedule,
    lunchMinutes: 30,
    autoServiceDay: true,
    holidayPolicy: HOLIDAY_POLICY_DEFAULTS,
    alRate: 6,
    slRate: 4,
    alBonus: 4,
    advancedAl: 160,
    openingAl: 0,
    openingSl: 0,
    baselineAlUsed: 0,
    baselineSlUsed: 0,
    balanceDate: todayIso(),
    leaveYearStart: '2026-01-10',
    leaveYearEnd: '2027-01-08',
    fmlaEntitlement: 480,
    penaltyExclusionStart: '',
    penaltyExclusionEnd: '',
    payAnchors: [{ year: 2026, pp: 1, start: '2025-12-13', count: 27 }],
    profile: PROFILE_DEFAULTS,
    support: SUPPORT_DEFAULTS,
    reportPrivacy: 'union',
    ps3971: { payLocation: '', daCode: '', contact: '', doNotCall: false },
    ps1260: { payLocation: '', route: '', operationNo: '' },
    lastBackupAt: ''
  },
  timers: TIMER_DEFAULTS,
  days: {},
  entries: [],
  leaves: [],
  fmlaCases: [],
  holidays: [],
  comparisons: []
};

let state = structuredClone(DEFAULT_STATE);
let saveTimer = null;

/* Non-Blocking Toast Notifications */
function showToast(message, kind = 'info', durationMs = 3400) {
  const stack = document.getElementById('toastStack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = `<span>${escHtml(message)}</span>`;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, durationMs);
}

/* Theme & UI Density Management (Simple vs. Full Mode) */
function getTheme() {
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('tourclicks-theme', next); } catch (_) {}
  const meta = document.getElementById('metaThemeColor');
  if (meta) meta.setAttribute('content', next === 'light' ? '#0F172A' : '#121215');
  const sun = document.getElementById('themeIconSun');
  const moon = document.getElementById('themeIconMoon');
  if (sun && moon) {
    // When dark, show sun icon (tap for Postal Cobalt light); when light, show moon icon
    sun.classList.toggle('hidden', next === 'light');
    moon.classList.toggle('hidden', next === 'dark');
  }
}

function getUiMode() {
  return document.documentElement.getAttribute('data-ui-mode') === 'full' ? 'full' : 'simple';
}

function applyUiMode(mode) {
  const next = mode === 'full' ? 'full' : 'simple';
  document.documentElement.setAttribute('data-ui-mode', next);
  try { localStorage.setItem('tourclicks-ui-mode', next); } catch (_) {}
  if (state && state.settings) state.settings.uiMode = next;
  const label = document.getElementById('uiModeToggleText');
  if (label) label.textContent = next === 'full' ? 'Full' : 'Simple';
  const btn = document.getElementById('uiModeToggleBtn');
  if (btn) {
    btn.classList.toggle('is-full', next === 'full');
    btn.setAttribute('aria-pressed', next === 'full' ? 'true' : 'false');
    btn.title = next === 'full'
      ? 'Full view active (all fields & metrics shown) — tap for Simple view'
      : 'Simple view active (clean essentials) — tap for Full view';
  }
  const sel = document.getElementById('setUiModeSelect');
  if (sel && sel.value !== next) sel.value = next;
}

function getSimpleTimeFormat() {
  return document.documentElement.getAttribute('data-simple-time') === 'clock' ? 'clock' : 'usps';
}

function applySimpleTimeFormat(fmt) {
  const next = fmt === 'clock' ? 'clock' : 'usps';
  document.documentElement.setAttribute('data-simple-time', next);
  try { localStorage.setItem('tourclicks-simple-time', next); } catch (_) {}
  if (state && state.settings) state.settings.simpleTimeFormat = next;
  document.getElementById('simpleFmtUspsBtn')?.classList.toggle('active', next === 'usps');
  document.getElementById('simpleFmtClockBtn')?.classList.toggle('active', next === 'clock');
}

/* Clock & USPS Hundredths Math (1 USPS hundredth = 36 seconds) */
function parseClockText(value) {
  if (value == null) return null;
  let s = String(value).trim().toUpperCase();
  if (!s) return null;
  s = s.replace(/\s+/g, ' ');
  let ampm = '';
  const ap = s.match(/\s*(A\.?M\.?|P\.?M\.?|A|P)$/);
  if (ap) {
    ampm = ap[1].startsWith('P') ? 'PM' : 'AM';
    s = s.slice(0, ap.index).trim();
  }
  let h, m = 0, sec = 0;
  if (s.includes(':')) {
    const p = s.split(':');
    if (p.length < 2 || p.length > 3) return null;
    h = Number(p[0]); m = Number(p[1]); sec = p.length === 3 ? Number(p[2]) : 0;
  } else if (/^\d{3,4}$/.test(s)) {
    h = Number(s.slice(0, -2)); m = Number(s.slice(-2));
  } else if (/^\d{1,2}$/.test(s)) {
    h = Number(s);
  } else {
    return null;
  }
  if (!Number.isInteger(h) || !Number.isInteger(m) || !Number.isFinite(sec) || m < 0 || m > 59 || sec < 0 || sec >= 60) return null;
  if (ampm) {
    if (h < 1 || h > 12) return null;
    if (ampm === 'AM' && h === 12) h = 0;
    if (ampm === 'PM' && h !== 12) h += 12;
  } else if (h < 0 || h > 23) {
    return null;
  }
  return `${pad(h)}:${pad(m)}:${pad(Math.round(sec))}`;
}

function minutesOf(t) {
  const c = parseClockText(t);
  if (!c) return null;
  const [h, m, s] = c.split(':').map(Number);
  return h * 60 + m + s / 60;
}

function secondsOf(t) {
  const m = minutesOf(t);
  return m == null ? null : Math.round(m * 60);
}

function formatClock(t) {
  const c = parseClockText(t);
  if (!c) return '';
  let [h, m, s] = c.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${pad(m)}:${pad(s)} ${ap}`;
}

function formatClockShort(t) {
  const c = parseClockText(t);
  if (!c) return '';
  let [h, m, s] = c.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return s === 0 ? `${h}:${pad(m)} ${ap}` : `${h}:${pad(m)}:${pad(s)} ${ap}`;
}

function formatUspsFromClock(t) {
  const sec = secondsOf(t);
  if (sec == null) return '';
  const hundredths = Math.round(sec / 36);
  return `${pad(Math.floor(hundredths / 100))}.${pad(hundredths % 100)}`;
}

function uspsToClock(v) {
  if (v == null || String(v).trim() === '') return null;
  const n = Number(String(v).trim().replace(',', '.'));
  if (!isFinite(n) || n < 0 || n >= 24) return null;
  let sec = Math.round(n * 3600);
  if (sec >= 86400) sec = 86399;
  const h = Math.floor(sec / 3600); sec %= 3600;
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function fmtMinutes(m) {
  if (m == null || !isFinite(m)) return '--';
  const sign = m < 0 ? '-' : '';
  const totalSec = Math.round(Math.abs(m) * 60);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return secs > 0 ? `${sign}${hrs} hr ${pad(mins)} min ${pad(secs)}s` : `${sign}${hrs} hr ${pad(mins)} min`;
}

/**
 * Converts minutes to USPS hundredths of an hour (0.01 hr = 36 seconds, 0.10 hr = 6 minutes).
 */
function minutesToUspsHours(m) {
  if (m == null || !isFinite(m)) return null;
  const sign = m < 0 ? -1 : 1;
  const totalSec = Math.round(Math.abs(m) * 60);
  return sign * (Math.round(totalSec / 36) / 100);
}

/**
 * Formats any minute duration (< 60m or >= 60m) into both Hours+Minutes and USPS Hundredths.
 * Example: 75 -> { hrMin: "1 hr 15 min", minLabel: "75 min", usps: "1.25 hr", combined: "1 hr 15 min · 1.25 hr" }
 * Example: 45 -> { hrMin: "0 hr 45 min", minLabel: "45 min", usps: "0.75 hr", combined: "0 hr 45 min · 0.75 hr" }
 */
function formatDurationParts(m, { signed = false } = {}) {
  if (m == null || !isFinite(m)) return { hrMin: '--', minLabel: '--', usps: '--', sub: '' };
  const isNeg = m < -0.008;
  const isPos = m > 0.008;
  const prefix = signed ? (isNeg ? '-' : isPos ? '+' : '') : (isNeg ? '-' : '');
  const absSec = Math.round(Math.abs(m) * 60);
  const totalMin = Math.round(absSec / 60);
  const hrs = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  const uspsVal = Math.round(absSec / 36) / 100;

  const hrMin = `${prefix}${hrs} hr ${pad(remMin)} min`;
  const minLabel = `${prefix}${totalMin} min`;
  const usps = `${prefix}${uspsVal.toFixed(2)} hr`;
  const sub = hrs > 0 ? `${usps} (${totalMin}m)` : `${usps} · ${minLabel}`;
  return { hrMin, minLabel, usps, sub, totalMin, hrs, remMin, uspsVal };
}

function varianceDetailParts(delta) {
  if (delta == null || !isFinite(delta)) return { primary: '--', sub: '' };
  if (Math.abs(delta) < 0.5) return { primary: 'On time', sub: '0 hr 00 min · 0.00 hr' };
  const tag = delta < 0 ? 'early' : 'late';
  const sign = delta < 0 ? '-' : '+';
  const parts = formatDurationParts(Math.abs(delta));
  return {
    primary: `${parts.hrMin} ${tag}`,
    sub: `${sign}${parts.uspsVal.toFixed(2)} hr · ${parts.totalMin} min`
  };
}

function fmtHours(h) {
  return h == null || !isFinite(h) ? '--' : `${Number(h).toFixed(2)} h`;
}

function nowTime() {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function nowTimeHm() {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function canonicalAfter(raw, previous) {
  if (raw == null) return null;
  let v = raw;
  while (v < previous) v += 1440;
  return v;
}

function canonicalNear(raw, anchor) {
  let v = raw;
  if (anchor == null) return v;
  while (v < anchor - 720) v += 1440;
  while (v > anchor + 720) v -= 1440;
  return v;
}

function signedDelta(actual, scheduled) {
  if (actual == null || scheduled == null) return null;
  let delta = actual - scheduled;
  while (delta > 720) delta -= 1440;
  while (delta < -720) delta += 1440;
  return delta;
}

function varianceText(delta) {
  if (delta == null) return '--';
  const rounded = Math.round(Math.abs(delta));
  if (Math.abs(delta) < 0.5) return 'On time';
  return delta < 0 ? `${rounded} min early` : `${rounded} min late`;
}

function overlap(a1, a2, b1, b2) {
  return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
}

function nightMinutesForSegments(segments) {
  let total = 0;
  for (const [start, end] of segments) {
    const first = Math.floor(start / 1440) - 1, last = Math.floor(end / 1440) + 1;
    for (let d = first; d <= last; d++) {
      total += overlap(start, end, d * 1440, d * 1440 + 360);
      total += overlap(start, end, d * 1440 + 1080, d * 1440 + 1440);
    }
  }
  return total;
}

/* IndexedDB Load & Save */
function openDb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE);
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function loadState() {
  try {
    const db = await openDb();
    state = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const rq = tx.objectStore(STORE).get(STATE_KEY);
      rq.onsuccess = () => resolve(rq.result || structuredClone(DEFAULT_STATE));
      rq.onerror = () => reject(rq.error);
    });
    mergeDefaults();
  } catch (e) {
    console.error('loadState failed:', e);
    state = structuredClone(DEFAULT_STATE);
  }
}

function queueSave() {
  const el = document.getElementById('saveStatus');
  if (el) el.textContent = 'Saving...';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveState, 220);
}

async function saveState() {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(state, STATE_KEY);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    const el = document.getElementById('saveStatus');
    if (el) el.textContent = 'Saved locally';
  } catch (e) {
    console.error('saveState failed:', e);
  }
}

/* Migrations & Normalization */
function migrateLegacyLeave(l) {
  if (l.reason || l.charge || l.protection) return l;
  const map = {
    'annual': { reason: 'vacation', charge: 'annual', protection: 'none' },
    'sick': { reason: 'own-illness', charge: 'sick', protection: 'none' },
    'fmla-own': { reason: 'own-illness', charge: 'unassigned', protection: 'fmla-own' },
    'fmla-dependent': { reason: 'dependent-care', charge: 'unassigned', protection: 'fmla-dependent' },
    'lwop': { reason: 'other', charge: 'lwop', protection: 'none' },
    'holiday': { reason: 'other', charge: 'holiday', protection: 'none' },
    'holiday-leave': { reason: 'other', charge: 'holiday-leave', protection: 'none' },
    'sdo': { reason: 'vacation', charge: 'none', protection: 'none', unavailable: true },
    'admin': { reason: 'other', charge: 'admin', protection: 'none' },
    'training': { reason: 'other', charge: 'other', protection: 'none' },
    'other': { reason: 'other', charge: 'other', protection: 'none' }
  };
  return { ...l, ...(map[l.type] || map.other), legacyType: l.type };
}

function normalizeWeeklyScheduleEntry(raw, weekday) {
  const fallback = defaultScheduleByWeekday[weekday];
  raw = raw || {};
  const start = parseClockText(raw.start) || fallback.start;
  const end = parseClockText(raw.end) || fallback.end;
  const lunch = Math.max(0, Math.min(180, Number(raw.lunchMinutes ?? state?.settings?.lunchMinutes ?? fallback.lunchMinutes) || 0));
  const isNonScheduled = raw.isNonScheduled != null ? Boolean(raw.isNonScheduled) : raw.work != null ? !Boolean(raw.work) : fallback.isNonScheduled;
  return { isNonScheduled, start, end, lunchMinutes: lunch };
}

function legacyWeeklySchedule() {
  const result = {};
  for (let i = 0; i < 7; i++) {
    const old = state?.settings?.schedule?.[i] || defaultSchedule[i];
    result[i] = normalizeWeeklyScheduleEntry({
      isNonScheduled: old.work === false,
      start: old.start,
      end: old.end,
      lunchMinutes: state?.settings?.lunchMinutes || 30
    }, i);
  }
  return result;
}

function weeklyScheduleForDay(weekday) {
  return normalizeWeeklyScheduleEntry(state.settings.scheduleByWeekday?.[weekday], weekday);
}

function effectiveScheduleForDate(date) {
  const weekday = parseDate(date).getDay();
  const template = weeklyScheduleForDay(weekday);
  const day = state.days?.[date];
  if (day) {
    return {
      weekday,
      isNonScheduled: day.status === 'off',
      start: parseClockText(day.schedStart) || template.start,
      end: parseClockText(day.schedEnd) || template.end,
      lunchMinutes: Number(day.lunchMinutes ?? template.lunchMinutes),
      source: day.scheduleSource || 'saved-day'
    };
  }
  return { ...template, weekday, source: 'weekly' };
}

/**
 * Classifies whether a daily/weekly schedule crosses midnight and whether the majority of
 * scheduled hours fall after midnight (USPS Tour 1 Service-Day rule: e.g. 9:00 PM – 5:30/6:00 AM
 * belongs to the ending morning's Service Day in TACS / Virtual Timecard).
 */
function classifyScheduleOvernight(sched = {}) {
  const isOff = Boolean(sched.isNonScheduled || sched.status === 'off');
  const sMin = minutesOf(sched.start ?? sched.schedStart);
  const eMin = minutesOf(sched.end ?? sched.schedEnd);
  if (isOff || sMin == null || eMin == null) {
    return { crossesMidnight: false, majorityAfterMidnight: false, preMidnightMin: 0, postMidnightMin: 0, sMin, eMin };
  }
  const crossesMidnight = eMin <= sMin;
  if (!crossesMidnight) {
    return { crossesMidnight: false, majorityAfterMidnight: false, preMidnightMin: 0, postMidnightMin: 0, sMin, eMin };
  }
  const preMidnightMin = 1440 - sMin;
  const postMidnightMin = eMin;
  const majorityAfterMidnight = postMidnightMin >= preMidnightMin;
  return { crossesMidnight: true, majorityAfterMidnight, preMidnightMin, postMidnightMin, sMin, eMin };
}

/**
 * Determines the physical calendar date (YYYY-MM-DD) on which Begin Tour (BT) occurs
 * for a timecard stored under USPS Service Day `date`.
 */
function btCalendarDateForCard(date, dayOrSched = null) {
  const day = dayOrSched && ('beginTour' in dayOrSched || 'schedStart' in dayOrSched)
    ? dayOrSched
    : state.days?.[date];
  const sched = day || dayOrSched || effectiveScheduleForDate(date);
  const info = classifyScheduleOvernight(sched);
  const bMin = day?.beginTour ? minutesOf(day.beginTour) : null;
  if (info.majorityAfterMidnight) {
    // Tour 1 on Service Day D (e.g. Sat): evening BT (>= 12:00 PM) physically happens on D - 1 (Fri night)
    if (bMin != null) return bMin >= 720 ? addDaysIso(date, -1) : date;
    return addDaysIso(date, -1);
  }
  // Midnight-start Tour 1 (e.g. 00:00 -> 08:30 on Service Day D) with early pre-midnight BT (e.g. 23:55)
  if (!sched.isNonScheduled && sched.status !== 'off' && info.sMin != null && info.sMin < 120 && bMin != null && bMin >= 1260) {
    return addDaysIso(date, -1);
  }
  return date;
}

function btEpochMsForCard(date, day) {
  if (!day?.beginTour) return null;
  const c = parseClockText(day.beginTour);
  if (!c) return null;
  const calIso = btCalendarDateForCard(date, day);
  const [y, mo, d] = calIso.split('-').map(Number);
  const [h, mi, s] = c.split(':').map(Number);
  return new Date(y, mo - 1, d, h, mi, s || 0).getTime();
}

/**
 * Resolves the smart active Service Day for `now`:
 * 1. Sticky Open Tour Lock: If an unfinished tour (BT stamped, no ET) started within [-0.5h, 15.5h],
 *    stay locked on that card across midnight so OL, IL & ET never split onto a new blank card.
 * 2. USPS Tour 1 Pre-Tour Service Day: When autoServiceDay is enabled and tomorrow's scheduled tour
 *    crosses midnight with majority hours after midnight (e.g. 9:00 PM – 6:00 AM), opening the app
 *    within 3 hours before scheduled BT targets tomorrow's USPS Service Day (matching TACS / LiteBlue).
 * 3. Standard calendar today (`isoDate(now)`).
 */
function resolveSmartActiveDate(now = new Date()) {
  const calToday = isoDate(now);
  const calYesterday = addDaysIso(calToday, -1);
  const calTomorrow = addDaysIso(calToday, 1);
  const nowMs = now.getTime();

  // 1. Check for an actively running open tour (BT stamped, ET missing)
  let bestOpen = null;
  for (const cand of [calToday, calYesterday, calTomorrow]) {
    const d = state.days?.[cand];
    if (!d || !d.beginTour || d.endTour) continue;
    const btMs = btEpochMsForCard(cand, d);
    if (btMs == null) continue;
    const elapsedHours = (nowMs - btMs) / 3600000;
    if (elapsedHours >= -0.5 && elapsedHours <= 15.5) {
      if (!bestOpen || btMs > bestOpen.btMs) {
        bestOpen = { date: cand, btMs, elapsedHours };
      }
    }
  }
  if (bestOpen) {
    return { date: bestOpen.date, reason: 'open-tour', elapsedHours: bestOpen.elapsedHours };
  }

  // 2. Pre-tour USPS Tour 1 Service-Day targeting (e.g. Friday 9:00 PM -> Saturday Service Day)
  if (state.settings?.autoServiceDay !== false) {
    const tomDay = state.days?.[calTomorrow];
    const tomComplete = Boolean(tomDay?.beginTour && tomDay?.endTour);
    if (!tomComplete) {
      const tomSched = effectiveScheduleForDate(calTomorrow);
      const tomInfo = classifyScheduleOvernight(tomSched);
      const nowMin = now.getHours() * 60 + now.getMinutes();

      const todaySched = effectiveScheduleForDate(calToday);
      const todayInfo = classifyScheduleOvernight(todaySched);
      const todayDay = state.days?.[calToday];
      const todayShiftStillPending = !todaySched.isNonScheduled &&
        !todayInfo.majorityAfterMidnight &&
        !todayDay?.endTour &&
        todayInfo.eMin != null &&
        !todayInfo.crossesMidnight &&
        nowMin < todayInfo.eMin;

      if (!todayShiftStillPending) {
        if (tomInfo.majorityAfterMidnight && tomInfo.sMin != null) {
          // Open window 3 hours before evening Tour 1 BT (never earlier than 12:00 PM)
          const windowOpenMin = Math.max(720, tomInfo.sMin - 180);
          if (nowMin >= windowOpenMin) {
            return { date: calTomorrow, reason: 'tour1-service-day' };
          }
        } else if (!tomSched.isNonScheduled && tomInfo.sMin != null && tomInfo.sMin < 90) {
          // Midnight-start Tour 1 (e.g. 00:00 – 08:30): target tomorrow within 90m before start (e.g. 22:30–23:59)
          if ((tomInfo.sMin + 1440) - nowMin <= 90) {
            return { date: calTomorrow, reason: 'tour1-midnight-window' };
          }
        }
      }
    }
  }

  return { date: calToday, reason: 'calendar-today' };
}

/**
 * Returns user-facing overnight / Service-Day banner metadata when viewing a cross-midnight schedule
 * or an actively locked cross-midnight open tour; returns null on normal daytime tours.
 */
function describeOvernightContext(date, now = new Date()) {
  const calToday = isoDate(now);
  const day = state.days?.[date];
  const sched = day || effectiveScheduleForDate(date);
  const info = classifyScheduleOvernight(sched);
  const btCal = btCalendarDateForCard(date, day);
  const isOpen = Boolean(day?.beginTour && !day?.endTour);

  if (isOpen) {
    const btMs = btEpochMsForCard(date, day);
    const elapsedH = btMs != null ? (now.getTime() - btMs) / 3600000 : null;
    const activeOpen = elapsedH != null && elapsedH >= -0.5 && elapsedH <= 15.5;
    if (activeOpen && (info.crossesMidnight || date !== calToday || btCal !== date)) {
      return {
        kind: 'active-open',
        title: `Active overnight tour · Service Day ${date}`,
        detail: `BT stamped ${formatClockShort(day.beginTour)} (${btCal}). TourClicks stays locked on this card across midnight so OL, IL & ET stay together.`
      };
    }
  }

  if (info.majorityAfterMidnight) {
    const prevDate = addDaysIso(date, -1);
    const sTxt = formatClockShort(sched.start ?? sched.schedStart);
    const eTxt = formatClockShort(sched.end ?? sched.schedEnd);
    return {
      kind: 'tour1-service',
      title: `Tour 1 USPS Service Day · ${date}`,
      detail: `Covers ${prevDate} ${sTxt} → ${date} ${eTxt}. Majority of scheduled hours fall after midnight, matching ${date} in TACS / LiteBlue.`
    };
  }

  if (info.crossesMidnight) {
    const nextDate = addDaysIso(date, 1);
    const sTxt = formatClockShort(sched.start ?? sched.schedStart);
    const eTxt = formatClockShort(sched.end ?? sched.schedEnd);
    return {
      kind: 'cross-midnight',
      title: `Cross-midnight tour · Service Day ${date}`,
      detail: `Covers ${date} ${sTxt} → ${nextDate} ${eTxt}. Majority of hours fall before midnight, staying on ${date}.`
    };
  }

  return null;
}

function mergeDefaults() {
  const prior = state && state.settings ? state.settings : {};
  state.settings = { ...structuredClone(DEFAULT_STATE.settings), ...prior };
  if (!prior.scheduleByWeekday) {
    state.settings.scheduleByWeekday = legacyWeeklySchedule();
  } else {
    const normalized = {};
    for (let i = 0; i < 7; i++) normalized[i] = normalizeWeeklyScheduleEntry(prior.scheduleByWeekday[i], i);
    state.settings.scheduleByWeekday = normalized;
  }
  state.settings.schedule = {};
  for (let i = 0; i < 7; i++) {
    const s = weeklyScheduleForDay(i);
    state.settings.schedule[i] = { work: !s.isNonScheduled, start: s.start, end: s.end };
  }
  state.settings.lunchMinutes = Number(state.settings.lunchMinutes || 30);
  state.settings.autoServiceDay = state.settings.autoServiceDay !== false;
  if (prior.uiMode === 'full' || prior.uiMode === 'simple') {
    state.settings.uiMode = prior.uiMode;
  } else {
    let savedMode = 'simple';
    try { savedMode = localStorage.getItem('tourclicks-ui-mode') === 'full' ? 'full' : 'simple'; } catch (_) {}
    state.settings.uiMode = savedMode;
  }
  if (prior.simpleTimeFormat === 'clock' || prior.simpleTimeFormat === 'usps') {
    state.settings.simpleTimeFormat = prior.simpleTimeFormat;
  } else {
    let savedFmt = 'usps';
    try { savedFmt = localStorage.getItem('tourclicks-simple-time') === 'clock' ? 'clock' : 'usps'; } catch (_) {}
    state.settings.simpleTimeFormat = savedFmt;
  }
  state.settings.retirement = { ...RETIREMENT_DEFAULTS, ...(state.settings.retirement || {}) };
  state.settings.retirement.position = state.settings.retirement.position === 'top' ? 'top' : 'bottom';
  state.settings.holidayPolicy = { ...HOLIDAY_POLICY_DEFAULTS, ...(state.settings.holidayPolicy || {}) };
  state.settings.holidayPolicy.defaultHolidayHours = Math.max(0, Math.min(24, Number(state.settings.holidayPolicy.defaultHolidayHours ?? 8)));
  state.settings.holidayPolicy.scheduleAwareDesignated = state.settings.holidayPolicy.scheduleAwareDesignated !== false;
  state.settings.holidayPolicy.defaultExchangeCode = String(state.settings.holidayPolicy.defaultExchangeCode || '28').trim() || '28';
  state.settings.profile = migrateLegacyLevelStep({ ...PROFILE_DEFAULTS, ...(state.settings.profile || {}) });
  state.settings.support = { ...SUPPORT_DEFAULTS };
  state.settings.reportPrivacy = state.settings.reportPrivacy || 'union';
  state.settings.ps3971 = { payLocation: '', daCode: '', contact: '', doNotCall: false, ...(state.settings.ps3971 || {}) };
  state.settings.ps1260 = { payLocation: '', route: '', operationNo: '', ...(state.settings.ps1260 || {}) };

  state.timers = {
    lunch: { ...TIMER_DEFAULTS.lunch, ...(state.timers?.lunch || {}) }
  };

  if (!state.days) state.days = {};
  if (!Array.isArray(state.entries)) state.entries = [];
  if (!Array.isArray(state.leaves)) state.leaves = [];
  if (!Array.isArray(state.fmlaCases)) state.fmlaCases = [];
  if (!Array.isArray(state.holidays)) state.holidays = [];
  if (!Array.isArray(state.comparisons)) state.comparisons = [];

  state.leaves = state.leaves.map(migrateLegacyLeave);
  state.fmlaCases = state.fmlaCases.map(c => ({ ...c, details: c.details || '' }));
  for (const h of state.holidays) {
    h.assignmentStatus = h.assignmentStatus || 'not-reviewed';
    h.volunteeredAt = h.volunteeredAt || '';
    h.schedulePostedAt = h.schedulePostedAt || '';
    h.notifiedAt = h.notifiedAt || '';
    h.assignmentNotes = h.assignmentNotes || '';
    if (h.holidayLeaveHours != null && h.holidayLeaveHours !== '') {
      h.holidayLeaveHours = Math.max(0, Number(h.holidayLeaveHours));
    } else {
      h.holidayLeaveHours = null;
    }
  }

  for (const day of Object.values(state.days)) {
    const template = weeklyScheduleForDay(parseDate(day.date).getDay());
    day.schedStart = parseClockText(day.schedStart) || template.start;
    day.schedEnd = parseClockText(day.schedEnd) || template.end;
    day.lunchMinutes = Math.max(0, Number(day.lunchMinutes ?? template.lunchMinutes));
    for (const k of ['beginTour', 'outLunch', 'inLunch', 'endTour']) day[k] = parseClockText(day[k]) || '';
    day.premiumOverride = Boolean(day.premiumOverride);
    day.scheduleSource = day.scheduleSource || 'legacy-snapshot';
  }

  const hasExisting = Object.keys(state.days).length || state.entries.length || state.leaves.length || state.fmlaCases.length || state.holidays.length;
  if (prior.setupComplete == null && hasExisting) state.settings.setupComplete = true;
  state.settings.schemaVersion = 7;
}

function getDay(date) {
  if (!state.days[date]) {
    const s = effectiveScheduleForDate(date);
    state.days[date] = {
      date,
      schedStart: s.start,
      schedEnd: s.end,
      lunchMinutes: s.lunchMinutes,
      status: s.isNonScheduled ? 'off' : 'work',
      scheduleSource: 'weekly',
      beginTour: '', outLunch: '', inLunch: '', endTour: '',
      regularOt: 0, penaltyOt: 0, nightHours: 0, premiumOverride: false
    };
  }
  return state.days[date];
}

/* Daily Premium & Variance Calculation */
function calcDay(day) {
  const b = minutesOf(day.beginTour), o = minutesOf(day.outLunch), i = minutesOf(day.inLunch), e = minutesOf(day.endTour);
  const ss = minutesOf(day.schedStart), se = minutesOf(day.schedEnd);
  let worked = null, lunch = null, segments = [];
  if (b != null && e != null) {
    const bA = b;
    let eA;
    if (o != null && i != null) {
      const oA = canonicalAfter(o, bA), iA = canonicalAfter(i, oA);
      eA = canonicalAfter(e, iA);
      if (oA >= bA && iA >= oA && eA >= iA) {
        segments = [[bA, oA], [iA, eA]];
        lunch = iA - oA;
        worked = (oA - bA) + (eA - iA);
      }
    }
    if (worked == null) {
      eA = canonicalAfter(e, bA);
      segments = [[bA, eA]];
      worked = eA - bA;
    }
  }
  const startVariance = signedDelta(b, ss);
  const early = startVariance == null ? null : Math.max(0, -startVariance);
  const late = startVariance == null ? null : Math.max(0, startVariance);

  const workedHours = worked == null ? null : worked / 60;
  const hCtx = day?.date ? holidayContextForDate(day.date) : null;
  const isActiveHoliday = Boolean(hCtx?.isActive);
  const isOff = day.status === 'off' && !isActiveHoliday;
  let straight = null, autoOt = null, autoPenalty = null, autoNight = null, holidayWork = null;

  if (workedHours != null) {
    const exStart = state.settings.penaltyExclusionStart || '';
    const exEnd = state.settings.penaltyExclusionEnd || '';
    const excluded = Boolean(exStart && exEnd && day.date >= exStart && day.date <= exEnd);
    autoNight = nightMinutesForSegments(segments) / 60;
    if (isOff) {
      straight = 0;
      holidayWork = 0;
      autoOt = Math.min(workedHours, 8);
      autoPenalty = Math.max(0, workedHours - 8);
    } else {
      // On an active Holiday or Designated Holiday (ELM 434.4 / 434.5), up to 8.00h worked is Holiday-Worked Pay (Code 57, straight time)
      straight = Math.min(workedHours, 8);
      holidayWork = isActiveHoliday ? straight : 0;
      autoOt = Math.min(Math.max(0, workedHours - 8), 2);
      autoPenalty = Math.max(0, workedHours - 10);
    }
    if (excluded && autoPenalty > 0) {
      autoOt += autoPenalty;
      autoPenalty = 0;
    }
  }

  const regularOt = day.premiumOverride ? Number(day.regularOt || 0) : autoOt;
  const penaltyOt = day.premiumOverride ? Number(day.penaltyOt || 0) : autoPenalty;
  const nightHours = day.premiumOverride ? Number(day.nightHours || 0) : autoNight;

  return {
    worked, lunch, startVariance, early, late,
    straight, holidayWork, isActiveHoliday, regularOt, penaltyOt, nightHours,
    autoOt, autoPenalty, autoNight, segments,
    endDelta: (e != null && se != null) ? e - se : null
  };
}

/* Pay Period & Postal Week (Sat–Fri) 40h OT / 56h Penalty OT Rollup */
function payPeriodFor(date) {
  const anchors = [...state.settings.payAnchors].sort((a, b) => a.start.localeCompare(b.start));
  let anchor = anchors[0];
  for (const a of anchors) if (a.start <= date) anchor = a;
  const diff = dateDiff(date, anchor.start);
  let offset = Math.floor(diff / 14), year = anchor.year, pp = anchor.pp + offset;
  const countFor = y => {
    const a = anchors.find(x => x.year === y && x.pp === 1);
    return a?.count || 26;
  };
  while (pp > countFor(year)) { pp -= countFor(year); year++; }
  while (pp < 1) { year--; pp += countFor(year); }
  const periodStart = addDays(parseDate(anchor.start), offset * 14);
  const dayIn = mod(diff, 14);
  const week = dayIn < 7 ? 1 : 2;
  const weekStart = addDays(periodStart, (week - 1) * 7);
  return {
    year, pp, week,
    key: `${year}-${pad(pp)}-${pad(week)}`,
    weekStart: isoDate(weekStart),
    weekEnd: isoDate(addDays(weekStart, 6)),
    periodStart: isoDate(periodStart),
    periodEnd: isoDate(addDays(periodStart, 13))
  };
}

function basePp1Anchor() {
  const a = [...state.settings.payAnchors].filter(x => x.pp === 1).sort((x, y) => x.start.localeCompare(y.start));
  return a[0] || state.settings.payAnchors[0];
}

function isPayday(date) {
  const a = basePp1Anchor();
  if (!a) return false;
  return parseDate(date).getDay() === 5 && mod(dateDiff(date, a.start) - 20, 14) === 0;
}

const UNPAID_OR_NON_ABSENCE_CHARGES = new Set([
  'lwop', 'lwop-sick', 'lwop-maternity', 'lwop-personal', 'lwop-proffered',
  'union-lwop', 'military-lwop', 'iod-owcp', 'awol', 'none', 'unassigned',
  'holiday' // Code 28 Holiday-AL Exchange banks AL credit on a worked holiday; it is not absence hours
]);

function isPaidAbsenceCharge(charge) {
  return Boolean(charge) && !UNPAID_OR_NON_ABSENCE_CHARGES.has(charge);
}

/**
 * Computes Postal Week (Saturday through Friday) 40-hour OT & 56-hour Penalty OT thresholds,
 * incorporating paid Holiday Leave (Code 58) & paid leave toward the 40-hour paid week threshold (ELM 434.131)
 * without inflating physical 56-hour Penalty OT work hours or double-counting worked holidays.
 */
function calcPostalWeekSummary(date) {
  const pp = payPeriodFor(date);
  let workedHours = 0;
  let dailyStraightSum = 0;
  let dailyOtSum = 0;
  let dailyPotSum = 0;
  let leaveHours = 0;
  let paidLeaveHours = 0;
  let holidayLeaveOffHours = 0;
  let holidayPayWorkedHours = 0;
  let holidayAlExchangeHours = 0;
  let paidCreditLeaveFor40 = 0;
  let recordedDays = 0;

  const exStart = state.settings.penaltyExclusionStart || '';
  const exEnd = state.settings.penaltyExclusionEnd || '';

  for (let i = 0; i < 7; i++) {
    const iso = isoDate(addDays(parseDate(pp.weekStart), i));
    const day = state.days[iso];
    let dayWorkedStraight = 0;
    let hasWorked = false;
    if (day && day.beginTour && day.endTour) {
      const c = calcDay(day);
      if (c.worked != null) {
        hasWorked = true;
        recordedDays++;
        workedHours += c.worked / 60;
        dayWorkedStraight = Number(c.straight || 0);
        dailyStraightSum += dayWorkedStraight;
        dailyOtSum += Number(c.regularOt || 0);
        dailyPotSum += Number(c.penaltyOt || 0);
      }
    }

    const dayLeaves = state.leaves.filter(l => l.date === iso && Number(l.hours || 0) > 0);
    let dayPaidLeave = 0;
    for (const l of dayLeaves) {
      const ch = leaveCharge(l);
      const hrs = Number(l.hours || 0);
      if (ch === 'holiday') continue; // Handled via holiday AL exchange below; not absence leave
      leaveHours += hrs;
      if (isPaidAbsenceCharge(ch)) dayPaidLeave += hrs;
    }
    paidLeaveHours += dayPaidLeave;

    const hCalc = calcHolidayForDate(iso);
    let dayUnworkedHolLeave = 0;
    if (hCalc?.isActive) {
      if (hCalc.exchange) {
        holidayAlExchangeHours += hCalc.alCreditHours;
      } else if (hasWorked) {
        holidayPayWorkedHours += hCalc.holidayLeaveHours;
      } else {
        dayUnworkedHolLeave = hCalc.holidayLeaveHours;
        holidayLeaveOffHours += dayUnworkedHolLeave;
      }
    }

    // Paid absence + unworked Holiday Leave (Code 58) fills up to 8.00h straight credit for that day toward the 40h paid week
    const straightRoom = Math.max(0, 8 - dayWorkedStraight);
    paidCreditLeaveFor40 += Math.min(straightRoom, dayPaidLeave + dayUnworkedHolLeave);
  }

  // Weekly 40h / 56h thresholds:
  // Postal OT crosses 40.00 paid hours (ELM 434.131); Penalty OT crosses 56.00 physical worked hours
  const excludedWeek = Boolean(exStart && exEnd && pp.weekStart <= exEnd && pp.weekEnd >= exStart);
  const paidWeekHours = workedHours + paidCreditLeaveFor40;
  const weeklyOver40 = Math.min(workedHours, Math.max(0, paidWeekHours - 40));
  const weeklyOver56 = excludedWeek ? 0 : Math.max(0, workedHours - 56);

  const effectivePot = Math.max(dailyPotSum, weeklyOver56);
  const totalPremium = Math.max(dailyOtSum + dailyPotSum, weeklyOver40);
  const effectiveOt = Math.max(0, totalPremium - effectivePot);
  const effectiveStraight = Math.max(0, workedHours - effectiveOt - effectivePot);
  const totalPaidStraightCredit = effectiveStraight + paidCreditLeaveFor40;

  return {
    pp,
    weekStart: pp.weekStart,
    weekEnd: pp.weekEnd,
    workedHours,
    leaveHours,
    paidLeaveHours,
    holidayLeaveOffHours,
    holidayPayWorkedHours,
    holidayAlExchangeHours,
    paidCreditLeaveFor40,
    paidWeekHours,
    totalPaidStraightCredit,
    recordedDays,
    effectiveStraight,
    effectiveOt,
    effectivePot,
    remainingTo40: Math.max(0, 40 - paidWeekHours),
    remainingTo56: Math.max(0, 56 - workedHours),
    over40: weeklyOver40 > 0.001 || (dailyOtSum + dailyPotSum) > 0.001,
    over40WeeklyPaid: paidWeekHours > 40.001,
    over56: workedHours > 56.001 && !excludedWeek,
    excludedWeek
  };
}

/* Leave Labels & Accrual Engine */
const reasonLabels = {
  'vacation': 'Vacation or personal',
  'own-illness': 'Own illness or medical',
  'dependent-care': 'Dependent care',
  'union-official': 'Union official business',
  'wounded-warrior': 'Wounded Warrior',
  'military': 'Military duty',
  'other': 'Other'
};

const chargeLabels = {
  'annual': 'Annual leave',
  'sick': 'Sick leave',
  'lwop': 'LWOP',
  'union-lwop': 'LWOP — Union Official',
  'wounded-warrior': 'Wounded Warrior Leave',
  'military': 'Military Leave',
  'military-lwop': 'LWOP — Military',
  'holiday': 'Holiday — AL Leave Exchange',
  'holiday-leave': 'Holiday Leave (Paid Off)',
  'cop': 'COP — USPS',
  'court-duty': 'Court Duty',
  'hq-admin': 'HQ Authorized Administrative',
  'act-of-nature': 'Act of Nature',
  'blood-donor': 'Blood Donor',
  'voting': 'Voting Leave',
  'donated': 'Donated Leave',
  'iod-owcp': 'LWOP — IOD/OWCP',
  'lwop-sick': 'LWOP — In Lieu of Sick Leave',
  'lwop-maternity': 'LWOP — Maternity',
  'lwop-personal': 'LWOP — Personal Reasons',
  'lwop-proffered': 'LWOP — Proffered',
  'civil-defense': 'Civil Defense',
  'civil-disorder': 'Civil Disorder',
  'relocation': 'Relocation',
  'awol': 'Absent Without Leave',
  'admin': 'Other Paid / Administrative Leave',
  'other': 'Other Paid Leave',
  'none': 'No leave hours',
  'unassigned': 'Unassigned legacy FMLA charge'
};

/**
 * Resolves the official USPS Leave Code (Time Card + FMLA/Dep. Care + 5-digit Time Clock)
 * from the PS Form 3971 Reverse "Leave Types and Codes" table.
 */
function resolveUspsLeaveCode({ charge = 'annual', reason = 'vacation', protection = 'none', isPartialDay = false } = {}) {
  const isFmla = String(protection || '').startsWith('fmla');
  const isDepFmla = protection === 'fmla-dependent';
  const isDepCare = isDepFmla || protection === 'dependent-nonfmla' || reason === 'dependent-care';

  switch (charge) {
    case 'annual':
      return isFmla
        ? { card: '55', sub: '01', clock: '05599', code: '55-01 (05599)', label: 'Annual – FMLA' }
        : { card: '55', sub: '',   clock: '05500', code: '55 (05500)',    label: 'Annual' };
    case 'sick':
      if (isDepCare && isFmla) {
        return { card: '56', sub: '07', clock: '05698', code: '56-07 (05698)', label: 'Sick – Dependent Care – FMLA' };
      }
      if (isDepCare) {
        return { card: '56', sub: '08', clock: '05697', code: '56-08 (05697)', label: 'Sick – Dependent Care' };
      }
      return isFmla
        ? { card: '56', sub: '02', clock: '05699', code: '56-02 (05699)', label: 'Sick – FMLA' }
        : { card: '56', sub: '',   clock: '05600', code: '56 (05600)',    label: 'Sick' };
    case 'holiday':
      return { card: '28', sub: '', clock: '02800', code: '28 (02800)', label: 'Holiday – AL Leave Exchange' };
    case 'holiday-leave':
      return { card: '58', sub: '', clock: '05800', code: '58 (05800)', label: 'Holiday Leave' };
    case 'lwop':
      if (isPartialDay) {
        return isFmla
          ? { card: '59', sub: '05', clock: '05999', code: '59-05 (05999)', label: 'LWOP – Part Day – FMLA' }
          : { card: '59', sub: '',   clock: '05900', code: '59 (05900)',    label: 'LWOP – Part Day' };
      }
      return isFmla
        ? { card: '60', sub: '06', clock: '06999', code: '60-06 (06999)', label: 'LWOP – Full Day – FMLA' }
        : { card: '60', sub: '',   clock: '06000', code: '60 (06000)',    label: 'LWOP – Full Day' };
    case 'lwop-sick':
      return isPartialDay
        ? { card: '59', sub: '', clock: '05901', code: '59 (05901)', label: 'LWOP – In Lieu of Sick Leave (Part Day)' }
        : { card: '60', sub: '', clock: '06001', code: '60 (06001)', label: 'LWOP – In Lieu of Sick Leave (Full Day)' };
    case 'lwop-maternity':
      return isPartialDay
        ? { card: '59', sub: '', clock: '05905', code: '59 (05905)', label: 'LWOP – Maternity (Part Day)' }
        : { card: '60', sub: '', clock: '06005', code: '60 (06005)', label: 'LWOP – Maternity (Full Day)' };
    case 'lwop-personal':
      return isPartialDay
        ? { card: '59', sub: '', clock: '05903', code: '59 (05903)', label: 'LWOP – Personal Reasons (Part Day)' }
        : { card: '60', sub: '', clock: '06003', code: '60 (06003)', label: 'LWOP – Personal Reasons (Full Day)' };
    case 'lwop-proffered':
      return isPartialDay
        ? { card: '59', sub: '', clock: '05902', code: '59 (05902)', label: 'LWOP – Proffered (Part Day)' }
        : { card: '60', sub: '', clock: '06002', code: '60 (06002)', label: 'LWOP – Proffered (Full Day)' };
    case 'union-lwop':
      return { card: '84', sub: '', clock: '08400', code: '84 (08400)', label: 'LWOP – Union Official' };
    case 'military':
      return { card: '67', sub: '', clock: '06700', code: '67 (06700)', label: 'Military' };
    case 'military-lwop':
      return { card: '44', sub: '', clock: '04400', code: '44 (04400)', label: 'LWOP – Military' };
    case 'cop':
      return isFmla
        ? { card: '71', sub: '03', clock: '07199', code: '71-03 (07199)', label: 'COP – USPS – FMLA' }
        : { card: '71', sub: '',   clock: '07100', code: '71 (07100)',    label: 'COP – USPS' };
    case 'court-duty':
      return { card: '61', sub: '', clock: '06100', code: '61 (06100)', label: 'Court Duty' };
    case 'hq-admin':
      return { card: '79', sub: '', clock: '07900', code: '79 (07900)', label: 'HQ Authorized Administrative' };
    case 'act-of-nature':
      return { card: '78', sub: '', clock: '07800', code: '78 (07800)', label: 'Act of Nature' };
    case 'blood-donor':
      return { card: '69', sub: '', clock: '06900', code: '69 (06900)', label: 'Blood Donor' };
    case 'civil-defense':
      return { card: '77', sub: '', clock: '07700', code: '77 (07700)', label: 'Civil Defense' };
    case 'civil-disorder':
      return { card: '81', sub: '', clock: '08100', code: '81 (08100)', label: 'Civil Disorder' };
    case 'relocation':
      return { card: '80', sub: '', clock: '00500', code: '80 (00500)', label: 'Relocation' };
    case 'voting':
      return { card: '85', sub: '', clock: '08500', code: '85 (08500)', label: 'Voting Leave' };
    case 'donated':
      return isFmla
        ? { card: '46', sub: '', clock: '04600', code: '46 (04600)', label: 'Donated – FMLA' }
        : { card: '45', sub: '', clock: '04500', code: '45 (04500)', label: 'Donated' };
    case 'iod-owcp':
      return isFmla
        ? { card: '49', sub: '04', clock: '04999', code: '49-04 (04999)', label: 'LWOP – IOD/OWCP – FMLA' }
        : { card: '49', sub: '',   clock: '04900', code: '49 (04900)',    label: 'LWOP – IOD/OWCP' };
    case 'awol':
      return { card: '24', sub: '', clock: '02400', code: '24 (02400)', label: 'Absent Without Leave' };
    case 'admin':
    case 'wounded-warrior':
    case 'other':
      return { card: '86', sub: '', clock: '08600', code: '86 (08600)', label: 'Other Paid Leave' };
    case 'none':
      return { card: '', sub: '', clock: '', code: '', label: 'Unavailable only (0 leave hours)' };
    default:
      return { card: '86', sub: '', clock: '08600', code: '86 (08600)', label: 'Other Paid Leave' };
  }
}

const protectionLabels = {
  'none': 'No FMLA',
  'fmla-own': 'FMLA own',
  'fmla-dependent': 'FMLA dependent care',
  'dependent-nonfmla': 'Dependent care — non-FMLA'
};

function leaveCharge(l) { return l.charge || migrateLegacyLeave(l).charge; }
function leaveProtection(l) { return l.protection || migrateLegacyLeave(l).protection; }
function leaveDisplay(l) {
  const prot = leaveProtection(l);
  return `${reasonLabels[l.reason] || l.reason || 'Leave'} | ${chargeLabels[leaveCharge(l)] || leaveCharge(l)}${prot && prot !== 'none' ? ` | ${protectionLabels[prot] || prot}` : ''}`;
}

function scheduledHoursForDate(date) {
  const s = effectiveScheduleForDate(date);
  if (s.isNonScheduled) return 0;
  const start = minutesOf(s.start), end = minutesOf(s.end);
  if (start == null || end == null) return 8;
  let span = end - start;
  if (span < 0) span += 1440;
  return Math.max(0, (span - Number(s.lunchMinutes || 0)) / 60);
}

/**
 * Returns the date's configured lunch duration in minutes and expected [lunchStart, lunchEnd] window
 * from the saved daily record or regular weekly schedule.
 */
function expectedLunchWindowForDate(date) {
  const s = effectiveScheduleForDate(date);
  const day = state.days?.[date];
  if (s.isNonScheduled) return { lunchMinutes: 0, windowStart: null, windowEnd: null, source: 'nonscheduled' };
  const configuredMin = Math.max(0, Number(s.lunchMinutes ?? state.settings.lunchMinutes ?? 30));
  const anchor = minutesOf(s.start);

  // If the day already has recorded OL & IL punches, use that exact window
  if (day?.outLunch && day?.inLunch) {
    const ol = canonicalNear(minutesOf(day.outLunch), anchor ?? 0);
    const il = canonicalAfter(minutesOf(day.inLunch), ol);
    if (ol != null && il != null && il >= ol) {
      return { lunchMinutes: il - ol, configuredMin, windowStart: ol, windowEnd: il, source: 'recorded-punches' };
    }
  }

  if (configuredMin <= 0 || anchor == null) {
    return { lunchMinutes: configuredMin, configuredMin, windowStart: null, windowEnd: null, source: s.source };
  }

  const endRaw = minutesOf(s.end);
  const tourSpan = endRaw != null ? canonicalAfter(endRaw, anchor) - anchor : 510;
  // Standard USPS lunch occurs ~6 hours after BT (or mid-tour if scheduled span is shorter than 6.5h)
  const offset = tourSpan >= 360 + configuredMin ? 360 : Math.max(0, Math.round((tourSpan - configuredMin) / 2));
  return {
    lunchMinutes: configuredMin,
    configuredMin,
    tourStart: anchor,
    tourEnd: anchor + tourSpan,
    tourSpan,
    windowStart: anchor + offset,
    windowEnd: anchor + offset + configuredMin,
    source: s.source
  };
}

/**
 * Computes net timed leave hours with accurate scheduled-lunch handling & optional manual override.
 * mode: 'auto' (deducts lunch when span crosses expected lunch window or covers full tour / >6h),
 *       'deduct' (explicitly deduct lunchMinutes),
 *       'none' (do not deduct lunch).
 */
function calcTimedLeaveHours(date, fromClock, thruClock, { mode = 'auto', lunchMinutesOverride = null, manualHours = null } = {}) {
  const rawFrom = minutesOf(fromClock);
  const rawThru = minutesOf(thruClock);
  if (rawFrom == null || rawThru == null) return null;

  const info = expectedLunchWindowForDate(date);
  const anchor = info.tourStart ?? rawFrom;
  const start = canonicalNear(rawFrom, anchor);
  const end = canonicalAfter(rawThru, start);
  const rawSpanMinutes = Math.max(0, end - start);

  const baseLunch = lunchMinutesOverride != null && lunchMinutesOverride !== ''
    ? Math.max(0, Number(lunchMinutesOverride))
    : info.lunchMinutes;

  let autoDeductMinutes = 0;
  if (baseLunch > 0) {
    if (info.tourSpan != null && rawSpanMinutes >= info.tourSpan - 1) {
      // Covers full tour span (e.g. BT 05:00 to ET 13:30 = 8.5h -> deduct 30m lunch -> 8.00h)
      autoDeductMinutes = Math.min(rawSpanMinutes, baseLunch);
    } else if (info.windowStart != null && info.windowEnd != null) {
      const ov = overlap(start, end, info.windowStart, info.windowEnd);
      if (ov > 0.5) {
        autoDeductMinutes = Math.min(rawSpanMinutes, Math.min(baseLunch, ov));
      } else if (rawSpanMinutes > 360) {
        autoDeductMinutes = Math.min(rawSpanMinutes, baseLunch);
      }
    } else if (rawSpanMinutes > 360) {
      autoDeductMinutes = Math.min(rawSpanMinutes, baseLunch);
    }
  }

  let deductedLunchMinutes = 0;
  if (mode === 'deduct') {
    deductedLunchMinutes = Math.min(rawSpanMinutes, baseLunch);
  } else if (mode === 'none') {
    deductedLunchMinutes = 0;
  } else {
    deductedLunchMinutes = autoDeductMinutes;
  }

  const netMinutes = Math.max(0, rawSpanMinutes - deductedLunchMinutes);
  const calculatedHours = Math.round((netMinutes / 60) * 100) / 100;
  const hasManual = manualHours != null && String(manualHours).trim() !== '' && isFinite(Number(manualHours));
  const finalHours = hasManual ? Math.max(0, Number(manualHours)) : calculatedHours;

  return {
    rawSpanMinutes,
    configuredLunchMinutes: info.lunchMinutes,
    autoDeductMinutes,
    deductedLunchMinutes,
    netMinutes,
    calculatedHours,
    finalHours,
    isManualOverride: hasManual,
    lunchSource: info.source
  };
}

/**
 * Formats the employee's regular scheduled N/S days (e.g. "Sat/Sun" or "Sun/Wed") for PS Form 3971.
 */
function regularNsDaysLabel() {
  const order = [6, 0, 1, 2, 3, 4, 5];
  const abbr = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const ns = order.filter(i => weeklyScheduleForDay(i).isNonScheduled).map(i => abbr[i]);
  return ns.length ? ns.join('/') : 'None';
}

function completedLeavePeriods(asOf = todayIso()) {
  const start = state.settings.leaveYearStart;
  const end = state.settings.leaveYearEnd || isoDate(addDays(parseDate(start), 363));
  if (!start || asOf < start) return 0;
  const capped = asOf > end ? end : asOf;
  return Math.max(0, Math.min(26, Math.floor((dateDiff(capped, start) + 1) / 14)));
}

function computeHolidayAlCredits(asOf = todayIso()) {
  const byObserved = new Map();
  for (const h of state.holidays) {
    if (h.exchange && h.observed && h.observed <= asOf && Number(h.credit || 0) > 0) {
      byObserved.set(h.observed, Number(h.credit || 0));
    }
  }
  for (const l of state.leaves) {
    if (leaveCharge(l) === 'holiday' && l.date && l.date <= asOf && Number(l.hours || 0) > 0) {
      if (!byObserved.has(l.date)) {
        byObserved.set(l.date, Number(l.hours || 0));
      }
    }
  }
  let sum = 0;
  for (const v of byObserved.values()) sum += v;
  return sum;
}

function computeLeaveSummary(asOf = todayIso()) {
  const periods = completedLeavePeriods(asOf);
  const alEarned = periods * Number(state.settings.alRate || 0) + (periods >= 26 ? Number(state.settings.alBonus || 0) : 0);
  const slEarned = periods * Number(state.settings.slRate || 0);
  const after = state.settings.balanceDate || state.settings.leaveYearStart;
  const app = state.leaves.filter(l => l.date > after && l.date <= asOf);
  const appAlUsed = app.filter(l => leaveCharge(l) === 'annual').reduce((s, l) => s + Number(l.hours || 0), 0);
  const appSlUsed = app.filter(l => leaveCharge(l) === 'sick').reduce((s, l) => s + Number(l.hours || 0), 0);
  const alUsed = Number(state.settings.baselineAlUsed || 0) + appAlUsed;
  const slUsed = Number(state.settings.baselineSlUsed || 0) + appSlUsed;
  const fmlaUsed = state.leaves.filter(l => l.date <= asOf && String(leaveProtection(l)).startsWith('fmla')).reduce((s, l) => s + Number(l.hours || 0), 0);
  const holidayCredits = computeHolidayAlCredits(asOf);
  const alEarnedBalance = Number(state.settings.openingAl || 0) + alEarned - alUsed + holidayCredits;
  const alAdvancedRemaining = Math.max(0, Number(state.settings.advancedAl || 0) - alEarned);
  const alAvailable = alEarnedBalance + alAdvancedRemaining;
  const slBalance = Number(state.settings.openingSl || 0) + slEarned - slUsed;
  return {
    asOf, periods, alEarned, slEarned, alUsed, slUsed,
    alEarnedBalance, alAdvancedRemaining, alAvailable, slBalance, fmlaUsed, holidayCredits
  };
}

function latestProjectionDate() {
  let d = todayIso();
  for (const l of state.leaves) if (l.date > d) d = l.date;
  for (const h of state.holidays) if (h.exchange && h.observed > d) d = h.observed;
  return d;
}

/* Federal / USPS Holidays & Schedule-Aware Designated Holiday Engine (ELM 434.411) */
function nthWeekday(year, month, weekday, n) {
  const first = new Date(year, month, 1, 12);
  const day = 1 + mod(weekday - first.getDay(), 7) + (n - 1) * 7;
  return new Date(year, month, day, 12);
}

function lastWeekday(year, month, weekday) {
  const last = new Date(year, month + 1, 0, 12);
  return new Date(year, month, last.getDate() - mod(last.getDay() - weekday, 7), 12);
}

function observedForMonFri(d) {
  if (d.getDay() === 6) return addDays(d, -1);
  if (d.getDay() === 0) return addDays(d, 1);
  return d;
}

/**
 * Computes the employee's Designated Holiday date (YYYY-MM-DD) for an actual federal holiday
 * using their configured weekly schedule (USPS ELM 434.411):
 * - Falls on a scheduled workday -> actual date (no shift).
 * - Falls on Sunday (when Sunday is N/S) -> following Monday if Monday is a scheduled workday;
 *   otherwise first scheduled workday preceding Sunday (e.g. Saturday when Sun/Mon are N/S).
 * - Falls on any other N/S day -> first scheduled workday preceding the actual holiday.
 */
function designatedDateForHoliday(actualIso) {
  const d = parseDate(actualIso);
  if (state?.settings?.holidayPolicy?.scheduleAwareDesignated === false) {
    return isoDate(observedForMonFri(d));
  }
  let hasWorkday = false;
  for (let i = 0; i < 7; i++) {
    if (!weeklyScheduleForDay(i).isNonScheduled) { hasWorkday = true; break; }
  }
  if (!hasWorkday) return isoDate(observedForMonFri(d));

  const dow = d.getDay();
  if (!weeklyScheduleForDay(dow).isNonScheduled) return actualIso;

  if (dow === 0 && !weeklyScheduleForDay(1).isNonScheduled) {
    return addDaysIso(actualIso, 1);
  }
  for (let back = 1; back <= 6; back++) {
    const cand = addDays(d, -back);
    if (!weeklyScheduleForDay(cand.getDay()).isNonScheduled) {
      return isoDate(cand);
    }
  }
  return isoDate(observedForMonFri(d));
}

function uspsHolidays(year) {
  const raw = [
    ["New Year's Day", new Date(year, 0, 1, 12)],
    ['Martin Luther King Jr. Day', nthWeekday(year, 0, 1, 3)],
    ["Washington's Birthday", nthWeekday(year, 1, 1, 3)],
    ['Memorial Day', lastWeekday(year, 4, 1)],
    ['Juneteenth National Independence Day', new Date(year, 5, 19, 12)],
    ['Independence Day', new Date(year, 6, 4, 12)],
    ['Labor Day', nthWeekday(year, 8, 1, 1)],
    ['Columbus Day', nthWeekday(year, 9, 1, 2)],
    ['Veterans Day', new Date(year, 10, 11, 12)],
    ['Thanksgiving Day', nthWeekday(year, 10, 4, 4)],
    ['Christmas Day', new Date(year, 11, 25, 12)]
  ];
  return raw.map(([name, d]) => {
    const actual = isoDate(d);
    return {
      name,
      actual,
      observed: designatedDateForHoliday(actual),
      standardObserved: isoDate(observedForMonFri(d)),
      builtIn: true
    };
  });
}

function effectiveHolidaysAroundYear(year) {
  const customByActual = new Map();
  for (const h of (state.holidays || [])) {
    if (h.actual) customByActual.set(h.actual, h);
  }
  const merged = [];
  const seenActual = new Set();
  for (let yr = year - 1; yr <= year + 1; yr++) {
    for (const b of uspsHolidays(yr)) {
      seenActual.add(b.actual);
      const c = customByActual.get(b.actual);
      if (c) {
        merged.push({ ...b, ...c, custom: true, customId: c.id });
      } else {
        merged.push(b);
      }
    }
  }
  for (const c of (state.holidays || [])) {
    if (c.actual && !seenActual.has(c.actual)) {
      merged.push({ ...c, builtIn: false, custom: true, customId: c.id });
    }
  }
  return merged;
}

/**
 * Classifies how `date` relates to USPS federal / custom holidays:
 * - isActive: `date` is the employee's active Holiday or Designated Holiday (`h.observed === date`)
 * - isShiftedActualOnly: `date` is the actual federal date (`h.actual === date`), but the employee's
 *   Designated Holiday shifted to `h.observed` (`h.observed !== date`).
 */
function holidayContextForDate(date) {
  if (!date) return null;
  const y = parseDate(date).getFullYear();
  const list = effectiveHolidaysAroundYear(y);
  const active = list.find(h => h.observed === date);
  if (active) {
    return {
      holiday: active,
      isActive: true,
      isDesignatedShift: active.actual !== active.observed,
      isShiftedActualOnly: false
    };
  }
  const shiftedActual = list.find(h => h.actual === date && h.observed !== date);
  if (shiftedActual) {
    return {
      holiday: shiftedActual,
      isActive: false,
      isDesignatedShift: true,
      isShiftedActualOnly: true
    };
  }
  return null;
}

function holidayForDate(date) {
  const ctx = holidayContextForDate(date);
  return ctx ? ctx.holiday : null;
}

function defaultPaidHolidayHoursForDate(date, holiday = null) {
  if (holiday && holiday.holidayLeaveHours != null && holiday.holidayLeaveHours !== '' && isFinite(Number(holiday.holidayLeaveHours))) {
    return Math.max(0, Number(holiday.holidayLeaveHours));
  }
  const policy = state.settings?.holidayPolicy || HOLIDAY_POLICY_DEFAULTS;
  const mode = policy.holidayLeaveMode || 'auto';
  const career = state.settings?.profile?.careerStatus || 'Career';
  const eligible = mode === 'always' ? true : mode === 'off' ? false : career !== 'Noncareer';
  if (!eligible) return 0;
  return Math.max(0, Number(policy.defaultHolidayHours ?? 8));
}

/**
 * Computes full Holiday / Designated Holiday hour & compensation state for `date`:
 * - Holiday Leave (Code 58): auto-registered paid hours when Off (or Holiday Pay when Worked without AL exchange)
 * - Holiday Work (Code 57): straight-time hours worked up to 8.00h on active holiday/designated holiday
 * - Holiday AL Exchange (Code 28 / 106): +8.00h (or custom credit) added to Annual Leave instead of Code 58 pay
 */
function calcHolidayForDate(date) {
  const ctx = holidayContextForDate(date);
  if (!ctx) return null;
  const h = ctx.holiday;
  const day = state.days?.[date];
  const hasCompletePunches = Boolean(day && day.beginTour && day.endTour);
  const hasAnyPunch = Boolean(day && (day.beginTour || day.outLunch || day.inLunch || day.endTour));
  const dayCalc = hasCompletePunches ? calcDay(day) : null;
  const punchedWorkedHours = dayCalc && dayCalc.worked != null ? dayCalc.worked / 60 : 0;

  if (ctx.isShiftedActualOnly) {
    return {
      date,
      holiday: h,
      isActive: false,
      isDesignatedShift: true,
      isShiftedActualOnly: true,
      hasPunches: hasAnyPunch,
      worked: hasCompletePunches && punchedWorkedHours > 0,
      hasWorkedPunches: hasCompletePunches && punchedWorkedHours > 0,
      workedHours: punchedWorkedHours,
      holidayWorkHours: 0,
      basePaidHours: 0,
      holidayLeaveHours: 0,
      totalHolidayLeaveCode58: 0,
      explicitHolLeaveHours: 0,
      exchange: false,
      alCreditHours: 0,
      exchangeCode: '',
      exchangeLeaveId: '',
      exchangeLeaveGroupId: ''
    };
  }

  const explicitHolLeaveEntries = (state.leaves || []).filter(l => l.date === date && leaveCharge(l) === 'holiday-leave' && Number(l.hours || 0) > 0);
  const explicitHolLeaveHours = explicitHolLeaveEntries.reduce((s, l) => s + Number(l.hours || 0), 0);
  const exchangeLeave = (state.leaves || []).find(l => l.date === date && leaveCharge(l) === 'holiday' && Number(l.hours || 0) > 0);
  const fullUnpaidBlock = (state.leaves || []).some(l =>
    l.date === date &&
    (leaveCharge(l) === 'lwop' || leaveCharge(l) === 'awol') &&
    Number(l.hours || 0) >= 7.99
  );

  const basePaidHours = explicitHolLeaveHours > 0
    ? explicitHolLeaveHours
    : (fullUnpaidBlock && h.holidayLeaveHours == null ? 0 : defaultPaidHolidayHoursForDate(date, h));

  const isExchange = Boolean(h.exchange) || Boolean(exchangeLeave);
  const isWorked = (hasCompletePunches && punchedWorkedHours > 0) || Boolean(h.worked) || isExchange;
  const policy = state.settings?.holidayPolicy || HOLIDAY_POLICY_DEFAULTS;
  const rawCredit = h.exchange && Number(h.credit) > 0
    ? Number(h.credit)
    : (exchangeLeave ? Number(exchangeLeave.hours) : (Number(h.credit) > 0 ? Number(h.credit) : (basePaidHours || 8)));
  const alCreditHours = isExchange ? Math.max(0, rawCredit) : 0;

  // If explicit `holiday-leave` entry exists in state.leaves, avoid double-counting in auto `holidayLeaveHours`
  const autoHolidayLeaveHours = isExchange ? 0 : (explicitHolLeaveHours > 0 ? 0 : basePaidHours);
  const totalHolidayLeaveCode58 = isExchange ? 0 : basePaidHours;
  const holidayWorkHours = hasCompletePunches ? Math.min(8, punchedWorkedHours) : 0;
  const exchangeCode = String(h.code || exchangeLeave?.code?.split(' ')[0] || policy.defaultExchangeCode || '28').trim();

  return {
    date,
    holiday: h,
    isActive: true,
    isDesignatedShift: ctx.isDesignatedShift,
    isShiftedActualOnly: false,
    hasPunches: hasAnyPunch,
    worked: isWorked,
    hasWorkedPunches: hasCompletePunches && punchedWorkedHours > 0,
    workedHours: punchedWorkedHours,
    holidayWorkHours,
    basePaidHours,
    holidayLeaveHours: autoHolidayLeaveHours,
    totalHolidayLeaveCode58,
    explicitHolLeaveHours,
    exchange: isExchange,
    alCreditHours,
    exchangeCode,
    exchangeLeaveId: exchangeLeave?.id || '',
    exchangeLeaveGroupId: exchangeLeave?.groupId || exchangeLeave?.id || ''
  };
}

/**
 * Creates or updates the custom `state.holidays` entry for `date` (matching by `observed` or `actual`).
 */
function upsertHolidayRecordForDate(date, patch = {}) {
  const ctx = holidayContextForDate(date);
  const base = ctx?.holiday;
  const actual = patch.actual || base?.actual || date;
  const observed = patch.observed || base?.observed || date;
  const name = patch.name || base?.name || 'Designated Holiday';
  const policy = state.settings?.holidayPolicy || HOLIDAY_POLICY_DEFAULTS;

  let existing = state.holidays.find(x =>
    (base?.customId && x.id === base.customId) ||
    x.actual === actual ||
    x.observed === observed
  );

  if (!existing) {
    existing = {
      id: uid(),
      actual,
      observed,
      name,
      worked: false,
      exchange: false,
      credit: Number(policy.defaultHolidayHours ?? 8) || 8,
      holidayLeaveHours: null,
      code: policy.defaultExchangeCode || '28',
      assignmentStatus: 'not-reviewed',
      volunteeredAt: '',
      schedulePostedAt: '',
      notifiedAt: '',
      assignmentNotes: ''
    };
    state.holidays.push(existing);
  }

  Object.assign(existing, patch);
  if (existing.exchange && (!existing.credit || Number(existing.credit) <= 0)) {
    existing.credit = Number(policy.defaultHolidayHours ?? 8) || 8;
  }
  if (existing.holidayLeaveHours === '') existing.holidayLeaveHours = null;
  else if (existing.holidayLeaveHours != null) existing.holidayLeaveHours = Math.max(0, Number(existing.holidayLeaveHours));
  return existing;
}

/* Profile, Level/Step & Retirement Countdown Helpers */
function migrateLegacyLevelStep(p) {
  if (!p) return { ...PROFILE_DEFAULTS };
  p.payLevel = String(p.payLevel ?? '').trim();
  p.payStep = String(p.payStep ?? '').trim();
  const raw = String(p.levelStep ?? '').trim();
  if (raw && !p.payLevel && !p.payStep) {
    const stepMatch = raw.match(/(?:level|lvl|grade|gr)?\s*([A-Za-z0-9-]+)\s*(?:\/|·|,|\s+step\s+|\s+st\.?\s+|\s+-\s+)([A-Za-z0-9-]+)/i);
    if (stepMatch) {
      p.payLevel = stepMatch[1].trim();
      p.payStep = stepMatch[2].trim();
    } else {
      const dashParts = raw.split(/\s*[/·]\s*/);
      if (dashParts.length === 2) {
        p.payLevel = dashParts[0].replace(/^(level|lvl|grade)\s*/i, '').trim();
        p.payStep = dashParts[1].replace(/^step\s*/i, '').trim();
      } else {
        p.payLevel = raw.replace(/^(level|lvl|grade)\s*/i, '').trim();
      }
    }
  }
  return p;
}

function formatProfileLevelStep(p) {
  if (!p) return '';
  const lvl = String(p.payLevel ?? '').trim();
  const stp = String(p.payStep ?? '').trim();
  const parts = [];
  if (lvl) {
    parts.push(/^(level|lvl|grade|cc-|eas|psc|rca)/i.test(lvl) ? lvl : `Level ${lvl}`);
  }
  if (stp) {
    parts.push(/^step/i.test(stp) ? stp : `Step ${stp}`);
  }
  if (parts.length) return parts.join(' · ');
  return String(p.levelStep ?? '').trim();
}

let _retWorkdaysCache = { key: '', count: 0 };

function countScheduledWorkdaysBetween(startIso, endIso, includeStartDay = false) {
  if (!startIso || !endIso || endIso < startIso) return 0;
  const schedSig = [0, 1, 2, 3, 4, 5, 6].map(i => weeklyScheduleForDay(i).isNonScheduled ? '0' : '1').join('');
  const holMode = state?.settings?.holidayPolicy?.scheduleAwareDesignated === false ? 'std' : 'des';
  const customHolSig = (state?.holidays || []).map(h => `${h.actual}:${h.observed}`).join('|');
  const cacheKey = `${startIso}|${endIso}|${includeStartDay ? 1 : 0}|${schedSig}|${holMode}|${customHolSig}`;
  if (_retWorkdaysCache.key === cacheKey) return _retWorkdaysCache.count;

  const startYr = parseDate(startIso).getFullYear();
  const endYr = parseDate(endIso).getFullYear();
  if (endYr - startYr > 55) return 0;

  const activeHolidays = new Set();
  const customByActual = new Map();
  for (const ch of (state?.holidays || [])) {
    if (ch.actual) customByActual.set(ch.actual, ch);
  }
  for (let yr = startYr - 1; yr <= endYr + 1; yr++) {
    for (const bh of uspsHolidays(yr)) {
      const ov = customByActual.get(bh.actual);
      activeHolidays.add(ov?.observed || bh.observed);
    }
  }
  for (const ch of (state?.holidays || [])) {
    if (ch.observed) activeHolidays.add(ch.observed);
  }

  let count = 0;
  let cursor = includeStartDay ? parseDate(startIso) : addDays(parseDate(startIso), 1);
  const endDt = parseDate(endIso);
  while (cursor <= endDt) {
    const iso = isoDate(cursor);
    const dow = cursor.getDay();
    if (!weeklyScheduleForDay(dow).isNonScheduled && !activeHolidays.has(iso)) {
      count++;
    }
    cursor = addDays(cursor, 1);
  }

  _retWorkdaysCache = { key: cacheKey, count };
  return count;
}

function calcRetirementCountdown(now = new Date()) {
  const cfg = state?.settings?.retirement;
  if (!cfg || !cfg.enabled || !cfg.targetDate) return null;
  const [ty, tm, td] = String(cfg.targetDate).split('-').map(Number);
  if (!ty || !tm || !td) return null;

  const targetSched = weeklyScheduleForDay(new Date(ty, tm - 1, td, 12, 0, 0).getDay());
  const rawClock = parseClockText(cfg.targetTime) || parseClockText(targetSched?.end) || '13:30:00';
  const [th, tmin, ts] = rawClock.split(':').map(Number);
  const targetDt = new Date(ty, tm - 1, td, th || 0, tmin || 0, ts || 0);
  const diffMs = targetDt.getTime() - now.getTime();

  if (diffMs <= 0) {
    return {
      reached: true,
      label: cfg.label || 'Countdown to Retirement',
      targetDate: cfg.targetDate,
      position: cfg.position === 'top' ? 'top' : 'bottom',
      years: 0, months: 0, days: 0, hours: 0, minutes: 0, seconds: 0,
      payPeriods: 0, workdays: 0
    };
  }

  // Exact calendar Years / Months / Days / Hours / Minutes / Seconds breakdown
  let years = targetDt.getFullYear() - now.getFullYear();
  let months = targetDt.getMonth() - now.getMonth();
  let days = targetDt.getDate() - now.getDate();
  let hours = targetDt.getHours() - now.getHours();
  let minutes = targetDt.getMinutes() - now.getMinutes();
  let seconds = targetDt.getSeconds() - now.getSeconds();

  if (seconds < 0) { seconds += 60; minutes--; }
  if (minutes < 0) { minutes += 60; hours--; }
  if (hours < 0) { hours += 24; days--; }
  if (days < 0) {
    const prevMonthLastDay = new Date(targetDt.getFullYear(), targetDt.getMonth(), 0).getDate();
    days += prevMonthLastDay;
    months--;
  }
  if (months < 0) { months += 12; years--; }

  const todayStr = isoDate(now);
  const todaySched = weeklyScheduleForDay(now.getDay());
  const todayEndClock = parseClockText(todaySched?.end) || '13:30:00';
  const [eh, em] = todayEndClock.split(':').map(Number);
  const includeToday = (now.getHours() * 60 + now.getMinutes()) < ((eh || 13) * 60 + (em || 30));
  const workdays = countScheduledWorkdaysBetween(todayStr, cfg.targetDate, includeToday);
  const payPeriods = diffMs / (14 * 86400000);

  return {
    reached: false,
    label: cfg.label || 'Countdown to Retirement',
    targetDate: cfg.targetDate,
    targetClockLabel: formatClockShort(rawClock),
    position: cfg.position === 'top' ? 'top' : 'bottom',
    years: Math.max(0, years),
    months: Math.max(0, months),
    days: Math.max(0, days),
    hours: Math.max(0, hours),
    minutes: Math.max(0, minutes),
    seconds: Math.max(0, seconds),
    payPeriods,
    workdays
  };
}

/* Profile & EIN Privacy Helpers */
function maskEin(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '--';
  return digits.length <= 4 ? '*'.repeat(digits.length) : '*'.repeat(Math.max(3, digits.length - 4)) + digits.slice(-4);
}

function scheduleSummaryText() {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return [6, 0, 1, 2, 3, 4, 5].map(i => {
    const s = weeklyScheduleForDay(i);
    return s.isNonScheduled ? null : `${names[i]} ${formatClockShort(s.start)}-${formatClockShort(s.end)} (${s.lunchMinutes}m)`;
  }).filter(Boolean).join('; ') || 'No regular workdays saved';
}

/* Pure Web File Download & Native Share Helpers (Works on Android WebAPK, iOS PWA, Desktop) */
async function downloadBytes(name, bytes, mime = 'application/octet-stream') {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type: mime });
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 6000);
    return true;
  } catch (err) {
    console.error('downloadBytes failed:', err);
    return false;
  }
}

async function downloadText(name, text, mime = 'text/plain') {
  const bytes = new TextEncoder().encode(String(text ?? ''));
  return downloadBytes(name, bytes, mime);
}

async function shareOrDownloadFile(name, bytes, mime, title = 'TourClicks Export') {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type: mime });
  const file = new File([blob], name, { type: mime });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return { ok: true, method: 'shared' };
    } catch (err) {
      if (err && err.name === 'AbortError') return { ok: false, method: 'canceled' };
    }
  }
  const ok = await downloadBytes(name, blob, mime);
  return { ok, method: 'downloaded' };
}
