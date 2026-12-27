/* ==========================================================================
   TourClicks 2.0 — Main Application & View Controller (Pure PWA)
   ========================================================================== */
'use strict';

let calendarCursor = new Date();
let leavePreviewBuilt = false;
let activeTimelineImage = null;
let active3971GroupId = '';
let setupStep = 0;
let deferredInstallPrompt = null;
let entryTimeLockedManual = false;
let entryTimeLastSource = 'clock';
let lastObservedCalendarToday = todayIso();

function updateEntryTimeLabel() {
  const lbl = document.getElementById('entryTimeLabel');
  if (!lbl) return;
  lbl.textContent = entryTimeLockedManual ? 'Entry time (manual)' : 'Entry time (live)';
}

function refreshLiveEntryTime(force = false) {
  const el = document.getElementById('entryTime');
  const uspsEl = document.getElementById('entryTimeUsps');
  if (!el) return;
  if (force) {
    entryTimeLockedManual = false;
    entryTimeLastSource = 'clock';
    el.classList.remove('field-error');
    uspsEl?.classList.remove('field-error');
  }
  if (!force && (entryTimeLockedManual || document.activeElement === el || document.activeElement === uspsEl)) {
    updateEntryTimeLabel();
    return;
  }
  const hm = nowTimeHm();
  if (el.value !== hm) el.value = hm;
  if (uspsEl) {
    const u = formatUspsFromClock(`${hm}:00`);
    if (uspsEl.value !== u) uspsEl.value = u;
  }
  updateEntryTimeLabel();
}

const PUNCH_ORDER = ['beginTour', 'outLunch', 'inLunch', 'endTour'];
const PUNCH_LABELS = {
  beginTour: ['BT', 'Begin Tour'],
  outLunch: ['OL', 'Out Lunch'],
  inLunch: ['IL', 'In Lunch'],
  endTour: ['ET', 'End Tour']
};

function activeDate() {
  return document.getElementById('workDate')?.value || todayIso();
}

function setActiveDate(date, targetView = null) {
  if (!date) return;
  const work = document.getElementById('workDate');
  if (work) work.value = date;
  const tl = document.getElementById('timelineDate');
  if (tl) tl.value = date;
  renderToday();
  renderCalendar();
  renderTimeline(date);
  if (targetView) switchView(targetView);
}

/* ==================== VIEW SWITCHING ==================== */
function switchView(id) {
  if (document.activeElement && document.activeElement.closest('#nav')) {
    document.activeElement.blur();
  }
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === id));
  document.querySelectorAll('#nav .nav-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-view') === id));
  document.getElementById('settingsNavBtn')?.classList.toggle('active', id === 'settings');
  document.getElementById('headerMenuTrigger')?.classList.toggle('active', id === 'settings');
  const hdrMenu = document.getElementById('headerQuickMenu');
  if (hdrMenu?.open) hdrMenu.open = false;
  window.scrollTo({ top: 0, behavior: 'instant' });

  if (id === 'today') renderToday();
  else if (id === 'calculator') {
    const picker = document.getElementById('calcSourceDate');
    if (picker && !picker.value) picker.value = activeDate();
    fillCalculatorFromDate(calculatorSourceDate());
    renderCalculators();
  } else if (id === 'calendar') renderCalendar();
  else if (id === 'timelineView') {
    const tl = document.getElementById('timelineDate');
    if (tl) tl.value = activeDate();
    const entryEl = document.getElementById('entryTime');
    if (!entryTimeLockedManual || !entryEl?.value.trim()) {
      refreshLiveEntryTime(true);
    } else {
      updateEntryTimeLabel();
    }
    renderTimeline(activeDate());
  } else if (id === 'leave') {
    syncOfficialLeaveCode(false);
    renderLeave();
  }
  else if (id === 'reports') buildReport(false);
  else if (id === 'settings') renderSettings();
}

/* ==================== SUB-TAB & MODE CONTROLLERS ==================== */
function switchCalcTab(tab = 'main') {
  document.querySelectorAll('#calcSubNav [data-calc-tab]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.calcTab === tab);
  });
  document.querySelectorAll('#calculator [data-calc-pane]').forEach(pane => {
    pane.classList.toggle('hidden-pane', tab !== 'all' && pane.dataset.calcPane !== tab);
  });
}

function switchLeaveTab(tab = 'request') {
  document.querySelectorAll('#leaveSubNav [data-leave-tab]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.leaveTab === tab);
  });
  document.querySelectorAll('#leave [data-leave-pane]').forEach(pane => {
    pane.classList.toggle('hidden-pane', pane.dataset.leavePane !== tab);
  });
}

function switchReportsTab(tab = 'summary') {
  document.querySelectorAll('#reportsSubNav [data-reports-tab]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.reportsTab === tab);
  });
  document.querySelectorAll('#reports [data-reports-pane]').forEach(pane => {
    pane.classList.toggle('hidden-pane', pane.dataset.reportsPane !== tab);
  });
}

function switchSettingsTab(tab = 'setup') {
  document.querySelectorAll('#settingsSubNav [data-settings-tab]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.settingsTab === tab);
  });
  document.querySelectorAll('#settings [data-settings-pane]').forEach(pane => {
    pane.classList.toggle('hidden-pane', pane.dataset.settingsPane !== tab);
  });
}

function setLeaveDurationMode(mode = 'full') {
  const isPartial = mode === 'partial';
  document.getElementById('leaveModeFullBtn')?.classList.toggle('active', !isPartial);
  document.getElementById('leaveModePartialBtn')?.classList.toggle('active', isPartial);
  document.getElementById('partialLeavePanel')?.classList.toggle('hidden', !isPartial);
  document.getElementById('leaveEndField')?.classList.toggle('hidden', isPartial);
  document.getElementById('leaveDailyHoursField')?.classList.toggle('hidden', isPartial);
  if (isPartial) {
    const startVal = document.getElementById('leaveStart')?.value;
    const endEl = document.getElementById('leaveEnd');
    if (startVal && endEl) endEl.value = startVal;
  } else {
    for (const id of ['leaveFromClock', 'leaveFromUsps', 'leaveThruClock', 'leaveThruUsps', 'leaveManualHours']) {
      const el = document.getElementById(id);
      if (el) el.value = '';
    }
  }
  leavePreviewBuilt = false;
  const prev = document.getElementById('leavePreview');
  if (prev) prev.innerHTML = '';
  updatePartialStatus();
  syncOfficialLeaveCode(false);
}

function syncLeaveCaseVisibility() {
  const field = document.getElementById('leaveCaseField');
  if (!field) return;
  const prot = String(document.getElementById('leaveProtection')?.value || 'none');
  const hasCaseVal = Boolean(document.getElementById('leaveCase')?.value);
  const show = getUiMode() === 'full' || prot.startsWith('fmla') || hasCaseVal;
  field.classList.toggle('hidden', !show);
}

/* ==================== 1. TODAY VIEW ==================== */
function renderPunchField(id, value, suggestion = '') {
  const clock = document.getElementById(id);
  const usps = document.getElementById(id + 'UspsInput');
  if (!clock || !usps) return;
  const clockVal = value ? formatClock(value) : '';
  const clockShort = value ? formatClockShort(value) : '';
  const uspsVal = value ? formatUspsFromClock(value) : '';
  const suggClock = !value && suggestion ? formatClockShort(suggestion) : '';
  const suggUsps = !value && suggestion ? formatUspsFromClock(suggestion) : '';
  clock.value = clockVal;
  usps.value = uspsVal;
  clock.placeholder = suggClock || (clock.dataset.basePlaceholder || clock.placeholder);
  usps.placeholder = suggUsps || (usps.dataset.basePlaceholder || usps.placeholder);
  clock.classList.toggle('suggested-punch', !value && Boolean(suggestion));
  usps.classList.toggle('suggested-punch', !value && Boolean(suggestion));
  const chip = document.getElementById(id + 'UspsChip');
  if (chip) {
    // Show the opposite format in the helper chip underneath!
    if (getSimpleTimeFormat() === 'usps') {
      chip.textContent = clockShort ? clockShort : (suggClock ? `Sched ${suggClock}` : 'AM/PM');
    } else {
      chip.textContent = uspsVal ? `USPS ${uspsVal}` : (suggUsps ? `Sched ${suggUsps}` : 'USPS 100s');
    }
  }
}

function renderPostalWeekTracker(date) {
  const host = document.getElementById('weekTrackerCard');
  if (!host) return;
  const wk = calcPostalWeekSummary(date);
  const totalBarHours = Math.max(wk.workedHours, wk.paidWeekHours);
  const cap = Math.max(60, totalBarHours);
  const regPct = Math.min(100, (wk.effectiveStraight / cap) * 100);
  const holPct = Math.min(100 - regPct, (wk.paidCreditLeaveFor40 / cap) * 100);
  const otPct = Math.min(100 - regPct - holPct, (wk.effectiveOt / cap) * 100);
  const potPct = Math.min(100 - regPct - holPct - otPct, (wk.effectivePot / cap) * 100);

  const status40 = wk.effectiveOt > 0.001
    ? `<span class="week-pill ot-hit">+${wk.effectiveOt.toFixed(2)}h Weekly/Daily OT</span>`
    : `<span><b>${wk.remainingTo40.toFixed(2)}h</b> to 40h OT</span>`;
  let status56 = '';
  if (wk.npmhuNoPot) {
    status56 = `<span>NPMHU · 1.5× OT only (no 2.0× POT)</span>`;
  } else if (wk.excludedWeek) {
    status56 = `<span>Dec POT exclusion active</span>`;
  } else if (wk.over56 || wk.effectivePot > 0.001) {
    status56 = `<span class="week-pill pot-hit">+${wk.effectivePot.toFixed(2)}h Penalty OT${wk.secondNsDayPotBonus > 0.001 ? ' (incl. 2nd NS)' : ''}</span>`;
  } else {
    status56 = `<span><b>${wk.remainingTo56.toFixed(2)}h</b> to 56h POT</span>`;
  }
  const status60 = wk.over12Or60Hours > 0.001
    ? `<span class="week-pill pot-hit">Art. 8.4.G (2.5×): +${wk.over12Or60Hours.toFixed(2)}h (&gt;12h/60h)</span>`
    : (isCarrierRole() && wk.workedHours >= 52 ? `<span><b>${wk.remainingTo60.toFixed(2)}h</b> to 60h limit</span>` : '');

  const extras = [];
  if (wk.holidayLeaveOffHours > 0) extras.push(`${wk.holidayLeaveOffHours.toFixed(2)}h Holiday (58)`);
  if (wk.holidayPayWorkedHours > 0) extras.push(`+${wk.holidayPayWorkedHours.toFixed(2)}h Hol Pay (58)`);
  if (wk.holidayAlExchangeHours > 0) extras.push(`+${wk.holidayAlExchangeHours.toFixed(2)}h AL Exch`);
  if (wk.leaveHours > 0) extras.push(`${wk.leaveHours.toFixed(2)}h leave`);

  const straightLabel = wk.paidCreditLeaveFor40 > 0.001
    ? `<span>Paid straight: <b>${wk.totalPaidStraightCredit.toFixed(2)}h</b> (${wk.effectiveStraight.toFixed(2)}h work)</span>`
    : `<span>Straight: <b>${wk.effectiveStraight.toFixed(2)}h</b></span>`;

  host.innerHTML = `
    <div class="week-tracker-head">
      <div class="week-tracker-title">Postal Week (Sat ${wk.weekStart} – Fri ${wk.weekEnd})</div>
      <div class="week-tracker-nums">${wk.workedHours.toFixed(2)}h worked${extras.length ? ` · ${extras.join(' · ')}` : ''}</div>
    </div>
    <div class="week-bar-track" title="Worked Straight ${wk.effectiveStraight.toFixed(2)}h | Paid Holiday/Leave Credit ${wk.paidCreditLeaveFor40.toFixed(2)}h | OT ${wk.effectiveOt.toFixed(2)}h | POT ${wk.effectivePot.toFixed(2)}h">
      <div class="week-bar-seg reg" style="width:${regPct.toFixed(2)}%"></div>
      <div class="week-bar-seg hol" style="width:${holPct.toFixed(2)}%"></div>
      <div class="week-bar-seg ot" style="width:${otPct.toFixed(2)}%"></div>
      <div class="week-bar-seg pot" style="width:${potPct.toFixed(2)}%"></div>
    </div>
    <div class="week-bar-markers">
      ${straightLabel}
      ${status40}
      ${status56}
      ${status60}
    </div>
  `;
}

function liveNowMinuteForDay(day, date, anchor, now = new Date()) {
  if (anchor == null) return null;
  const baseIso = btCalendarDateForCard(date, day);
  const diffDays = dateDiff(isoDate(now), baseIso);
  if (diffDays < -1 || diffDays > 1) return null;
  const rawMin = diffDays * 1440 + now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const isOpen = Boolean(day?.beginTour && !day?.endTour);
  const info = classifyScheduleOvernight(day);
  if (diffDays === 0) return rawMin;
  if (isOpen && rawMin >= anchor - 30 && rawMin <= anchor + 960) return rawMin;
  if (info.crossesMidnight && rawMin >= anchor - 180 && rawMin <= anchor + 1080) return rawMin;
  return null;
}

function liveDaySegments(day, date) {
  const b = minutesOf(day.beginTour);
  if (b == null) return { work: [], lunch: null, workedMinutes: 0 };
  const anchor = b;
  const o = minutesOf(day.outLunch), i = minutesOf(day.inLunch), e = minutesOf(day.endTour);
  const now = liveNowMinuteForDay(day, date, anchor);
  const work = [];
  let lunch = null;
  if (o != null) {
    const oa = canonicalAfter(o, anchor);
    if (oa >= anchor) work.push([anchor, oa]);
    if (i != null) {
      const ia = canonicalAfter(i, oa);
      const end = e != null ? canonicalAfter(e, ia) : (now != null && now >= ia ? now : null);
      if (end != null && end >= ia) work.push([ia, end]);
      lunch = [oa, ia];
    } else if (now != null && now >= oa) {
      lunch = [oa, now];
    }
  } else {
    const end = e != null ? canonicalAfter(e, anchor) : (now != null && now >= anchor ? now : null);
    if (end != null) work.push([anchor, end]);
  }
  return { work, lunch, workedMinutes: work.reduce((s, [a, z]) => s + Math.max(0, z - a), 0) };
}

function premiumMinutesForRibbon(day, date, workedMinutes) {
  if (workedMinutes <= 0) return { regular: 0, ot: 0, pot: 0 };
  const hours = workedMinutes / 60;
  const isActiveHoliday = Boolean(holidayContextForDate(date)?.isActive);
  const isOff = day.status === 'off' && !isActiveHoliday;
  const exStart = state.settings.penaltyExclusionStart || '';
  const exEnd = state.settings.penaltyExclusionEnd || '';
  const excluded = Boolean(exStart && exEnd && date >= exStart && date <= exEnd);
  let regular, ot, pot;
  if (isOff) {
    regular = 0; ot = Math.min(hours, 8); pot = Math.max(0, hours - 8);
  } else {
    regular = Math.min(hours, 8); ot = Math.min(Math.max(0, hours - 8), 2); pot = Math.max(0, hours - 10);
  }
  if (excluded && pot > 0) { ot += pot; pot = 0; }
  if (day.premiumOverride) {
    ot = Math.max(0, Number(day.regularOt || 0));
    pot = Math.max(0, Number(day.penaltyOt || 0));
    regular = Math.max(0, hours - ot - pot);
  }
  return { regular: regular * 60, ot: ot * 60, pot: pot * 60 };
}

function allocateWorkRibbon(work, totals) {
  let ot = totals.ot, pot = totals.pot;
  const out = [];
  for (let idx = work.length - 1; idx >= 0; idx--) {
    let [a, b] = work[idx], end = b;
    const potTake = Math.min(pot, Math.max(0, end - a));
    if (potTake > 0) { out.push({ kind: 'pot', start: end - potTake, end }); end -= potTake; pot -= potTake; }
    const otTake = Math.min(ot, Math.max(0, end - a));
    if (otTake > 0) { out.push({ kind: 'ot', start: end - otTake, end }); end -= otTake; ot -= otTake; }
    if (end > a) out.push({ kind: 'regular', start: a, end });
  }
  return out.reverse();
}

function clockFromMinute(value) {
  let total = Math.round(value * 60);
  total = ((total % 86400) + 86400) % 86400;
  const h = Math.floor(total / 3600); total %= 3600;
  const m = Math.floor(total / 60), s = total % 60;
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function minuteLabel(value) {
  return formatClockShort(clockFromMinute(value));
}

function renderChronologicalGlance() {
  const el = document.getElementById('dailyTimeGlance');
  if (!el) return;
  const date = activeDate();
  const day = getDay(date);
  const hCalc = calcHolidayForDate(date);
  // Exclude Code 28 Holiday-AL Exchange from absence leave so worked holidays never double-count to 16.00h
  const leaveRecords = state.leaves.filter(l => l.date === date && Number(l.hours || 0) > 0 && leaveCharge(l) !== 'holiday');
  const absenceLeave = leaveRecords.reduce((s, l) => s + Number(l.hours || 0), 0);
  const unworkedHolLeave = (hCalc?.isActive && !day.beginTour && !hCalc.hasWorkedPunches) ? hCalc.holidayLeaveHours : 0;
  const totalLeave = absenceLeave + unworkedHolLeave;

  const leaveMetricEl = document.getElementById('totalLeaveMetricValue');
  const leaveLabelEl = document.querySelector('#totalLeaveMetric > span');
  if (leaveLabelEl) {
    leaveLabelEl.textContent = unworkedHolLeave > 0 ? 'Holiday / leave' : (hCalc?.isActive && hCalc.exchange ? 'AL exchange' : 'Total leave');
  }
  if (leaveMetricEl) {
    leaveMetricEl.textContent = (hCalc?.isActive && hCalc.exchange && totalLeave === 0)
      ? `+${hCalc.alCreditHours.toFixed(2)} h`
      : `${totalLeave.toFixed(2)} h`;
  }
  document.getElementById('totalLeaveMetric')?.classList.toggle(
    'has-value',
    totalLeave > 0.001 || Boolean(hCalc?.isActive && hCalc.exchange)
  );
  const leaveSubEl = document.getElementById('totalLeaveMetricSub');
  if (leaveSubEl) {
    if (unworkedHolLeave > 0 && absenceLeave === 0) {
      leaveSubEl.textContent = `Paid Holiday (Code 58)`;
    } else if (hCalc?.isActive && hCalc.exchange && totalLeave === 0) {
      leaveSubEl.textContent = `Banked to AL (Code ${hCalc.exchangeCode})`;
    } else {
      const lp = formatDurationParts(totalLeave * 60);
      leaveSubEl.textContent = totalLeave > 0 ? `${lp.hrMin} (${lp.totalMin}m)` : '0 hr 00 min';
    }
  }

  const scheduleStart = minutesOf(day.schedStart);
  const bt = minutesOf(day.beginTour);
  const anchor = scheduleStart ?? bt ?? 480;
  const live = liveDaySegments(day, date);
  const prem = premiumMinutesForRibbon(day, date, live.workedMinutes);
  const workSegments = allocateWorkRibbon(live.work, prem);

  const timedLeaves = [];
  for (const l of leaveRecords) {
    if (!l.fromTime || !l.thruTime) continue;
    const raw = minutesOf(l.fromTime);
    if (raw == null) continue;
    const a = canonicalNear(raw, anchor);
    const b = canonicalAfter(minutesOf(l.thruTime), a);
    if (b != null) timedLeaves.push({ kind: 'leave', start: a, end: b, leave: l });
  }

  // Visualize unworked Paid Holiday Leave (Code 58) on the ribbon across the scheduled tour span
  const holidaySegments = [];
  if (unworkedHolLeave > 0) {
    const hStart = scheduleStart ?? 480;
    const hEnd = hStart + Math.round(unworkedHolLeave * 60);
    holidaySegments.push({ kind: 'holiday', start: hStart, end: hEnd });
  }

  let conflictMinutes = 0;
  for (const l of timedLeaves) {
    let inter = 0;
    for (const s of workSegments) inter += overlap(l.start, l.end, s.start, s.end);
    conflictMinutes += inter;
    l.conflict = inter > 0.5;
  }

  const items = [...workSegments];
  if (live.lunch) items.push({ kind: 'lunch', start: live.lunch[0], end: live.lunch[1] });
  items.push(...timedLeaves, ...holidaySegments);

  const rawSe = minutesOf(day.schedEnd);
  const se = scheduleStart != null && rawSe != null ? canonicalAfter(rawSe, scheduleStart) : null;
  let min = day.status === 'off' ? null : scheduleStart;
  let max = day.status === 'off' ? null : se;
  for (const x of items) {
    min = min == null ? x.start : Math.min(min, x.start);
    max = max == null ? x.end : Math.max(max, x.end);
  }

  if (min == null || max == null || !items.length) {
    el.innerHTML = `
      <div class="tc-glance-card">
        <div class="tc-glance-head">
          <div>
            <div class="tc-glance-title">At-a-glance day ribbon</div>
            <div class="tc-glance-date">${date}</div>
          </div>
        </div>
        <div class="tc-glance-note">Stamp or enter punches (or timed leave) to visualize your chronological tour ribbon.</div>
      </div>
    `;
    return;
  }

  if (max - min < 60) max = min + 60;
  const span = max - min;
  const pct = v => Math.max(0, Math.min(100, ((v - min) / span) * 100));

  const ordered = [...items].sort((a, b) => a.start - b.start || a.end - b.end);
  const segmentHtml = ordered.map(x => `
    <div class="tc-ribbon-segment ${x.kind}${x.conflict ? ' conflict' : ''}"
      style="left:${pct(x.start).toFixed(2)}%;width:${Math.max(0.4, pct(x.end) - pct(x.start)).toFixed(2)}%"
      title="${x.kind.toUpperCase()}: ${minuteLabel(x.start)} – ${minuteLabel(x.end)}"></div>
  `).join('');

  const six = bt == null ? null : canonicalNear(bt, anchor) + 360;
  const sixHtml = six != null && six >= min && six <= max
    ? `<div class="tc-six-hour-marker" style="left:${pct(six).toFixed(2)}%" title="6-hour lunch threshold"></div>`
    : '';

  const nowMin = liveNowMinuteForDay(day, date, anchor);
  const nowHtml = nowMin != null && nowMin >= min && nowMin <= max
    ? `<div class="tc-now-marker" style="left:${pct(nowMin).toFixed(2)}%" title="Current time"></div>`
    : '';

  const lunchMinutes = live.lunch ? live.lunch[1] - live.lunch[0] : 0;
  const accounted = Math.max(0, live.workedMinutes / 60 + totalLeave - conflictMinutes / 60);
  const legend = [];
  if (prem.regular > 0) legend.push(['regular', hCalc?.isActive ? 'Holiday Work (57)' : 'Regular', prem.regular / 60]);
  if (unworkedHolLeave > 0) legend.push(['holiday', 'Holiday Leave (58)', unworkedHolLeave]);
  if (absenceLeave > 0) legend.push(['leave', 'Leave', absenceLeave]);
  if (lunchMinutes > 0) legend.push(['lunch', 'Lunch', lunchMinutes / 60]);
  if (prem.ot > 0) legend.push(['ot', 'OT', prem.ot / 60]);
  if (prem.pot > 0) legend.push(['pot', 'Penalty OT', prem.pot / 60]);

  const timedLeaveHours = timedLeaves.reduce((s, x) => s + (x.end - x.start) / 60, 0);
  const untimedLeave = Math.max(0, absenceLeave - timedLeaveHours);
  let note = unworkedHolLeave > 0
    ? `Paid Holiday Leave (Code 58 · ${unworkedHolLeave.toFixed(2)}h) registered automatically — counts toward 40h paid week with 0.00h deducted from AL/SL.`
    : 'Chronological tour view (amber marker = 6h from BT).';
  if (hCalc?.isActive && live.workedMinutes > 0) {
    note += hCalc.exchange
      ? ` +${hCalc.alCreditHours.toFixed(2)}h credited to Annual Leave (Code ${hCalc.exchangeCode} Exchange).`
      : ` +${hCalc.totalHolidayLeaveCode58.toFixed(2)}h Holiday Leave Pay (Code 58) alongside worked hours.`;
  }
  if (untimedLeave > 0.01) note += ` ${untimedLeave.toFixed(2)}h untimed leave included in total.`;
  if (conflictMinutes > 0.5) note += ` Review ${Math.round(conflictMinutes)}m where timed leave overlaps work punches.`;

  el.innerHTML = `
    <div class="tc-glance-card">
      <div class="tc-glance-head">
        <div>
          <div class="tc-glance-title">At-a-glance day ribbon</div>
          <div class="tc-glance-date tabular">${date}</div>
        </div>
        <div class="tc-glance-total tabular">${accounted.toFixed(2)}h accounted · ${lunchMinutes ? Math.round(lunchMinutes) + 'm lunch' : 'no lunch'}</div>
      </div>
      <div class="tc-ribbon-wrap">
        <div class="tc-ribbon-track">${segmentHtml}${sixHtml}${nowHtml}</div>
        <div class="tc-time-scale tabular"><span>${minuteLabel(min)}</span><span>${minuteLabel(max)}</span></div>
      </div>
      <div class="tc-time-legend tabular">
        ${legend.map(([kind, label, val]) => `<span><i class="tc-swatch ${kind}"></i>${label} ${val.toFixed(2)}h</span>`).join('')}
      </div>
      <div class="tc-glance-note${conflictMinutes > 0.5 ? ' warn' : ''}">${escHtml(note)}</div>
    </div>
  `;
}

function renderTodayHolidayBanner(date, day, c) {
  const banner = document.getElementById('todayHolidayBanner');
  if (!banner) return;
  const hCalc = calcHolidayForDate(date);
  if (!hCalc) {
    banner.className = 'holiday-banner hidden no-print';
    banner.innerHTML = '';
    return;
  }

  const h = hCalc.holiday;
  if (hCalc.isShiftedActualOnly) {
    banner.className = 'holiday-banner shifted-only no-print';
    banner.innerHTML = `
      <div class="holiday-banner-head">
        <div>
          <div class="holiday-banner-title">
            <span class="tag">${escHtml(h.name)} · Actual Federal Date</span>
          </div>
          <div class="holiday-banner-sub">Your Designated Holiday shifted to <b>${escHtml(h.observed)}</b> (ELM 434.411). Paid Holiday Leave / AL Exchange applies on ${escHtml(h.observed)}; working today follows Nonscheduled (N/S) day overtime rules.</div>
        </div>
        <button type="button" class="btn small secondary" data-hol-jump="${escHtml(h.observed)}">Open ${escHtml(h.observed)}</button>
      </div>
    `;
    return;
  }

  const kindTag = hCalc.isDesignatedShift
    ? `Designated Holiday · Actual ${h.actual}`
    : 'Official USPS Holiday';
  const workingOrWorked = Boolean(day.beginTour || day.endTour || hCalc.worked);

  if (!workingOrWorked) {
    const curVal = h.holidayLeaveHours != null ? String(h.holidayLeaveHours) : 'auto';
    const autoHrs = defaultPaidHolidayHoursForDate(date, { ...h, holidayLeaveHours: null });
    banner.className = 'holiday-banner no-print';
    banner.innerHTML = `
      <div class="holiday-banner-head">
        <div>
          <div class="holiday-banner-title">
            <span>${escHtml(h.name)}</span>
            <span class="tag holiday">${escHtml(kindTag)}</span>
          </div>
          <div class="holiday-banner-sub">
            <b>Day Off:</b> <b>${hCalc.totalHolidayLeaveCode58.toFixed(2)} h</b> Paid Holiday Leave (<b>Code 58</b>) registered — counts toward 40h paid week with 0.00 h deducted from AL/SL. Stamp BT below (or mark worked) if you work this holiday.
          </div>
        </div>
      </div>
      <div class="holiday-comp-row">
        <label class="smalltext" for="todayHolOffHours" style="font-weight:700">Code 58 hours:</label>
        <select id="todayHolOffHours" class="holiday-hours-select" data-hol-off-hours="${escHtml(date)}">
          <option value="auto" ${curVal === 'auto' ? 'selected' : ''}>Auto (${autoHrs.toFixed(2)} h)</option>
          <option value="8" ${curVal === '8' ? 'selected' : ''}>8.00 h (Full-Time)</option>
          <option value="6" ${curVal === '6' ? 'selected' : ''}>6.00 h (Medium Office / PTR)</option>
          <option value="4" ${curVal === '4' ? 'selected' : ''}>4.00 h (Small Office / PTR)</option>
          <option value="0" ${curVal === '0' ? 'selected' : ''}>0.00 h (Unpaid / Ineligible)</option>
        </select>
        <button type="button" class="btn small secondary" data-hol-elect-al="${escHtml(date)}">Working? Elect AL Credit (+8.00h)</button>
        <button type="button" class="btn small outline" data-hol-edit-record="${escHtml(date)}">Holiday details</button>
      </div>
    `;
    return;
  }

  const workedTxt = c.worked != null ? ` · ${(c.worked / 60).toFixed(2)}h worked` : '';
  const payHrs = (hCalc.basePaidHours || 8).toFixed(2);
  const alHrs = (hCalc.exchange ? hCalc.alCreditHours : (hCalc.basePaidHours || 8)).toFixed(2);
  banner.className = `holiday-banner no-print${hCalc.exchange ? ' is-exchange' : ''}`;
  banner.innerHTML = `
    <div class="holiday-banner-head">
      <div>
        <div class="holiday-banner-title">
          <span>${escHtml(h.name)}</span>
          <span class="tag holiday">${escHtml(kindTag)} · Worked (Code 57${escHtml(workedTxt)})</span>
        </div>
        <div class="holiday-banner-sub">
          ${hCalc.exchange
            ? `<b>AL Leave Exchange Active (Code ${escHtml(hCalc.exchangeCode)}):</b> First 8.00h worked pays straight Holiday Work (Code 57) + <b>+${alHrs} h credited to your Annual Leave balance</b> instead of 8h Holiday Leave Pay.`
            : `<b>Standard Holiday Pay Active:</b> First 8.00h worked pays straight Holiday Work (Code 57) + <b>${payHrs} h Holiday Leave Pay (Code 58)</b> (0.00 h added to AL).`}
        </div>
      </div>
    </div>
    <div class="holiday-comp-row">
      <div class="holiday-comp-switch" role="group" aria-label="Holiday compensation choice">
        <button type="button" class="holiday-comp-btn ${!hCalc.exchange ? 'active' : ''}" data-hol-set-pay="${escHtml(date)}">8h Holiday Pay (Code 58)</button>
        <button type="button" class="holiday-comp-btn al-credit ${hCalc.exchange ? 'active' : ''}" data-hol-elect-al="${escHtml(date)}">Credit +${alHrs}h to AL (Code ${escHtml(hCalc.exchangeCode || '28')})</button>
      </div>
      <button type="button" class="btn small ${hCalc.exchange ? '' : 'secondary'}" data-hol-open-3971="${escHtml(date)}">PS Form 3971 (Code 28)</button>
      <button type="button" class="btn small outline" data-hol-edit-record="${escHtml(date)}">Assignment &amp; details</button>
    </div>
  `;
}

function openHolidayRecordFormForDate(date) {
  const hCalc = calcHolidayForDate(date);
  const h = hCalc?.holiday;
  switchView('leave');
  switchLeaveTab('holidays');
  if (h) {
    document.getElementById('holidayActual').value = h.actual || date;
    document.getElementById('holidayObserved').value = h.observed || date;
    document.getElementById('holidayName').value = h.name || '';
    document.getElementById('holidayWorked').value = (hCalc?.worked || h.worked) ? 'yes' : 'no';
    document.getElementById('holidayExchange').value = hCalc?.exchange ? 'yes' : 'no';
    document.getElementById('holidayCredit').value = hCalc?.alCreditHours || h.credit || 8;
    const paidEl = document.getElementById('holidayPaidOffHours');
    if (paidEl) paidEl.value = h.holidayLeaveHours != null ? h.holidayLeaveHours : '';
    document.getElementById('holidayCode').value = hCalc?.exchangeCode || h.code || (state.settings?.holidayPolicy?.defaultExchangeCode || '28');
    document.getElementById('holidayAssignmentStatus').value = h.assignmentStatus || 'not-reviewed';
    document.getElementById('holidayVolunteeredAt').value = h.volunteeredAt || '';
    document.getElementById('holidaySchedulePostedAt').value = h.schedulePostedAt || '';
    document.getElementById('holidayNotifiedAt').value = h.notifiedAt || '';
    document.getElementById('holidayAssignmentNotes').value = h.assignmentNotes || '';
  }
  document.getElementById('holidayActual')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function renderToday() {
  const date = activeDate();
  const day = getDay(date);
  const template = weeklyScheduleForDay(parseDate(date).getDay());
  const pp = payPeriodFor(date);

  document.getElementById('dayPayPeriod').textContent = `PP${pad(pp.pp)}-WK${pp.week} (${pp.key}) · ${pp.periodStart} to ${pp.periodEnd}`;
  const hdrBadge = document.getElementById('headerPpBadge');
  if (hdrBadge) hdrBadge.textContent = `PP${pad(pp.pp)}-WK${pp.week}`;

  const overnightBanner = document.getElementById('overnightTourBanner');
  if (overnightBanner) {
    const ctx = describeOvernightContext(date);
    if (ctx) {
      overnightBanner.className = `overnight-banner no-print ${ctx.kind}`;
      overnightBanner.innerHTML = `
        <div class="overnight-banner-title">${escHtml(ctx.title)}</div>
        <div class="overnight-banner-detail">${escHtml(ctx.detail)}</div>
      `;
    } else {
      overnightBanner.className = 'overnight-banner hidden no-print';
      overnightBanner.innerHTML = '';
    }
  }

  document.getElementById('schedStart').value = formatClock(day.schedStart);
  document.getElementById('schedEnd').value = formatClock(day.schedEnd);
  document.getElementById('dayLunch').value = Number(day.lunchMinutes ?? template.lunchMinutes);
  document.getElementById('dayStatus').value = day.status;

  const startMinutes = minutesOf(day.schedStart);
  const lunch = Number(day.lunchMinutes ?? template.lunchMinutes ?? 30);
  const suggestion = offset => {
    if (startMinutes == null || day.status === 'off') return '';
    const total = mod(startMinutes + offset, 1440);
    return `${pad(Math.floor(total / 60))}:${pad(Math.floor(total % 60))}:00`;
  };
  const suggestions = {
    beginTour: day.status === 'off' ? '' : day.schedStart,
    outLunch: suggestion(360),
    inLunch: suggestion(360 + lunch),
    endTour: day.status === 'off' ? '' : day.schedEnd
  };

  for (const id of PUNCH_ORDER) renderPunchField(id, day[id], suggestions[id]);

  // Highlight Next Ring & Configure Hero Stamp Action
  const nextPunch = PUNCH_ORDER.find(k => !day[k]) || null;
  document.querySelectorAll('.punch-card').forEach(card => {
    card.classList.toggle('is-next', card.dataset.punch === nextPunch);
  });

  const c = calcDay(day);
  const heroEyebrow = document.getElementById('heroPunchEyebrow');
  const heroStatus = document.getElementById('heroPunchStatus');
  const heroBtn = document.getElementById('heroStampBtn');

  if (nextPunch) {
    const [code, label] = PUNCH_LABELS[nextPunch];
    heroEyebrow.textContent = `Next Ring · ${label} (${code})`;
    if (day.beginTour) {
      heroStatus.textContent = `BT ${formatClockShort(day.beginTour)} (${formatUspsFromClock(day.beginTour)}) · ${varianceText(c.startVariance)}`;
    } else if (day.status === 'off') {
      heroStatus.textContent = 'Nonscheduled day — punches count toward NS overtime';
    } else {
      heroStatus.textContent = `Scheduled ${formatClockShort(day.schedStart)} – ${formatClockShort(day.schedEnd)} (${lunch}m lunch)`;
    }
    heroBtn.disabled = false;
    heroBtn.dataset.targetPunch = nextPunch;
    heroBtn.textContent = `Stamp ${code} Now`;
  } else {
    heroEyebrow.textContent = 'Tour Complete · All 4 Rings Recorded';
    heroStatus.textContent = `Worked ${fmtMinutes(c.worked)} · OT ${fmtHours(c.regularOt)} · POT ${fmtHours(c.penaltyOt)}`;
    heroBtn.disabled = true;
    heroBtn.dataset.targetPunch = '';
    heroBtn.textContent = 'All Rings Stamped ✓';
  }

  // Schedule Accordion Summary
  const statusMap = { work: 'Workday', off: 'Nonscheduled', training: 'Training', changed: 'Changed schedule' };
  const compactEl = document.getElementById('todayScheduleCompact');
  if (compactEl) {
    compactEl.textContent = day.status === 'off'
      ? 'Nonscheduled day'
      : `${formatClockShort(day.schedStart)} – ${formatClockShort(day.schedEnd)} · ${statusMap[day.status] || day.status}`;
  }
  const schedSummary = document.getElementById('todayScheduleSummary');
  if (schedSummary) {
    schedSummary.innerHTML = `<span class="tag">${day.scheduleSource === 'weekly' ? 'Weekly schedule' : 'Custom date schedule'}</span>`;
  }

  // Daily Metrics (Hours + Minutes AND USPS Hundredths conversion)
  const workedParts = formatDurationParts(c.worked);
  document.getElementById('workedMetric').textContent = c.worked == null ? '--' : workedParts.hrMin;
  const workedSub = document.getElementById('workedMetricSub');
  if (workedSub) workedSub.textContent = c.worked == null ? '' : workedParts.sub;

  const lunchParts = formatDurationParts(c.lunch);
  document.getElementById('lunchMetric').textContent = c.lunch == null ? (c.noLunch093 ? '093 No-Lunch' : '--') : lunchParts.hrMin;
  const lunchSub = document.getElementById('lunchMetricSub');
  if (lunchSub) {
    lunchSub.textContent = c.autoLunchDeducted
      ? `${lunchParts.sub} · Auto (ELM 432.33)`
      : (c.noLunch093 && c.lunch == null ? 'Code 093 · No auto-deduct' : (c.lunch == null ? '' : lunchParts.sub));
  }

  const varParts = varianceDetailParts(c.startVariance);
  const lateEl = document.getElementById('lateMetric');
  lateEl.textContent = varParts.primary;
  lateEl.className = c.startVariance == null ? '' : (c.startVariance < -0.5 ? 'variance-early' : c.startVariance > 0.5 ? 'variance-late' : 'variance-ontime');
  const lateSub = document.getElementById('lateMetricSub');
  if (lateSub) lateSub.textContent = varParts.sub;

  document.getElementById('straightMetric').textContent = fmtHours(c.straight);
  document.getElementById('otMetric').textContent = fmtHours(c.regularOt);
  document.getElementById('penaltyMetric').textContent = fmtHours(c.penaltyOt);
  document.getElementById('nightMetric').textContent = fmtHours(c.nightHours);

  // Highlight active detail metrics automatically in Simple mode whenever non-zero
  document.getElementById('lateMetricBox')?.classList.toggle('has-value', c.startVariance != null && Math.abs(c.startVariance) >= 1);
  document.getElementById('penaltyMetricBox')?.classList.toggle('has-value', Number(c.penaltyOt || 0) > 0.001);
  document.getElementById('nightMetricBox')?.classList.toggle('has-value', Number(c.nightHours || 0) > 0.001);

  // Premium Override Accordion
  document.getElementById('premiumOverride').checked = day.premiumOverride;
  document.getElementById('premiumOverrideSummary').textContent = day.premiumOverride ? 'Manual override active' : 'Automatic';
  for (const [id, val] of [['regularOt', c.regularOt], ['penaltyOt', c.penaltyOt], ['nightHours', c.nightHours]]) {
    const el = document.getElementById(id);
    el.value = val == null ? '' : Number(val).toFixed(2);
    el.readOnly = !day.premiumOverride;
    el.classList.toggle('read-only', !day.premiumOverride);
  }

  renderTodayHolidayBanner(date, day, c);
  renderCarrierTodayHub(date, day);
  renderFlexCarrierGuard(date, day);
  renderPostalWeekTracker(date);
  renderChronologicalGlance();
  syncLunchOffsetDefault(day, c);
  renderTimers();
  renderRetirementCountdown(true);
  renderAlerts();
}

let pendingScheduleProofImage = null;
let pendingCarrierLogPhoto = null;
let carrierRouteEditorOpen = false;

function formatCarrierLogSummary(item) {
  const rTxt = item.routeId ? `Rte ${item.routeId}` : '';
  if (item.type === 'form_3996') {
    const mins = Number(item.requestedMinutes || 0);
    const hrs = (mins / 60).toFixed(2);
    const statusLabels = {
      pending: 'Pending',
      approved: 'Approved (OT)',
      approved_aux: 'Approved (Aux Help)',
      partial: 'Approved Partial',
      denied: 'Denied'
    };
    const st = statusLabels[item.status] || item.status || 'Pending';
    const badgeCls = item.status === 'denied' ? 'bad' : (String(item.status || '').startsWith('approved') ? 'status-work' : 'holiday');
    return {
      title: `PS Form 3996${rTxt ? ` · ${rTxt}` : ''}`,
      metric: `${mins}m (${hrs}h)`,
      badge: st,
      badgeCls,
      detail: [item.reason, item.notes].filter(Boolean).join(' — ')
    };
  }
  if (item.type === 'bump_pivot') {
    const mins = Number(item.durationMinutes || item.requestedMinutes || 0);
    const hrs = (mins / 60).toFixed(2);
    const isOt = item.overtimeMode === 'overtime';
    return {
      title: `Bump / Pivot${rTxt ? ` · ${rTxt}` : ''}`,
      metric: `${mins}m (${hrs}h)`,
      badge: isOt ? 'In Overtime' : 'Within 8 Hours',
      badgeCls: isOt ? 'holiday' : 'status-work',
      detail: item.notes || ''
    };
  }
  // form_1571
  const instrLabels = {
    instructed_signed: 'Instructed · 1571 Signed',
    submitted_pending: '1571 Submitted',
    verbal_instruction: 'Verbal Instruction'
  };
  return {
    title: `PS Form 1571${rTxt ? ` · ${rTxt}` : ''}`,
    metric: [item.mailQuantity, item.mailType].filter(Boolean).join(' ') || 'Curtailed Mail',
    badge: instrLabels[item.instructionStatus] || item.instructionStatus || '1571 Logged',
    badgeCls: 'holiday',
    detail: [item.reason, item.notes].filter(Boolean).join(' — ')
  };
}

function renderCarrierTodayHub(date, day) {
  const hub = document.getElementById('carrierTodayHub');
  if (!hub) return;
  const up = normalizeUserProfile(state.settings?.userProfile);
  const role = up.craftRole;
  if (!isCarrierRole(role)) {
    hub.classList.add('hidden');
    hub.innerHTML = '';
    return;
  }
  hub.classList.remove('hidden');

  const routeInfo = resolveAssignedRouteForDate(date, up, state.routeOverrides);
  const sdoMode = effectiveSdoMode(up);
  const sdo = sdoMode === 'rotating' && up.sdoAnchorDate
    ? calcRotatingSdoInfo(date, up.sdoAnchorDate)
    : null;

  let sdoTagHtml = '';
  if (sdoMode === 'rotating') {
    if (!up.sdoAnchorDate) {
      sdoTagHtml = `<button type="button" class="preset-chip" data-open-craft-settings="1">Set 6-Week SDO Anchor ⚙</button>`;
    } else if (sdo?.isRotatingSdo) {
      sdoTagHtml = `<span class="tag holiday">${sdo.isLongWeekend ? 'Rotating SDO · 3-Day Long Weekend' : 'Rotating SDO (Day Off)'}${up.sdoGroup ? ` · Grp ${escHtml(up.sdoGroup)}` : ''}</span>`;
    } else if (sdo?.isSunday) {
      sdoTagHtml = `<span class="tag status-off">${sdo.isLongWeekend ? 'Sunday N/S · Long Weekend' : 'Sunday N/S'}</span>`;
    } else {
      const abbr = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const thisWkSdo = sdo?.sdoWeekday != null ? abbr[sdo.sdoWeekday] : '';
      sdoTagHtml = `<span class="tag status-work">Workday${thisWkSdo ? ` · Wk SDO: ${thisWkSdo}` : ''}${up.sdoGroup ? ` · Grp ${escHtml(up.sdoGroup)}` : ''}</span>`;
    }
  } else if (sdoMode === 'fixed') {
    const isOff = effectiveScheduleForDate(date).isNonScheduled;
    sdoTagHtml = isOff
      ? `<span class="tag status-off">Fixed N/S Day</span>`
      : `<span class="tag status-work">Fixed Schedule</span>`;
  } else {
    sdoTagHtml = `<span class="tag">Flexible Schedule</span>`;
  }

  let routeText = '';
  if (role === 'carrier_t6') {
    if (routeInfo.routeId) {
      routeText = `Route ${routeInfo.routeId}${routeInfo.swingSlot && !routeInfo.isOverride ? ` (Swing #${routeInfo.swingSlot})` : ''}${routeInfo.isOverride ? ' · Override' : ''}`;
    } else if (sdo?.isSdo) {
      routeText = 'SDO (No string route)';
    } else {
      routeText = 'Tap Settings to map 5-route string';
    }
  } else if (role === 'carrier_regular') {
    routeText = routeInfo.routeId
      ? `Route ${routeInfo.routeId}${routeInfo.isOverride ? ' · Override' : ''}`
      : 'Route not set';
  } else {
    routeText = routeInfo.routeId ? `Today: Route ${routeInfo.routeId}` : 'No route tagged today';
  }

  const t6SwingChips = role === 'carrier_t6'
    ? [1, 2, 3, 4, 5]
        .map(slot => String(up.t6RouteMap?.[slot] || '').trim())
        .filter(Boolean)
        .map(r => `<button type="button" class="preset-chip" data-quick-route-pick="${escHtml(r)}">Rte ${escHtml(r)}</button>`)
        .join('')
    : '';

  const logs = (state.carrierLogs || []).filter(l => l.date === date);
  const logsHtml = logs.length
    ? `<div class="carrier-log-list">
        ${logs.map(item => {
          const fmt = formatCarrierLogSummary(item);
          return `
            <div class="carrier-log-item">
              <div style="min-width:0;flex:1">
                <div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px">
                  <b>${escHtml(fmt.title)}</b>
                  <span class="mono" style="font-weight:750;color:var(--primary-text)">${escHtml(fmt.metric)}</span>
                  <span class="tag ${fmt.badgeCls}">${escHtml(fmt.badge)}</span>
                </div>
                ${fmt.detail ? `<div class="smalltext muted" style="margin-top:2px">${escHtml(fmt.detail)}</div>` : ''}
              </div>
              <div class="row" style="gap:5px">
                ${item.photoDataUrl ? `<button type="button" class="btn small outline" data-view-clog-photo="${escHtml(item.id)}" title="View attached form photo">📷 Photo</button>` : ''}
                <button type="button" class="btn small secondary" data-edit-carrier-log="${escHtml(item.id)}">Edit</button>
                <button type="button" class="btn small danger" data-del-carrier-log="${escHtml(item.id)}">×</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>`
    : '';

  hub.innerHTML = `
    <div class="carrier-hub-head">
      <div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px">
        <span class="tag">${escHtml(CRAFT_ROLE_SHORT[role] || 'Carrier')}</span>
        ${sdoTagHtml}
        <span class="carrier-route-pill ${routeInfo.isOverride ? 'is-override' : ''}">${escHtml(routeText)}</span>
      </div>
      <div class="row" style="gap:5px">
        <button type="button" class="btn small outline" data-carrier-toggle-route-edit="1">${routeInfo.routeId ? 'Override route' : 'Set route'}</button>
        ${routeInfo.isOverride ? `<button type="button" class="btn small secondary" data-carrier-clear-route="1">Reset route</button>` : ''}
        <button type="button" class="btn small outline" data-open-craft-settings="1" title="Craft &amp; Route Settings">⚙</button>
      </div>
    </div>

    <div class="${carrierRouteEditorOpen ? '' : 'hidden'}" id="inlineRouteOverrideBox" style="padding:8px 10px;border-radius:10px;border:1px solid var(--border);background:var(--bg-card-subtle)">
      <div class="row">
        <div class="field small">
          <label for="inlineRouteOverrideInput">Route override for ${escHtml(date)}</label>
          <input id="inlineRouteOverrideInput" value="${escHtml(routeInfo.isOverride ? routeInfo.routeId : (routeInfo.routeId || ''))}" placeholder="e.g. 22" maxlength="12" />
        </div>
        ${t6SwingChips ? `<div class="preset-chip-bar" style="margin:16px 0 0">${t6SwingChips}</div>` : ''}
        <div class="row" style="align-self:flex-end;gap:5px">
          <button type="button" class="btn small" data-carrier-save-route="1">Apply</button>
          <button type="button" class="btn small outline" data-carrier-cancel-route="1">Cancel</button>
        </div>
      </div>
    </div>

    <div class="carrier-quick-actions">
      <span class="smalltext muted" style="font-weight:750">Quick-Log:</span>
      <button type="button" class="preset-chip" data-open-carrier-log="form_3996">+ PS Form 3996</button>
      <button type="button" class="preset-chip" data-open-carrier-log="bump_pivot">+ Bump / Pivot</button>
      <button type="button" class="preset-chip" data-open-carrier-log="form_1571">+ PS Form 1571</button>
      <button type="button" class="preset-chip ${day?.noLunch093 ? 'active' : ''}" data-toggle-no-lunch-093="1" title="Toggle TACS Code 093 No-Lunch (disables automatic 30m lunch deduction past 6.00h)">${day?.noLunch093 ? '093 No-Lunch ✓' : '093 No-Lunch'}</button>
    </div>
    ${logsHtml}
  `;
}

function renderFlexCarrierGuard(date, day) {
  const host = document.getElementById('flexCarrierGuardCard');
  if (!host) return;
  const up = normalizeUserProfile(state.settings?.userProfile);
  const role = up.craftRole;
  if (!isFlexibleCarrierRole(role)) {
    host.className = 'flex-carrier-guard hidden no-print';
    host.innerHTML = '';
    return;
  }

  const isLiveDate = date === todayIso() || (day?.beginTour && !day?.endTour);
  const lim = calcDaily12HourLimitStatus(day, date, {
    includeLunch: up.limitIncludeLunch !== false,
    allowLive: Boolean(isLiveDate),
    now: new Date()
  });

  host.className = `flex-carrier-guard no-print${lim.status === 'exceeded' ? ' limit-bad' : lim.status === 'approaching' ? ' limit-warn' : ''}`;

  let limitBadge = `<span class="tag">Stamp BT to monitor 12.00h limit</span>`;
  if (lim.status === 'exceeded') {
    limitBadge = `<span class="tag bad">12-Hour Limit Reached / Exceeded (+${Math.round(lim.exceededByMinutes)}m)</span>`;
  } else if (lim.status === 'approaching') {
    limitBadge = `<span class="tag holiday">Approaching 12-Hour Limit (${Math.round(lim.remainingMinutes)}m left)</span>`;
  } else if (lim.status === 'ok') {
    limitBadge = `<span class="tag status-work">${lim.countedHours.toFixed(2)}h / 12.00h (${Math.round(lim.remainingMinutes)}m remaining)</span>`;
  }

  const stopTxt = lim.stopClockTime
    ? `12h Stop-Clock ET: <b>${escHtml(formatClockShort(lim.stopClockTime))}</b> (<span class="mono">${escHtml(lim.stopClockUsps)}</span>)`
    : 'Stamp BT to calculate 12h Stop-Clock ET';
  const ruleTxt = lim.includeLunch ? 'Includes meal period (11.50h work + 0.50h lunch)' : 'Worked hours only';

  let ccaTermHtml = '';
  if (role === 'carrier_cca') {
    const term = calcCca360TermStatus(up.ccaStartDate, date);
    if (!term) {
      ccaTermHtml = `
        <div style="padding-top:8px;border-top:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">
          <span class="smalltext muted"><b>360-Day CCA Term Tracker:</b> Add your appointment start date to count down to Day 360 &amp; your 5-day break in service.</span>
          <button type="button" class="btn small outline" data-open-craft-settings="1">Set start date ⚙</button>
        </div>
      `;
    } else if (term.phase === 'in_break') {
      ccaTermHtml = `
        <div class="alert" style="margin:0">
          <b>5-Day Break in Service Active (Day ${term.breakDayNumber} of 5):</b> ${escHtml(term.breakStartDate)} through ${escHtml(term.breakEndDate)}. Reappointment Day 1 starts <b>${escHtml(term.nextTermStartDate)}</b>.
        </div>
      `;
    } else if (term.phase === 'post_break') {
      ccaTermHtml = `
        <div class="alert" style="margin:0;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">
          <span><b>360-Day Term &amp; 5-Day Break Completed (${escHtml(term.breakEndDate)}).</b></span>
          <button type="button" class="btn small" data-advance-cca-term="${escHtml(term.nextTermStartDate)}">Start new 360d term (${escHtml(term.nextTermStartDate)})</button>
        </div>
      `;
    } else {
      const badgeCls = term.isWarningWindow ? 'holiday' : 'status-work';
      ccaTermHtml = `
        <div style="padding-top:8px;border-top:1px solid var(--border)">
          <div class="row between" style="gap:6px">
            <div style="font-size:12.5px;font-weight:750">CCA 360-Day Term · <span class="tabular">Day ${term.clampedTermDay} of 360</span></div>
            <span class="tag ${badgeCls} tabular">${term.daysRemaining}d to Day 360 (${escHtml(term.termEndDate)})</span>
          </div>
          <div class="smalltext muted tabular" style="margin-top:3px">
            Upcoming 5-Day Break in Service: <b>${escHtml(term.breakStartDate)}</b> to <b>${escHtml(term.breakEndDate)}</b>
          </div>
        </div>
      `;
    }
  }

  const proofs = (state.scheduleProofs || []).filter(p => p.date === date);
  const proofsHtml = proofs.length
    ? `<div class="proof-thumb-row" style="margin-top:6px">
        ${proofs.map(p => `
          <div class="proof-chip">
            ${p.imageUriOrBlob ? `<button type="button" class="event-image-button" data-view-proof-img="${escHtml(p.id)}" title="View schedule photo"><img src="${p.imageUriOrBlob}" alt="Schedule proof" /></button>` : ''}
            <div style="max-width:210px;min-width:0">
              <div style="font-weight:700;font-size:11.5px">Posted Proof · ${new Date(p.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div>
              ${p.note ? `<div class="smalltext muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escHtml(p.note)}</div>` : ''}
            </div>
            <button type="button" class="btn small danger" data-del-proof="${escHtml(p.id)}" style="min-height:24px;padding:2px 7px">×</button>
          </div>
        `).join('')}
      </div>`
    : '';

  host.innerHTML = `
    <div>
      <div class="row between" style="gap:6px">
        <div style="font-size:13px;font-weight:800">12-Hour Daily Work Limit Monitor</div>
        ${limitBadge}
      </div>
      <div class="limit-meter-track">
        <div class="limit-meter-fill ${lim.status}" style="width:${lim.pct.toFixed(1)}%"></div>
      </div>
      <div class="smalltext muted tabular" style="margin-top:4px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px">
        <span>${stopTxt}</span>
        <span>${escHtml(ruleTxt)}</span>
      </div>
    </div>
    ${ccaTermHtml}
    <div style="padding-top:8px;border-top:1px solid var(--border)">
      <div class="row between" style="gap:6px">
        <span style="font-size:12.5px;font-weight:750">Posted Schedule Proof (${proofs.length})</span>
        <button type="button" class="btn small secondary" data-open-schedule-proof="1">+ Attach Schedule Proof</button>
      </div>
      ${proofsHtml}
    </div>
  `;
}

function openCarrierLogModal(type = 'form_3996', editId = '') {
  const dlg = document.getElementById('carrierLogDialog');
  if (!dlg) return;
  const date = activeDate();
  const existing = editId ? (state.carrierLogs || []).find(x => x.id === editId) : null;
  const activeType = existing ? existing.type : type;
  const defaultRoute = resolveAssignedRouteForDate(existing ? existing.date : date).routeId;

  document.getElementById('clogEditId').value = existing ? existing.id : '';
  document.getElementById('clogType').value = activeType;
  document.getElementById('clogDate').value = existing ? existing.date : date;
  document.getElementById('clogRouteId').value = existing ? (existing.routeId || '') : (activeType === 'bump_pivot' ? '' : defaultRoute);
  document.getElementById('clogRouteLabel').textContent = activeType === 'bump_pivot' ? 'Pivot / Split Route ID' : 'Route ID';

  const titles = {
    form_3996: 'PS Form 3996 — Overtime / Aux Assistance Estimate',
    bump_pivot: 'Bump / Pivot — Split on Another Route',
    form_1571: 'PS Form 1571 — Undelivered / Curtailed Mail'
  };
  document.getElementById('carrierLogDialogTitle').textContent = titles[activeType] || 'Carrier Quick-Log';

  document.getElementById('clog3996Fields').classList.toggle('hidden', activeType !== 'form_3996');
  document.getElementById('clogPivotFields').classList.toggle('hidden', activeType !== 'bump_pivot');
  document.getElementById('clog1571Fields').classList.toggle('hidden', activeType !== 'form_1571');

  document.getElementById('clogRequestedMinutes').value = existing?.requestedMinutes ?? 60;
  document.getElementById('clogStatus').value = existing?.status || 'pending';
  document.getElementById('clog3996Reason').value = activeType === 'form_3996' ? (existing?.reason || '') : '';

  document.getElementById('clogDurationMinutes').value = existing?.durationMinutes ?? 60;
  document.getElementById('clogOvertimeMode').value = existing?.overtimeMode || 'within_8';

  document.getElementById('clogMailType').value = existing?.mailType || '';
  document.getElementById('clogMailQuantity').value = existing?.mailQuantity || '';
  document.getElementById('clog1571Reason').value = activeType === 'form_1571' ? (existing?.reason || '') : '';
  document.getElementById('clogInstructionStatus').value = existing?.instructionStatus || 'instructed_signed';

  document.getElementById('clogNotes').value = existing?.notes || '';
  const showPhoto = activeType === 'form_3996' || activeType === 'form_1571';
  document.getElementById('clogPhotoWrap')?.classList.toggle('hidden', !showPhoto);
  pendingCarrierLogPhoto = existing?.photoDataUrl ? { data: existing.photoDataUrl, name: existing.photoName || 'form-photo.jpg' } : null;
  const pInp = document.getElementById('clogPhotoInput');
  if (pInp) pInp.value = '';
  const pPrev = document.getElementById('clogPhotoPreview');
  const pLbl = document.getElementById('clogPhotoLabel');
  const pClr = document.getElementById('clogPhotoClearBtn');
  if (pendingCarrierLogPhoto) {
    if (pPrev) { pPrev.src = pendingCarrierLogPhoto.data; pPrev.classList.remove('hidden'); }
    if (pLbl) pLbl.textContent = `Attached: ${pendingCarrierLogPhoto.name}`;
    pClr?.classList.remove('hidden');
  } else {
    if (pPrev) { pPrev.src = ''; pPrev.classList.add('hidden'); }
    if (pLbl) pLbl.textContent = `+ Attach photo of signed ${activeType === 'form_1571' ? '1571' : '3996'}`;
    pClr?.classList.add('hidden');
  }
  dlg.showModal();
}

function saveCarrierLogFromModal() {
  const editId = document.getElementById('clogEditId').value.trim();
  const type = document.getElementById('clogType').value;
  const date = document.getElementById('clogDate').value || activeDate();
  const routeId = document.getElementById('clogRouteId').value.trim();
  const notes = document.getElementById('clogNotes').value.trim();

  const record = {
    id: editId || uid(),
    date,
    time: nowTime(),
    type,
    routeId,
    requestedMinutes: null,
    durationMinutes: null,
    overtimeMode: '',
    mailType: '',
    mailQuantity: '',
    instructionStatus: '',
    status: '',
    reason: '',
    notes,
    photoDataUrl: pendingCarrierLogPhoto?.data || '',
    photoName: pendingCarrierLogPhoto?.name || '',
    createdAt: new Date().toISOString()
  };

  if (type === 'form_3996') {
    const mins = Math.max(1, Math.round(Number(document.getElementById('clogRequestedMinutes').value || 0)));
    if (!mins) return showToast('Enter estimated overtime minutes for PS Form 3996.', 'warn');
    record.requestedMinutes = mins;
    record.status = document.getElementById('clogStatus').value || 'pending';
    record.reason = document.getElementById('clog3996Reason').value.trim();
  } else if (type === 'bump_pivot') {
    const mins = Math.max(1, Math.round(Number(document.getElementById('clogDurationMinutes').value || 0)));
    if (!mins) return showToast('Enter duration in minutes for Bump / Pivot.', 'warn');
    if (!routeId) return showToast('Enter the pivot / split Route ID.', 'warn');
    record.durationMinutes = mins;
    record.requestedMinutes = mins;
    record.overtimeMode = document.getElementById('clogOvertimeMode').value || 'within_8';
    record.status = record.overtimeMode;
  } else if (type === 'form_1571') {
    record.mailType = document.getElementById('clogMailType').value.trim();
    record.mailQuantity = document.getElementById('clogMailQuantity').value.trim();
    record.reason = document.getElementById('clog1571Reason').value.trim();
    record.instructionStatus = document.getElementById('clogInstructionStatus').value || 'instructed_signed';
    record.status = record.instructionStatus;
    if (!record.mailType && !record.reason && !notes) {
      return showToast('Enter curtailed mail type or reason for PS Form 1571.', 'warn');
    }
  }

  if (!Array.isArray(state.carrierLogs)) state.carrierLogs = [];
  if (editId) {
    const idx = state.carrierLogs.findIndex(x => x.id === editId);
    if (idx >= 0) {
      record.createdAt = state.carrierLogs[idx].createdAt || record.createdAt;
      state.carrierLogs[idx] = record;
    } else {
      state.carrierLogs.push(record);
    }
  } else {
    state.carrierLogs.push(record);
  }

  queueSave();
  pendingCarrierLogPhoto = null;
  document.getElementById('carrierLogDialog').close();
  renderToday();
  renderCalendar();
  renderSettings();
  showToast('Saved carrier log offline.', 'good');
}

function openCarrierLogPhotoViewer(logId) {
  const item = (state.carrierLogs || []).find(x => x.id === logId);
  if (!item || !item.photoDataUrl) return;
  const fmt = formatCarrierLogSummary(item);
  activeTimelineImage = {
    entry: { date: item.date },
    img: { data: item.photoDataUrl, name: item.photoName || 'carrier-form.jpg' },
    index: 0
  };
  document.getElementById('imageViewer').src = item.photoDataUrl;
  document.getElementById('imageDialogTitle').textContent = fmt.title;
  document.getElementById('imageDialogMeta').textContent = `${item.date} · ${fmt.metric} · ${fmt.badge}`;
  document.getElementById('imageActionStatus').textContent = '';
  document.getElementById('imageDialog').showModal();
}

function openScheduleProofModal(date = activeDate()) {
  const dlg = document.getElementById('scheduleProofDialog');
  if (!dlg) return;
  pendingScheduleProofImage = null;
  document.getElementById('proofDate').value = date;
  document.getElementById('proofNote').value = '';
  const inp = document.getElementById('proofImageInput');
  if (inp) inp.value = '';
  document.getElementById('proofImageLabel').textContent = '+ Take or attach schedule photo (JPG, PNG, WebP)';
  const prev = document.getElementById('proofImagePreview');
  if (prev) {
    prev.src = '';
    prev.classList.add('hidden');
  }
  dlg.showModal();
}

function saveScheduleProofFromModal() {
  const date = document.getElementById('proofDate').value || activeDate();
  const note = document.getElementById('proofNote').value.trim();
  if (!pendingScheduleProofImage && !note) {
    return showToast('Attach a schedule photo or enter a timestamped note.', 'warn');
  }
  if (!Array.isArray(state.scheduleProofs)) state.scheduleProofs = [];
  state.scheduleProofs.push({
    id: uid(),
    date,
    note,
    imageUriOrBlob: pendingScheduleProofImage?.data || '',
    imageName: pendingScheduleProofImage?.name || '',
    createdAt: new Date().toISOString()
  });
  pendingScheduleProofImage = null;
  queueSave();
  document.getElementById('scheduleProofDialog').close();
  renderToday();
  renderCalendar();
  renderSettings();
  showToast('Posted schedule proof saved offline.', 'good');
}

function openScheduleProofViewer(proofId) {
  const proof = (state.scheduleProofs || []).find(p => p.id === proofId);
  if (!proof || !proof.imageUriOrBlob) return;
  activeTimelineImage = {
    entry: { date: proof.date },
    img: { data: proof.imageUriOrBlob, name: proof.imageName || 'schedule-proof.jpg' },
    index: 0
  };
  document.getElementById('imageViewer').src = proof.imageUriOrBlob;
  document.getElementById('imageDialogTitle').textContent = 'Posted Schedule Proof';
  document.getElementById('imageDialogMeta').textContent = `${proof.date} · Recorded ${new Date(proof.createdAt).toLocaleString()}${proof.note ? ` · ${proof.note}` : ''}`;
  document.getElementById('imageActionStatus').textContent = '';
  document.getElementById('imageDialog').showModal();
}

function setManualRouteOverrideForDate(date, routeVal) {
  if (!state.routeOverrides || typeof state.routeOverrides !== 'object') state.routeOverrides = {};
  const clean = String(routeVal ?? '').trim().slice(0, 12);
  if (clean) {
    state.routeOverrides[date] = clean;
  } else {
    delete state.routeOverrides[date];
  }
  carrierRouteEditorOpen = false;
  queueSave();
  renderToday();
  renderCalendar();
}

function commitPunchInput(id, isUsps) {
  const el = document.getElementById(isUsps ? id + 'UspsInput' : id);
  if (!el) return;
  const raw = el.value.trim();
  const value = isUsps ? uspsToClock(raw) : parseClockText(raw);
  if (raw && !value) {
    el.classList.add('field-error');
    showToast(isUsps ? 'Enter USPS hundredths like 05.00 or 13.50' : 'Enter clock time like 5:00 AM, 05:00, or 1330', 'bad');
    return;
  }
  el.classList.remove('field-error');
  const day = getDay(activeDate());
  day[id] = value || '';
  queueSave();
  renderToday();
  renderCalendar();
}

/* ==================== LUNCH COUNTDOWN & RETIREMENT COUNTDOWN ==================== */
function timerElapsed(timer) {
  return Math.max(0, Number(timer.accumulatedMs || 0) + (timer.active && timer.startedAt ? Date.now() - Number(timer.startedAt) : 0));
}

function countdownFormatMs(remainingMs) {
  const isOver = remainingMs < 0;
  const absSec = isOver ? Math.floor(Math.abs(remainingMs) / 1000) : Math.ceil(remainingMs / 1000);
  const h = Math.floor(absSec / 3600);
  const m = Math.floor((absSec % 3600) / 60);
  const s = absSec % 60;
  const core = h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  return isOver ? `+${core}` : core;
}

function computeSmartLunchOffset(day = getDay(activeDate()), calc = null) {
  const c = calc || calcDay(day);
  const baseLunch = Math.max(1, Number(day?.lunchMinutes ?? state.settings?.lunchMinutes ?? 30) || 30);
  const lateMin = (c?.startVariance != null && c.startVariance > 0.5) ? Math.round(c.startVariance) : 0;
  const offsetMin = lateMin > 0 ? Math.max(1, baseLunch - lateMin) : baseLunch;
  return { baseLunch, lateMin, offsetMin };
}

function normalizeLunchPresetKey(p) {
  return (p === '30' || p === '60') ? p : 'custom';
}

function syncLunchOffsetDefault(day = getDay(activeDate()), calc = null) {
  const timer = state.timers.lunch || (state.timers.lunch = { ...TIMER_DEFAULTS.lunch });
  if (timer.preset === 'offset') timer.preset = 'custom';
  const { lateMin, offsetMin } = computeSmartLunchOffset(day, calc);
  const customInput = document.getElementById('lunchCustomMinutes');
  const isIdle = !timer.active && Number(timer.accumulatedMs || 0) === 0;

  if (customInput && !customInput.dataset.userEdited && document.activeElement !== customInput) {
    customInput.value = offsetMin;
  }

  if (isIdle && !timer.userPickedPreset) {
    if (lateMin > 0) {
      timer.preset = 'custom';
      timer.durationMinutes = offsetMin;
    } else if (!timer.durationMinutes) {
      timer.preset = '30';
      timer.durationMinutes = 30;
    }
  } else if (isIdle && normalizeLunchPresetKey(timer.preset) === 'custom' && customInput && !customInput.dataset.userEdited) {
    timer.durationMinutes = offsetMin;
  }
}

function setLunchDurationMinutes(minutes, preset = 'custom', manualInput = false) {
  const timer = state.timers.lunch || (state.timers.lunch = { ...TIMER_DEFAULTS.lunch });
  const mins = Math.max(1, Math.min(180, Math.round(Number(minutes) || 30)));
  const normPreset = normalizeLunchPresetKey(preset);
  timer.durationMinutes = mins;
  timer.preset = normPreset;
  timer.userPickedPreset = true;
  const customInput = document.getElementById('lunchCustomMinutes');
  if (customInput) {
    if (manualInput) {
      customInput.dataset.userEdited = '1';
      customInput.value = mins;
    } else if (normPreset === 'custom' && !customInput.dataset.userEdited) {
      customInput.value = mins;
    }
  }
  if (!timer.active) {
    timer.accumulatedMs = 0;
  }
  queueSave();
  renderTimers();
}

function playLunchCompleteChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [0, 0.22, 0.44].forEach((delay, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = idx === 2 ? 880 : 660;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + delay + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + 0.19);
    });
  } catch (_) {}
}

function fireLunchCompleteAlert(targetIlUsps, targetIlClock) {
  playLunchCompleteChime();
  try { navigator.vibrate?.([250, 120, 250, 120, 350]); } catch (_) {}
  const msg = targetIlUsps && targetIlUsps !== '--.--'
    ? `Time to ring In-Lunch (IL) — Target ${targetIlUsps} (${targetIlClock})!`
    : 'Lunch countdown finished — time to ring In-Lunch (IL)!';
  showToast(msg, 'warn', 7000);
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('TourClicks · Lunch Complete', {
        body: msg,
        icon: 'icons/tourclicks-icon.png',
        tag: 'tourclicks-lunch-timer'
      });
    }
  } catch (_) {}
}

function timerMutate(kind, action) {
  if (kind !== 'lunch') return;
  const timer = state.timers.lunch || (state.timers.lunch = { ...TIMER_DEFAULTS.lunch });
  if (!timer.durationMinutes) timer.durationMinutes = 30;
  if (action === 'start' && !timer.active) {
    // If previously finished/overdue and user taps Start again, restart fresh
    const durMs = Math.max(1, Number(timer.durationMinutes || 30)) * 60000;
    if (Number(timer.accumulatedMs || 0) >= durMs) {
      timer.accumulatedMs = 0;
    }
    timer.active = true;
    timer.startedAt = Date.now();
    timer.alertedRunAt = 0;
  } else if (action === 'stop' && timer.active) {
    timer.accumulatedMs = timerElapsed(timer);
    timer.active = false;
    timer.startedAt = null;
  } else if (action === 'reset') {
    timer.active = false;
    timer.startedAt = null;
    timer.accumulatedMs = 0;
    timer.alertedRunAt = 0;
  }
  queueSave();
  renderTimers();
}

function renderTimers() {
  const timer = state.timers?.lunch || TIMER_DEFAULTS.lunch;
  const durationMin = Math.max(1, Number(timer.durationMinutes || 30));
  const durationMs = durationMin * 60000;
  const elapsed = timerElapsed(timer);
  const remainingMs = durationMs - elapsed;
  const isOverdue = (timer.active || elapsed > 0) && remainingMs <= 0;

  const display = document.getElementById('lunchTimerDisplay');
  const card = document.getElementById('lunchTimerCard');
  const status = document.getElementById('lunchTimerStatus');
  const startBtn = document.getElementById('lunchStartBtn');
  const eyebrow = document.getElementById('lunchCountdownEyebrow');

  if (display) display.textContent = countdownFormatMs(remainingMs);
  card?.classList.toggle('active', Boolean(timer.active) && !isOverdue);
  card?.classList.toggle('overdue', Boolean(isOverdue));
  if (eyebrow) eyebrow.textContent = isOverdue ? 'Lunch time up · Overdue' : `Lunch countdown (${durationMin} min)`;
  if (startBtn) {
    startBtn.textContent = timer.active ? 'Running...' : (elapsed > 0 && remainingMs > 0 ? 'Resume' : 'Start countdown');
    startBtn.disabled = Boolean(timer.active);
  }

  const activeLunchPreset = normalizeLunchPresetKey(timer.preset || '30');
  document.querySelectorAll('#lunchPresetBar [data-lunch-preset]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.lunchPreset === activeLunchPreset);
  });

  // Compute Target In-Lunch (IL) Ring Time from Out-Lunch punch or active timer
  const day = state.days?.[activeDate()];
  const olMin = day?.outLunch ? minutesOf(day.outLunch) : null;
  let targetClock = '';
  let targetSub = '';
  if (olMin != null) {
    targetClock = clockFromMinute(olMin + durationMin);
    targetSub = `${formatClockShort(targetClock)} (OL ${formatUspsFromClock(day.outLunch)} + ${durationMin}m)`;
  } else if (timer.active || elapsed > 0) {
    const targetDt = new Date(Date.now() + remainingMs);
    targetClock = `${pad(targetDt.getHours())}:${pad(targetDt.getMinutes())}:${pad(targetDt.getSeconds())}`;
    targetSub = `${formatClockShort(targetClock)} (from countdown)`;
  }

  const targetUspsEl = document.getElementById('lunchTargetIlUsps');
  const targetClockEl = document.getElementById('lunchTargetIlClock');
  const targetUspsTxt = targetClock ? formatUspsFromClock(targetClock) : '--.--';
  if (targetUspsEl) targetUspsEl.textContent = targetUspsTxt;
  if (targetClockEl) {
    targetClockEl.textContent = targetClock ? targetSub : 'Stamp OL or Start to see target IL';
  }

  if (status) {
    if (isOverdue) {
      status.textContent = `Time up! Over ${durationMin}m by ${countdownFormatMs(remainingMs).slice(1)}`;
    } else if (timer.active) {
      status.textContent = `Counting down · ${durationMin} min lunch`;
    } else if (elapsed > 0) {
      status.textContent = `Paused · ${countdownFormatMs(remainingMs)} remaining`;
    } else {
      status.textContent = `Ready · ${durationMin} min`;
    }
  }

  // Trigger completion chime/notification once when active countdown crosses 00:00
  if (timer.active && remainingMs <= 0 && timer.startedAt && timer.alertedRunAt !== timer.startedAt) {
    timer.alertedRunAt = timer.startedAt;
    queueSave();
    fireLunchCompleteAlert(targetUspsTxt, targetClock ? formatClockShort(targetClock) : '');
  }

  const alertBtn = document.getElementById('enableLunchAlertBtn');
  if (alertBtn) {
    const canAsk = 'Notification' in window && Notification.permission === 'default';
    alertBtn.classList.toggle('hidden', !canAsk);
  }

  // Global Header Active Timer Pill & Collapsible Summary Badge
  const pill = document.getElementById('headerTimerPill');
  const pillText = document.getElementById('headerTimerText');
  const anyElapsed = elapsed > 0;
  const timerBadge = document.getElementById('timerSummaryBadge');
  const timerPanel = document.getElementById('timerPanel');
  if (timerBadge) {
    if (timer.active) {
      timerBadge.textContent = `Lunch ${countdownFormatMs(remainingMs)}`;
    } else if (anyElapsed) {
      timerBadge.textContent = `Paused · ${countdownFormatMs(remainingMs)}`;
    } else {
      timerBadge.textContent = timerPanel?.open ? `${durationMin}m · Hide` : `${durationMin}m · Open`;
    }
  }
  if (timerPanel && (timer.active || anyElapsed || getUiMode() === 'full') && !timerPanel.dataset.userToggled) {
    timerPanel.open = true;
  }
  if (pill && pillText) {
    if (timer.active) {
      pill.classList.remove('hidden');
      pillText.textContent = `Lunch ${countdownFormatMs(remainingMs)}`;
    } else {
      pill.classList.add('hidden');
    }
  }
}

function renderRetirementCountdown(rebuildDom = false) {
  const topHost = document.getElementById('retirementTopHost');
  const botHost = document.getElementById('retirementBottomHost');
  if (!topHost || !botHost) return;
  const ret = calcRetirementCountdown(new Date());
  if (!ret) {
    topHost.classList.add('hidden');
    botHost.classList.add('hidden');
    topHost.innerHTML = '';
    botHost.innerHTML = '';
    return;
  }

  const activeHost = ret.position === 'top' ? topHost : botHost;
  const inactiveHost = ret.position === 'top' ? botHost : topHost;
  inactiveHost.classList.add('hidden');
  inactiveHost.innerHTML = '';
  activeHost.classList.remove('hidden');

  if (rebuildDom || !activeHost.querySelector('[data-ret-card]')) {
    const flipLabel = ret.position === 'top' ? 'Move to bottom ↓' : 'Pin to top ↑';
    activeHost.innerHTML = `
      <div class="retirement-card" data-ret-card="1">
        <div class="retirement-head">
          <div class="retirement-title">
            <span>${escHtml(ret.label)}</span>
            <span class="tag tabular">Target ${escHtml(ret.targetDate)}</span>
          </div>
          <div class="row" style="gap:6px">
            <button type="button" class="btn small secondary" data-ret-flip-pos="1">${flipLabel}</button>
            <button type="button" class="btn small outline" data-ret-open-settings="1">Edit ⚙</button>
          </div>
        </div>
        ${ret.reached
          ? `<div class="callout info" style="margin:0"><b>Congratulations!</b> Your target retirement date (${escHtml(ret.targetDate)}) has arrived!</div>`
          : `
            <div class="retirement-clock-grid tabular">
              <div class="ret-unit"><strong class="mono" data-ret-val="years">${ret.years}</strong><span>Years</span></div>
              <div class="ret-unit"><strong class="mono" data-ret-val="months">${ret.months}</strong><span>Months</span></div>
              <div class="ret-unit"><strong class="mono" data-ret-val="days">${ret.days}</strong><span>Days</span></div>
              <div class="ret-unit"><strong class="mono" data-ret-val="hours">${pad(ret.hours)}</strong><span>Hours</span></div>
              <div class="ret-unit"><strong class="mono" data-ret-val="minutes">${pad(ret.minutes)}</strong><span>Minutes</span></div>
              <div class="ret-unit"><strong class="mono" data-ret-val="seconds">${pad(ret.seconds)}</strong><span>Seconds</span></div>
            </div>
            <div class="retirement-postal-pills tabular">
              <div class="ret-postal-pill">
                <span class="muted">Scheduled workdays (excl. N/S &amp; holidays)</span>
                <b class="mono" data-ret-val="workdays">${ret.workdays.toLocaleString()} tours</b>
              </div>
              <div class="ret-postal-pill">
                <span class="muted">USPS Pay Periods remaining</span>
                <b class="mono" data-ret-val="pp">${ret.payPeriods.toFixed(1)} PP</b>
              </div>
            </div>
          `
        }
      </div>
    `;
  }

  if (!ret.reached) {
    const setVal = (k, v) => {
      const el = activeHost.querySelector(`[data-ret-val="${k}"]`);
      if (el && el.textContent !== v) el.textContent = v;
    };
    setVal('years', String(ret.years));
    setVal('months', String(ret.months));
    setVal('days', String(ret.days));
    setVal('hours', pad(ret.hours));
    setVal('minutes', pad(ret.minutes));
    setVal('seconds', pad(ret.seconds));
    setVal('workdays', `${ret.workdays.toLocaleString()} tours`);
    setVal('pp', `${ret.payPeriods.toFixed(1)} PP`);
  }
}

/* ==================== DASHBOARD ALERTS ==================== */
function renderAlerts() {
  const now = parseDate(todayIso());
  const alerts = [];
  for (const c of state.fmlaCases) {
    if (!c.expiry) continue;
    const days = Math.ceil((parseDate(c.expiry) - now) / 86400000);
    if (days < 0) {
      alerts.push({ kind: 'bad', text: `FMLA case "${c.name}" expired ${Math.abs(days)} day(s) ago on ${c.expiry}.` });
    } else if (days <= Number(c.reminder || 30)) {
      alerts.push({ kind: days <= 7 ? 'bad' : '', text: `FMLA case "${c.name}" expires in ${days} day(s) (${c.expiry}) — renewal window active.` });
    }
  }
  document.getElementById('dashboardAlerts').innerHTML = alerts.map(a => `<div class="alert ${a.kind}">${escHtml(a.text)}</div>`).join('');
}

/* ==================== 2. CALCULATORS ==================== */
function parseCalcTime(id) {
  const format = document.getElementById('calcFormat').value;
  const v = document.getElementById(id).value;
  return format === 'usps' ? uspsToClock(v) : parseClockText(v);
}

function convertCalcFormat(newFormat) {
  const ids = ['calcSchedStart', 'calcActualStart', 'calcSchedEnd', 'calcOutLunch', 'calcInLunch'];
  for (const id of ids) {
    const el = document.getElementById(id);
    const oldFormat = newFormat === 'usps' ? 'clock' : 'usps';
    const canonical = oldFormat === 'clock' ? parseClockText(el.value) : uspsToClock(el.value);
    if (canonical) el.value = newFormat === 'usps' ? formatUspsFromClock(canonical) : formatClock(canonical);
    el.placeholder = newFormat === 'usps' ? '05.27' : '5:27 AM';
  }
  calcMakeup();
}

function calculatorSourceDate() {
  return document.getElementById('calcSourceDate')?.value || activeDate();
}

function fillCalculatorFromDate(date) {
  const source = document.getElementById('calcSourceInfo');
  const day = state.days[date];
  const s = effectiveScheduleForDate(date);
  const format = document.getElementById('calcFormat').value;
  const display = v => (!v ? '' : format === 'usps' ? formatUspsFromClock(v) : formatClock(v));

  document.getElementById('calcSchedStart').value = display(s.start);
  document.getElementById('calcActualStart').value = display(day?.beginTour || '');
  document.getElementById('calcSchedEnd').value = display(s.end);
  document.getElementById('calcOutLunch').value = display(day?.outLunch || '');
  document.getElementById('calcInLunch').value = display(day?.inLunch || '');
  document.getElementById('calcNormalLunch').value = Number(s.lunchMinutes || 30);

  if (source) source.textContent = day ? `Loaded saved timecard: ${date}` : `Loaded ${s.isNonScheduled ? 'nonscheduled' : 'weekly'} template: ${date}`;
  const picker = document.getElementById('calcSourceDate');
  if (picker) picker.value = date;
  calcMakeup();
}

function clearCalculatorInputs() {
  for (const id of ['calcActualStart', 'calcOutLunch', 'calcInLunch']) document.getElementById(id).value = '';
  document.getElementById('calcSourceInfo').textContent = 'Scenario cleared (scheduled times preserved).';
  calcMakeup();
}

function calcMakeup() {
  const ss = minutesOf(parseCalcTime('calcSchedStart'));
  const actual = minutesOf(parseCalcTime('calcActualStart'));
  const se = minutesOf(parseCalcTime('calcSchedEnd'));
  const o = minutesOf(parseCalcTime('calcOutLunch'));
  const i = minutesOf(parseCalcTime('calcInLunch'));
  const normal = Math.max(0, Number(document.getElementById('calcNormalLunch').value || 0));

  const variance = signedDelta(actual, ss);
  let lunch = null;
  if (o != null && i != null) {
    let i2 = i;
    while (i2 < o) i2 += 1440;
    lunch = Math.max(0, i2 - o);
  }
  const recovered = lunch == null ? 0 : Math.max(0, normal - lunch);
  const balance = variance == null ? null : variance - recovered;
  const personalEnd = (se == null || balance == null) ? null : se + balance;

  const stdClock = se == null ? null : clockFromMinute(se);
  const persClock = personalEnd == null ? null : clockFromMinute(personalEnd);

  const varParts = varianceDetailParts(variance);
  const varEl = document.getElementById('calcLate');
  varEl.textContent = varParts.primary;
  varEl.className = variance == null ? '' : (variance < -0.5 ? 'variance-early' : variance > 0.5 ? 'variance-late' : 'variance-ontime');
  const varSubEl = document.getElementById('calcLateSub');
  if (varSubEl) varSubEl.textContent = varParts.sub;

  const lunchUsedParts = formatDurationParts(lunch);
  document.getElementById('calcLunchUsed').textContent = lunch == null ? '--' : lunchUsedParts.hrMin;
  const lunchUsedSub = document.getElementById('calcLunchUsedSub');
  if (lunchUsedSub) lunchUsedSub.textContent = lunch == null ? '' : lunchUsedParts.sub;

  const recParts = formatDurationParts(recovered);
  document.getElementById('calcRecovered').textContent = recParts.hrMin;
  const recSub = document.getElementById('calcRecoveredSub');
  if (recSub) recSub.textContent = recParts.sub;

  const balEl = document.getElementById('calcRemaining');
  const balSub = document.getElementById('calcRemainingSub');
  balEl.className = '';
  if (balance == null) {
    balEl.textContent = '--';
    if (balSub) balSub.textContent = '';
  } else if (balance > 0.5) {
    const bp = formatDurationParts(balance);
    balEl.textContent = `${bp.hrMin} owed`;
    balEl.className = 'variance-owed';
    if (balSub) balSub.textContent = `+${bp.uspsVal.toFixed(2)} hr · ${bp.totalMin} min`;
  } else if (balance < -0.5) {
    const bp = formatDurationParts(Math.abs(balance));
    balEl.textContent = `${bp.hrMin} early credit`;
    balEl.className = 'variance-credit';
    if (balSub) balSub.textContent = `-${bp.uspsVal.toFixed(2)} hr · ${bp.totalMin} min`;
  } else {
    balEl.textContent = '0 hr 00 min';
    if (balSub) balSub.textContent = '0.00 hr · 0 min';
  }

  document.getElementById('calcStandardEnd').textContent = stdClock ? formatClock(stdClock) : '--';
  document.getElementById('calcEnd').textContent = persClock ? formatClock(persClock) : '--';
  document.getElementById('calcEndUsps').textContent = persClock ? formatUspsFromClock(persClock) : '--';

  const inpSum = document.getElementById('calcInputsSummary');
  if (inpSum) {
    const btTxt = actual != null ? formatUspsFromClock(clockFromMinute(actual)) : 'No BT';
    const lTxt = lunch != null ? `${Math.round(lunch)}m lunch` : `${normal}m sched lunch`;
    inpSum.textContent = `BT ${btTxt} · ${lTxt}`;
  }
}

function renderCalculators() {
  const u = document.getElementById('uspsInput').value.trim();
  document.getElementById('uspsResult').textContent = u ? (formatClock(uspsToClock(u)) || 'Invalid USPS time') : '--:--:--';
  const c = parseClockText(document.getElementById('clockInput').value);
  document.getElementById('clockResult').textContent = c ? formatUspsFromClock(c) : '--';
  calcMakeup();
  updatePartialCalculator();
}

/* ==================== 3. CALENDAR VIEW ==================== */
function renderUpcomingHolidays() {
  const list = document.getElementById('upcomingHolidayList');
  if (!list) return;
  const sub = document.getElementById('upcomingHolidaysSub');
  if (sub) {
    sub.textContent = state.settings?.holidayPolicy?.scheduleAwareDesignated === false
      ? 'Standard Mon–Fri observed dates'
      : `Designated for your schedule (N/S: ${regularNsDaysLabel()})`;
  }
  const today = todayIso();
  const yr = parseDate(today).getFullYear();
  const all = effectiveHolidaysAroundYear(yr)
    .filter(h => h.observed >= today || h.actual >= today)
    .sort((a, b) => a.observed.localeCompare(b.observed))
    .slice(0, 4);
  list.innerHTML = all.map(h => {
    const d = parseDate(h.observed);
    const days = Math.max(0, dateDiff(h.observed, today));
    const dateLine = h.actual === h.observed
      ? `Holiday ${h.actual}`
      : `Designated ${h.observed} · Actual ${h.actual}`;
    return `
      <div class="holiday-upcoming">
        <div class="holiday-date-badge">
          <span>${d.toLocaleDateString(undefined, { month: 'short' })}</span>
          <b>${d.getDate()}</b>
        </div>
        <div>
          <div style="font-weight:800;font-size:13.5px">${escHtml(h.name)}</div>
          <div class="smalltext muted">${escHtml(dateLine)}</div>
        </div>
        <div class="holiday-countdown tabular">${days === 0 ? 'Today' : `${days}d`}</div>
      </div>
    `;
  }).join('');
}

function formatShortCalRoute(routeId) {
  const clean = String(routeId ?? '').trim();
  if (!clean) return '';
  return /^(r|rt|rte)/i.test(clean) ? clean.slice(0, 6) : `R${clean.slice(0, 5)}`;
}

function renderCalendarCarrierGlance(up) {
  const host = document.getElementById('calendarCarrierGlance');
  if (!host) return;
  const role = up.craftRole;
  const showRot = usesRotatingSdo(up);
  const showCca = role === 'carrier_cca' && Boolean(up.ccaStartDate);
  if (!showRot && !showCca) {
    host.classList.add('hidden');
    host.innerHTML = '';
    return;
  }
  host.classList.remove('hidden');
  const today = todayIso();

  if (showRot) {
    let nextSdo = '', nextLongFri = '';
    for (let i = 0; i <= 56; i++) {
      const cand = addDaysIso(today, i);
      const info = calcRotatingSdoInfo(cand, up.sdoAnchorDate);
      if (!nextSdo && info.isRotatingSdo) nextSdo = cand;
      if (!nextLongFri && info.isRotatingSdo && info.isLongWeekend && parseDate(cand).getDay() === 5) {
        nextLongFri = cand;
      }
      if (nextSdo && nextLongFri) break;
    }
    const fmtShort = iso => {
      if (!iso) return '--';
      const d = parseDate(iso);
      return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    };
    const longEnd = nextLongFri ? addDaysIso(nextLongFri, 2) : '';
    host.innerHTML = `
      <div class="cal-glance-pills">
        <span class="tag"><i class="cal-sdo-dot" data-sdo-color="${escHtml(up.sdoColor || 'sky')}"></i> ${escHtml(CRAFT_ROLE_SHORT[role] || 'Rotating SDO')}${up.sdoGroup ? ` · Grp ${escHtml(up.sdoGroup)}` : ''}</span>
        <span class="smalltext">Next SDO: <b class="tabular">${escHtml(fmtShort(nextSdo))}</b></span>
        ${nextLongFri ? `<span class="smalltext">Next 3-Day Weekend: <b class="tabular">${escHtml(fmtShort(nextLongFri))} – ${escHtml(fmtShort(longEnd))}</b></span>` : ''}
      </div>
      ${nextLongFri ? `<button type="button" class="btn small outline" data-cal-jump-iso="${escHtml(nextLongFri)}">Jump to Long Wknd →</button>` : ''}
    `;
    return;
  }

  const term = calcCca360TermStatus(up.ccaStartDate, today);
  if (!term) {
    host.classList.add('hidden');
    return;
  }
  host.innerHTML = `
    <div class="cal-glance-pills">
      <span class="tag fmla">CCA 360-Day Term · Day ${term.clampedTermDay}/360</span>
      <span class="smalltext tabular">5-Day Break: <b>${escHtml(term.breakStartDate)} – ${escHtml(term.breakEndDate)}</b></span>
    </div>
    <button type="button" class="btn small outline" data-cal-jump-iso="${escHtml(term.breakStartDate)}">Jump to Break →</button>
  `;
}

function renderCalendar() {
  const y = calendarCursor.getFullYear(), m = calendarCursor.getMonth();
  document.getElementById('calendarTitle').textContent = calendarCursor.toLocaleString(undefined, { month: 'long', year: 'numeric' });
  const mPicker = document.getElementById('calendarMonthPicker');
  if (mPicker) mPicker.value = `${y}-${pad(m + 1)}`;
  const grid = document.getElementById('calendarGrid');
  grid.innerHTML = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(x => `<div class="dow">${x}</div>`).join('');

  const up = normalizeUserProfile(state.settings?.userProfile);
  const role = up.craftRole;
  const showRotatingSdo = usesRotatingSdo(up);
  const showCcaBis = role === 'carrier_cca' && Boolean(up.ccaStartDate);
  const showCarrierDots = isCarrierRole(role);

  grid.classList.toggle('carrier-sdo-mode', showRotatingSdo);
  renderCalendarCarrierGlance(up);

  document.getElementById('calLegendSdo')?.classList.toggle('hidden', !showRotatingSdo);
  document.getElementById('calLegendBis')?.classList.toggle('hidden', !showCcaBis);
  document.getElementById('calLegendCarrierLog')?.classList.toggle('hidden', !showCarrierDots);

  const first = new Date(y, m, 1, 12);
  const start = addDays(first, -first.getDay());
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i), iso = isoDate(d);
    const day = state.days[iso], calc = day ? calcDay(day) : null;
    const leaves = state.leaves.filter(x => x.date === iso);
    const hCtx = holidayContextForDate(iso);
    const holiday = hCtx?.holiday || null;
    const entries = state.entries.filter(e => e.date === iso);
    const cases = state.fmlaCases.filter(c => c.expiry === iso || (c.expiry && isoDate(addDays(parseDate(c.expiry), -Number(c.reminder || 30))) === iso));
    const pp = payPeriodFor(iso);
    const payday = isPayday(iso);
    const ppStart = pp.periodStart === iso;
    const unavailable = leaves.some(l => l.unavailable);
    const sched = effectiveScheduleForDate(iso);

    const sdoInfo = showRotatingSdo ? calcRotatingSdoInfo(iso, up.sdoAnchorDate) : null;
    const isRotSdoCell = Boolean(sdoInfo?.isRotatingSdo);
    const isBisCell = showCcaBis && isCcaBreakInServiceDate(iso, up.ccaStartDate);
    const t6RouteInfo = role === 'carrier_t6' ? resolveAssignedRouteForDate(iso, up, state.routeOverrides) : null;

    const dots = [];
    if (day?.beginTour) dots.push('work');
    if (calc?.late > 0.5) dots.push('late');
    if (leaves.some(l => Number(l.hours || 0) > 0 && leaveCharge(l) !== 'holiday')) dots.push('leave');
    if (leaves.some(l => String(leaveProtection(l) || '').startsWith('fmla')) || cases.length) dots.push('fmla');
    if (hCtx) dots.push('holiday');
    if (entries.length) dots.push('note');
    if (showCarrierDots && ((state.carrierLogs || []).some(l => l.date === iso) || (state.scheduleProofs || []).some(p => p.date === iso))) {
      dots.push('carrier');
    }

    const cls = [
      'day',
      d.getMonth() !== m ? 'other' : '',
      iso === todayIso() ? 'today' : '',
      pp.pp % 2 === 1 ? 'pp-gold' : '',
      isRotSdoCell ? 'sdo-day' : '',
      isBisCell ? 'bis-day' : '',
      hCtx?.isActive ? 'holiday-day' : '',
      payday ? 'payday' : '',
      unavailable ? 'unavailable' : ''
    ].filter(Boolean).join(' ');

    const topRightBadge = payday
      ? '<span class="payday-mark">PAY</span>'
      : (hCtx?.isActive
          ? `<span class="holiday-mark" title="${escHtml(holiday.name)}">${hCtx.isDesignatedShift ? 'DH' : 'H'}</span>`
          : '');

    const midBadges = [];
    if (ppStart) midBadges.push(`<span class="pp-start">PP${pad(pp.pp)}</span>`);
    if (hCtx && payday && hCtx.isActive) {
      midBadges.push(`<span class="holiday-mark" title="${escHtml(holiday.name)}">${hCtx.isDesignatedShift ? 'DH' : 'H'}</span>`);
    } else if (hCtx && !hCtx.isActive) {
      midBadges.push('<span class="calendar-ns" title="Actual holiday (shifted to Designated Holiday)">NS·H</span>');
    } else if (isBisCell) {
      midBadges.push('<span class="calendar-bis" title="CCA 5-Day Break in Service">BIS</span>');
    } else if (isRotSdoCell) {
      midBadges.push(`<span class="calendar-sdo" title="Rotating Scheduled Day Off${sdoInfo.isLongWeekend ? ' (3-Day Long Weekend)' : ''}">${sdoInfo.isLongWeekend ? 'SDO★' : 'SDO'}</span>`);
    } else if (sched.isNonScheduled) {
      midBadges.push('<span class="calendar-ns">NS</span>');
    }

    if (role === 'carrier_t6' && t6RouteInfo?.routeId && (!sched.isNonScheduled || t6RouteInfo.isOverride)) {
      const slotCls = !t6RouteInfo.isOverride && t6RouteInfo.swingSlot ? ` t6-slot-${t6RouteInfo.swingSlot}` : '';
      midBadges.push(`<span class="cal-route-badge${slotCls}${t6RouteInfo.isOverride ? ' is-override' : ''}" title="Route ${escHtml(t6RouteInfo.routeId)}${t6RouteInfo.isOverride ? ' (Override)' : ''}">${escHtml(formatShortCalRoute(t6RouteInfo.routeId))}${t6RouteInfo.isOverride ? '*' : ''}</span>`);
    }

    const sdoColorAttr = isRotSdoCell ? ` data-sdo-color="${escHtml(up.sdoColor || 'sky')}"` : '';

    grid.insertAdjacentHTML('beforeend', `
      <button type="button" class="${cls}" data-date="${iso}"${sdoColorAttr}>
        <div class="day-top-row">
          <span class="num">${d.getDate()}</span>
          ${topRightBadge}
        </div>
        <div class="pp tabular">PP${pad(pp.pp)}-W${pp.week}</div>
        ${midBadges.length ? `<div class="day-mid-row">${midBadges.join('')}</div>` : ''}
        <div class="dots">${[...new Set(dots)].map(x => `<span class="dot ${x}"></span>`).join('')}</div>
      </button>
    `);
  }
  grid.querySelectorAll('.day').forEach(b => b.addEventListener('click', () => openDayDialog(b.dataset.date)));
  renderUpcomingHolidays();
}

function openDayDialog(date) {
  const day = state.days[date];
  const leaves = state.leaves.filter(x => x.date === date);
  const entries = state.entries.filter(e => e.date === date);
  const hCalc = calcHolidayForDate(date);
  const holiday = hCalc?.holiday || null;
  const pp = payPeriodFor(date);

  document.getElementById('dialogTitle').textContent = `${date} · PP${pad(pp.pp)}-WK${pp.week}`;
  let body = '';
  if (day && (day.beginTour || day.endTour)) {
    const c = calcDay(day);
    const punch = (label, key) => `
      <div class="report-punch">
        <span>${label}</span>
        <b class="tabular">${day[key] ? `${formatClockShort(day[key])} · ${formatUspsFromClock(day[key])}` : 'Missing'}</b>
      </div>
    `;
    body += `
      <div class="smalltext muted" style="margin-bottom:8px">Schedule: ${formatClockShort(day.schedStart)} – ${formatClockShort(day.schedEnd)}</div>
      <div class="leave-entry-grid">${punch('BT', 'beginTour')}${punch('OL', 'outLunch')}${punch('IL', 'inLunch')}${punch('ET', 'endTour')}</div>
      <p class="smalltext" style="margin:10px 0"><b>Worked:</b> ${fmtMinutes(c.worked)} · <b>OT:</b> ${fmtHours(c.regularOt)} · <b>POT:</b> ${fmtHours(c.penaltyOt)} · <b>Night:</b> ${fmtHours(c.nightHours)}</p>
    `;
  } else {
    body += `<p class="smalltext muted">No clock rings recorded for ${date}.</p>`;
  }

  if (isPayday(date)) body += `<p><span class="tag">Pay day</span></p>`;
  if (hCalc) {
    if (hCalc.isShiftedActualOnly) {
      body += `<div class="callout info" style="margin:8px 0"><b>${escHtml(holiday.name)}</b> (Actual holiday on N/S day) — Designated Holiday shifted to <b>${escHtml(holiday.observed)}</b>.</div>`;
    } else {
      const compTxt = hCalc.exchange
        ? `Worked (Code 57) + <b>+${hCalc.alCreditHours.toFixed(2)} h credited to Annual Leave (Code ${escHtml(hCalc.exchangeCode)})</b>`
        : hCalc.worked
          ? `Worked (Code 57) + <b>${hCalc.totalHolidayLeaveCode58.toFixed(2)} h Holiday Leave Pay (Code 58)</b>`
          : `Day Off — <b>${hCalc.totalHolidayLeaveCode58.toFixed(2)} h Paid Holiday Leave (Code 58)</b>`;
      body += `<div class="callout info" style="margin:8px 0"><span class="tag holiday">${hCalc.isDesignatedShift ? 'Designated Holiday' : 'Holiday'}</span> <b>${escHtml(holiday.name)}</b><div class="smalltext" style="margin-top:4px">${compTxt}</div></div>`;
    }
  }
  if (leaves.length) {
    body += leaves.map(l => `
      <div class="callout info" style="margin:8px 0">
        <b>${escHtml(leaveDisplay(l))}</b> — ${Number(l.hours || 0).toFixed(2)} h${l.fromTime && l.thruTime ? ` (${formatClockShort(l.fromTime)}–${formatClockShort(l.thruTime)})` : ''}
        ${l.note ? `<div class="smalltext" style="margin-top:4px">${escHtml(l.note)}</div>` : ''}
      </div>
    `).join('');
  }
  if (entries.length) body += `<p class="smalltext"><b>${entries.length}</b> timeline entry / photo attachment(s).</p>`;

  const up = normalizeUserProfile(state.settings?.userProfile);
  if (isCarrierRole(up.craftRole)) {
    const rInfo = resolveAssignedRouteForDate(date, up, state.routeOverrides);
    const sdo = isRotatingCarrierRole(up.craftRole) && up.sdoAnchorDate ? calcRotatingSdoInfo(date, up.sdoAnchorDate) : null;
    const isBis = up.craftRole === 'carrier_cca' && up.ccaStartDate && isCcaBreakInServiceDate(date, up.ccaStartDate);
    const dayCLogs = (state.carrierLogs || []).filter(l => l.date === date);
    const dayProofs = (state.scheduleProofs || []).filter(p => p.date === date);

    if (isBis) {
      body += `<div class="alert" style="margin:8px 0"><b>CCA 5-Day Break in Service</b></div>`;
    } else if (sdo?.isRotatingSdo) {
      body += `<div class="callout info" style="margin:8px 0"><b>Rotating Scheduled Day Off (SDO)</b>${sdo.isLongWeekend ? ' · 3-Day Long Weekend' : ''}</div>`;
    }

    body += `
      <div class="callout info" style="margin:8px 0">
        <div class="row between" style="gap:8px">
          <span><b>Assigned Route:</b> ${rInfo.routeId ? `Route ${escHtml(rInfo.routeId)}${rInfo.isOverride ? ' (Override)' : (rInfo.swingSlot ? ` (Swing #${rInfo.swingSlot})` : '')}` : 'Not set'}</span>
        </div>
        <div class="row" style="margin-top:6px;gap:6px">
          <input id="dialogRouteOverrideInput" value="${escHtml(rInfo.isOverride ? rInfo.routeId : (rInfo.routeId || ''))}" placeholder="Override Route ID" maxlength="12" style="max-width:150px;min-height:32px;padding:4px 8px" />
          <button type="button" class="btn small secondary" id="dialogSaveRouteOverrideBtn">Save route</button>
          ${rInfo.isOverride ? `<button type="button" class="btn small outline" id="dialogClearRouteOverrideBtn">Reset</button>` : ''}
        </div>
      </div>
    `;
    if (dayCLogs.length) {
      body += dayCLogs.map(l => {
        const fmt = formatCarrierLogSummary(l);
        return `<div class="smalltext" style="padding:6px 8px;border:1px solid var(--border);border-radius:8px;margin:5px 0"><b>${escHtml(fmt.title)}</b> · ${escHtml(fmt.metric)} · <span class="tag ${fmt.badgeCls}">${escHtml(fmt.badge)}</span>${fmt.detail ? `<div class="muted">${escHtml(fmt.detail)}</div>` : ''}</div>`;
      }).join('');
    }
    if (dayProofs.length) {
      body += `<p class="smalltext"><b>${dayProofs.length}</b> posted schedule proof record(s) saved for this date.</p>`;
    }
  }

  body += `<div class="row" style="margin-top:12px"><button type="button" class="btn" id="dialogOpenDateBtn">Open in Today</button><button type="button" class="btn secondary" id="dialogOpen1260Btn">PS Form 1260</button><button type="button" class="btn outline" id="dialogOpenTimelineBtn">Open Timeline</button></div>`;

  const bodyEl = document.getElementById('dialogBody');
  bodyEl.innerHTML = body;
  bodyEl.querySelector('#dialogSaveRouteOverrideBtn')?.addEventListener('click', () => {
    const val = bodyEl.querySelector('#dialogRouteOverrideInput')?.value || '';
    setManualRouteOverrideForDate(date, val);
    openDayDialog(date);
  });
  bodyEl.querySelector('#dialogClearRouteOverrideBtn')?.addEventListener('click', () => {
    setManualRouteOverrideForDate(date, '');
    openDayDialog(date);
  });
  bodyEl.querySelector('#dialogOpenDateBtn')?.addEventListener('click', () => {
    document.getElementById('dayDialog').close();
    setActiveDate(date, 'today');
  });
  bodyEl.querySelector('#dialogOpen1260Btn')?.addEventListener('click', () => {
    document.getElementById('dayDialog').close();
    open1260Dialog(date);
  });
  bodyEl.querySelector('#dialogOpenTimelineBtn')?.addEventListener('click', () => {
    document.getElementById('dayDialog').close();
    setActiveDate(date, 'timelineView');
  });
  document.getElementById('dayDialog').showModal();
}

/* ==================== 4. TIMELINE & PHOTO EVIDENCE ==================== */
function dateKind(type) {
  const t = String(type || '').toLowerCase();
  if (t.includes('safety')) return 'safety';
  if (t.includes('equipment')) return 'equipment';
  if (t.includes('leave')) return 'leave';
  if (t.includes('comparison') || t.includes('ocr')) return 'comparison';
  return 'note';
}

function renderDateStrip(selected = activeDate()) {
  const strip = document.getElementById('timelineDateStrip');
  if (!strip) return;
  const center = parseDate(selected);
  const days = [];
  for (let offset = -4; offset <= 4; offset++) {
    const d = addDays(center, offset), iso = isoDate(d);
    days.push(`
      <button class="date-chip ${iso === selected ? 'selected' : ''} ${iso === todayIso() ? 'today-chip' : ''}" type="button" data-date="${iso}">
        <span class="weekday">${d.toLocaleDateString(undefined, { weekday: 'short' })}</span>
        <span class="daynum tabular">${d.getDate()}</span>
        <span class="month">${d.toLocaleDateString(undefined, { month: 'short' })}</span>
      </button>
    `);
  }
  strip.innerHTML = days.join('');
}

function renderTimeline(date) {
  const list = state.entries
    .filter(e => e.date === date)
    .sort((a, b) => (parseClockText(a.time) || String(a.time || '')).localeCompare(parseClockText(b.time) || String(b.time || '')));
  const el = document.getElementById('timeline');
  if (!el) return;
  renderDateStrip(date);
  if (!list.length) {
    el.innerHTML = '<div class="muted smalltext">No timeline entries for this date yet.</div>';
    return;
  }
  el.innerHTML = list.map(e => {
    const displayTime = formatClockShort(e.time) || formatClock(e.time) || e.time;
    const uspsTime = formatUspsFromClock(e.time);
    return `
    <article class="release-event" data-kind="${dateKind(e.type)}">
      <div class="release-event-card">
        <div class="release-event-top">
          <div>
            <div class="release-event-type">${escHtml(e.type)}</div>
            <div class="release-event-meta">Recorded ${new Date(e.createdAt).toLocaleString()}</div>
          </div>
          <div class="release-event-time tabular" style="text-align:right">
            <div>${escHtml(displayTime)}</div>
            ${uspsTime ? `<div class="smalltext muted mono">${escHtml(uspsTime)} USPS</div>` : ''}
          </div>
        </div>
        ${e.text ? `<div class="release-event-text">${escHtml(e.text)}</div>` : ''}
        ${e.images?.length ? `<div class="event-images">${e.images.map((x, idx) => {
          const src = typeof x === 'string' ? x : x.data;
          return `<button class="event-image-button no-print" type="button" data-open-img="${e.id}:${idx}"><img src="${src}" alt="Attachment ${idx + 1}" /></button>`;
        }).join('')}</div>` : ''}
        ${e.audioMemos?.length ? `<div class="voice-memo-list">${e.audioMemos.map((m, idx) => {
          const mm = Math.floor((m.durationSec || 0) / 60);
          const ss = pad((m.durationSec || 0) % 60);
          return `<div class="voice-memo-item">
            <span class="tag tabular">🎤 ${mm}:${ss}</span>
            <audio controls preload="none" src="${m.dataUrl}"></audio>
            <button type="button" class="btn small outline no-print" data-dl-audio="${e.id}:${idx}">Download</button>
          </div>`;
        }).join('')}</div>` : ''}
        <div class="release-event-actions no-print">
          ${e.images?.length ? `<span class="tag">${e.images.length} photo${e.images.length === 1 ? '' : 's'}</span>` : ''}
          ${e.audioMemos?.length ? `<span class="tag">${e.audioMemos.length} voice memo${e.audioMemos.length === 1 ? '' : 's'}</span>` : ''}
          <button class="btn small danger" type="button" data-del-entry="${e.id}" style="margin-left:auto">Delete</button>
        </div>
      </div>
    </article>
  `;
  }).join('');
}

function isHeic(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  return ext === 'heic' || ext === 'heif' || /hei[cf]/i.test(file.type || '');
}

function compressImage(file) {
  if (isHeic(file)) {
    return Promise.reject(new Error(`${file.name}: HEIC/HEIF is not decoded natively here — convert or share as JPG/PNG/WebP.`));
  }
  return new Promise((resolve, reject) => {
    const img = new Image(), reader = new FileReader();
    reader.onload = () => { img.src = reader.result; };
    reader.onerror = () => reject(new Error(`${file.name}: could not read file.`));
    img.onerror = () => reject(new Error(`${file.name}: unsupported image format.`));
    img.onload = () => {
      const max = 1600;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve({ name: file.name, data: c.toDataURL('image/jpeg', 0.82) });
    };
    reader.readAsDataURL(file);
  });
}

let pendingAudioMemos = [];
let activeMediaRecorder = null;
let activeMediaStream = null;
let activeAudioChunks = [];
let activeVoiceStartedAt = 0;
let activeVoiceInterval = null;
let activeSpeechRec = null;
const MAX_VOICE_MEMO_SECONDS = 180;

function pickSupportedAudioMime() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
  for (const mime of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function renderPendingAudioMemos() {
  const host = document.getElementById('pendingAudioMemosList');
  if (!host) return;
  if (!pendingAudioMemos.length) {
    host.innerHTML = '';
    return;
  }
  host.innerHTML = pendingAudioMemos.map((m, idx) => {
    const mm = Math.floor((m.durationSec || 0) / 60);
    const ss = pad((m.durationSec || 0) % 60);
    return `
      <div class="voice-memo-item">
        <span class="tag tabular">🎤 ${mm}:${ss}</span>
        <audio controls preload="metadata" src="${m.dataUrl}"></audio>
        <button type="button" class="btn small danger" data-remove-pending-audio="${idx}" style="min-height:28px;padding:2px 8px">×</button>
      </div>
    `;
  }).join('');
}

function stopVoiceMemoRecording() {
  if (activeVoiceInterval) {
    clearInterval(activeVoiceInterval);
    activeVoiceInterval = null;
  }
  if (activeMediaRecorder && activeMediaRecorder.state !== 'inactive') {
    try { activeMediaRecorder.stop(); } catch (_) {}
  }
  const btn = document.getElementById('recordVoiceBtn');
  if (btn) {
    btn.textContent = '🎤 Record voice memo';
    btn.classList.remove('danger');
    btn.classList.add('secondary');
  }
  document.getElementById('voiceMemoTimer')?.classList.add('hidden');
}

async function toggleVoiceMemoRecording() {
  if (activeMediaRecorder && activeMediaRecorder.state === 'recording') {
    stopVoiceMemoRecording();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    showToast('Voice recording is not supported in this browser.', 'warn');
    return;
  }
  try {
    activeMediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = pickSupportedAudioMime();
    const opts = { audioBitsPerSecond: 24000 };
    if (mime) opts.mimeType = mime;
    activeAudioChunks = [];
    activeMediaRecorder = new MediaRecorder(activeMediaStream, opts);
    activeVoiceStartedAt = Date.now();

    activeMediaRecorder.ondataavailable = e => {
      if (e.data && e.data.size > 0) activeAudioChunks.push(e.data);
    };
    activeMediaRecorder.onstop = () => {
      const durationSec = Math.max(1, Math.round((Date.now() - activeVoiceStartedAt) / 1000));
      const finalMime = activeMediaRecorder?.mimeType || mime || 'audio/webm';
      const blob = new Blob(activeAudioChunks, { type: finalMime });
      activeAudioChunks = [];
      if (activeMediaStream) {
        activeMediaStream.getTracks().forEach(t => t.stop());
        activeMediaStream = null;
      }
      if (blob.size > 0) {
        const reader = new FileReader();
        reader.onload = () => {
          pendingAudioMemos.push({
            id: uid(),
            mime: finalMime,
            durationSec,
            dataUrl: String(reader.result || ''),
            createdAt: new Date().toISOString()
          });
          renderPendingAudioMemos();
          showToast(`Voice memo recorded (${Math.floor(durationSec / 60)}:${pad(durationSec % 60)}). Tap Add timestamped entry to save.`, 'good');
        };
        reader.readAsDataURL(blob);
      }
    };

    activeMediaRecorder.start(500);
    const btn = document.getElementById('recordVoiceBtn');
    if (btn) {
      btn.textContent = '⏹ Stop recording';
      btn.classList.remove('secondary');
      btn.classList.add('danger');
    }
    const timerWrap = document.getElementById('voiceMemoTimer');
    const timerTxt = document.getElementById('voiceMemoTimerText');
    timerWrap?.classList.remove('hidden');
    if (timerTxt) timerTxt.textContent = '0:00';
    activeVoiceInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - activeVoiceStartedAt) / 1000);
      if (timerTxt) timerTxt.textContent = `${Math.floor(elapsed / 60)}:${pad(elapsed % 60)}`;
      if (elapsed >= MAX_VOICE_MEMO_SECONDS) {
        stopVoiceMemoRecording();
        showToast('Reached 3:00 voice memo limit.', 'info');
      }
    }, 250);
  } catch (err) {
    console.warn('Voice memo error:', err);
    showToast('Microphone permission denied or unavailable.', 'bad');
  }
}

function toggleSpeechDictation() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) return;
  const btn = document.getElementById('dictateTextBtn');
  if (activeSpeechRec) {
    try { activeSpeechRec.stop(); } catch (_) {}
    activeSpeechRec = null;
    if (btn) btn.textContent = 'Dictate to text';
    return;
  }
  const rec = new SpeechRec();
  rec.continuous = false;
  rec.interimResults = false;
  rec.lang = navigator.language || 'en-US';
  activeSpeechRec = rec;
  if (btn) btn.textContent = '⏹ Stop dictating';
  rec.onresult = e => {
    const transcript = [...e.results].map(r => r[0]?.transcript || '').join(' ').trim();
    if (transcript) {
      const box = document.getElementById('entryText');
      if (box) box.value = box.value.trim() ? `${box.value.trim()} ${transcript}` : transcript;
      showToast('Dictation added to note.', 'good', 2000);
    }
  };
  rec.onerror = () => {
    activeSpeechRec = null;
    if (btn) btn.textContent = 'Dictate to text';
    showToast('Speech dictation unavailable offline or blocked.', 'info', 2400);
  };
  rec.onend = () => {
    activeSpeechRec = null;
    if (btn) btn.textContent = 'Dictate to text';
  };
  try { rec.start(); } catch (_) {}
}

async function addTimelineEntry() {
  const date = document.getElementById('timelineDate')?.value || activeDate();
  const timeInput = document.getElementById('entryTime');
  const uspsInput = document.getElementById('entryTimeUsps');
  const rawClock = timeInput?.value.trim() || '';
  const rawUsps = uspsInput?.value.trim() || '';

  let parsedTime = null;
  if (!entryTimeLockedManual) {
    parsedTime = rawClock ? parseClockText(rawClock) : `${nowTimeHm()}:00`;
  } else if (entryTimeLastSource === 'usps') {
    if (!rawUsps) {
      uspsInput?.classList.add('field-error');
      showToast('Enter USPS time like 08.25 or 13.50 (or tap Now).', 'bad');
      return;
    }
    parsedTime = uspsToClock(rawUsps);
    if (!parsedTime) {
      uspsInput?.classList.add('field-error');
      showToast('Enter valid USPS hundredths between 00.00 and 23.99.', 'bad');
      return;
    }
  } else {
    if (!rawClock) {
      if (rawUsps && uspsToClock(rawUsps)) {
        parsedTime = uspsToClock(rawUsps);
      } else {
        timeInput?.classList.add('field-error');
        showToast('Complete both hours and minutes (or tap Now).', 'bad');
        return;
      }
    } else {
      parsedTime = parseClockText(rawClock);
    }
    if (!parsedTime) {
      timeInput?.classList.add('field-error');
      showToast('Choose a valid time (or tap Now).', 'bad');
      return;
    }
  }
  timeInput?.classList.remove('field-error');
  uspsInput?.classList.remove('field-error');

  const text = document.getElementById('entryText').value.trim();
  const fileInput = document.getElementById('entryImages');
  const files = [...(fileInput.files || [])];
  if (!text && !files.length) {
    showToast('Enter a note or attach a photo.', 'warn');
    return;
  }
  const images = [];
  for (const f of files) {
    try {
      images.push(await compressImage(f));
    } catch (err) {
      showToast(err.message, 'bad');
    }
  }
  if (!text && !images.length && !pendingAudioMemos.length) return;
  state.entries.push({
    id: uid(),
    date,
    time: parsedTime,
    type: document.getElementById('entryType').value,
    text,
    images,
    audioMemos: pendingAudioMemos.slice(),
    createdAt: new Date().toISOString()
  });
  document.getElementById('entryText').value = '';
  fileInput.value = '';
  pendingAudioMemos = [];
  renderPendingAudioMemos();
  document.getElementById('entryImagesLabel').textContent = 'Images are compressed locally before storage.';
  refreshLiveEntryTime(true);
  queueSave();
  renderTimeline(date);
  renderCalendar();
  showToast('Timeline entry added.', 'good');
}

function openTimelineImage(entryId, index) {
  const entry = state.entries.find(e => e.id === entryId);
  const rawImg = entry?.images?.[index];
  if (!rawImg) return;
  const img = typeof rawImg === 'string' ? { data: rawImg, name: 'attachment.jpg' } : rawImg;
  activeTimelineImage = { entry, img, index };
  document.getElementById('imageViewer').src = img.data;
  document.getElementById('imageDialogTitle').textContent = `${entry.type} · Photo ${index + 1}`;
  document.getElementById('imageDialogMeta').textContent = `${entry.date} at ${entry.time}`;
  document.getElementById('imageActionStatus').textContent = '';
  document.getElementById('imageDialog').showModal();
}

/* ==================== 5. LEAVE, PARTIAL LEAVE & PS FORM 3971 ==================== */
function syncTimePair(clockId, uspsId, source, callback) {
  const clock = document.getElementById(clockId), usps = document.getElementById(uspsId);
  if (!clock || !usps) return null;
  let value = '';
  if (source === 'usps') {
    value = uspsToClock(usps.value);
    if (usps.value.trim() && !value) { usps.classList.add('field-error'); return null; }
    usps.classList.remove('field-error');
    clock.value = value ? formatClock(value) : '';
  } else {
    value = parseClockText(clock.value);
    if (clock.value.trim() && !value) { clock.classList.add('field-error'); return null; }
    clock.classList.remove('field-error');
    usps.value = value ? formatUspsFromClock(value) : '';
  }
  if (callback) callback();
  return value || '';
}

function pairValue(clockId, uspsId) {
  const c = document.getElementById(clockId), u = document.getElementById(uspsId);
  if (!c || !u) return '';
  if (c.value.trim()) return parseClockText(c.value) || null;
  if (u.value.trim()) return uspsToClock(u.value) || null;
  return '';
}

function intervalHours(from, to) {
  const a = minutesOf(from), b = minutesOf(to);
  if (a == null || b == null) return null;
  return Math.max(0, canonicalAfter(b, a) - a) / 60;
}

function syncLeaveLunchBaselineForDate(date) {
  const s = effectiveScheduleForDate(date || todayIso());
  const lunchInput = document.getElementById('leaveLunchMinutes');
  if (lunchInput && !lunchInput.dataset.userEdited) {
    lunchInput.value = s.isNonScheduled ? 0 : Number(s.lunchMinutes ?? state.settings.lunchMinutes ?? 30);
  }
}

function isCurrentLeavePartialDay() {
  const date = document.getElementById('leaveStart')?.value || activeDate();
  const schedHours = scheduledHoursForDate(date) || 8;
  const from = pairValue('leaveFromClock', 'leaveFromUsps');
  const thru = pairValue('leaveThruClock', 'leaveThruUsps');
  const mode = document.getElementById('leaveLunchMode')?.value || 'auto';
  const lunchMin = document.getElementById('leaveLunchMinutes')?.value;
  const manualVal = document.getElementById('leaveManualHours')?.value;
  const hasManual = manualVal != null && String(manualVal).trim() !== '' && isFinite(Number(manualVal));

  if (from && thru) {
    const calc = calcTimedLeaveHours(date, from, thru, {
      mode,
      lunchMinutesOverride: lunchMin,
      manualHours: manualVal
    });
    if (calc && isFinite(calc.finalHours)) {
      return calc.finalHours > 0 && calc.finalHours < schedHours - 0.02;
    }
    return true;
  }
  if (hasManual) {
    const mh = Number(manualVal);
    return mh > 0 && mh < schedHours - 0.02;
  }
  const daily = Number(document.getElementById('leaveDailyHours')?.value || 8);
  return daily > 0 && daily < schedHours - 0.02;
}

function syncOfficialLeaveCode(resetManual = false) {
  const codeEl = document.getElementById('leaveCode');
  const hintEl = document.getElementById('leaveCodeHint');
  if (!codeEl) return;
  if (resetManual) delete codeEl.dataset.userEdited;

  const charge = document.getElementById('leaveCharge')?.value || 'annual';
  const reason = document.getElementById('leaveReason')?.value || 'vacation';
  const protection = document.getElementById('leaveProtection')?.value || 'none';
  const isPartialDay = isCurrentLeavePartialDay();

  const resolved = resolveUspsLeaveCode({ charge, reason, protection, isPartialDay });
  if (!codeEl.dataset.userEdited) {
    codeEl.value = resolved.code;
  }
  if (hintEl) {
    hintEl.textContent = codeEl.dataset.userEdited
      ? `Custom override (official: ${resolved.code || '--'} — ${resolved.label})`
      : `${resolved.label} · editable`;
  }
  document.getElementById('wwlForm5980Hint')?.classList.toggle('hidden', charge !== 'wounded-warrior');
}

function updatePartialStatus() {
  const from = pairValue('leaveFromClock', 'leaveFromUsps');
  const thru = pairValue('leaveThruClock', 'leaveThruUsps');
  const status = document.getElementById('partialLeaveStatus');
  if (!status) return;
  const date = document.getElementById('leaveStart')?.value || activeDate();
  const mode = document.getElementById('leaveLunchMode')?.value || 'auto';
  const lunchMin = document.getElementById('leaveLunchMinutes')?.value;
  const manualVal = document.getElementById('leaveManualHours')?.value;

  if (from === null || thru === null) {
    status.textContent = 'Invalid time format in partial interval.';
    status.className = 'partial-leave-status bad';
    return;
  }
  if (!from && !thru) {
    const hasManual = manualVal != null && String(manualVal).trim() !== '';
    status.textContent = hasManual
      ? `Manual hours override active: ${Number(manualVal).toFixed(2)} h per scheduled day.`
      : `Full / multi-day mode. Scheduled lunch (${Number(lunchMin || 0)} min) is already excluded from scheduled work hours.`;
    status.className = hasManual ? 'partial-leave-status good' : 'partial-leave-status';
    return;
  }
  if (!from || !thru) {
    status.textContent = 'Enter both From and Thru for a timed partial-day request.';
    status.className = 'partial-leave-status bad';
    return;
  }

  const calc = calcTimedLeaveHours(date, from, thru, {
    mode,
    lunchMinutesOverride: lunchMin,
    manualHours: manualVal
  });
  if (!calc) return;
  const netParts = formatDurationParts(calc.finalHours * 60);
  const lunchNote = calc.deductedLunchMinutes > 0
    ? ` (${Math.round(calc.deductedLunchMinutes)}m unpaid lunch deducted)`
    : ' (no lunch deducted)';
  const overrideNote = calc.isManualOverride ? ` [Manual override; auto was ${calc.calculatedHours.toFixed(2)} h]` : '';
  status.textContent = `${formatClockShort(from)} to ${formatClockShort(thru)} → ${calc.finalHours.toFixed(2)} h (${netParts.hrMin})${lunchNote}${overrideNote}`;
  status.className = 'partial-leave-status good';
}

function updatePartialCalculator() {
  const from = pairValue('calcLeaveFromClock', 'calcLeaveFromUsps');
  const thru = pairValue('calcLeaveThruClock', 'calcLeaveThruUsps');
  const out = document.getElementById('calcPartialLeaveHours');
  const sub = document.getElementById('calcPartialLeaveSub');
  if (!out) return;
  if (!from || !thru) {
    out.textContent = '--';
    if (sub) sub.textContent = '';
    return;
  }
  const date = activeDate();
  const mode = document.getElementById('calcLeaveLunchMode')?.value || 'auto';
  const lunchMin = document.getElementById('calcLeaveLunchMin')?.value;
  const calc = calcTimedLeaveHours(date, from, thru, { mode, lunchMinutesOverride: lunchMin });
  if (!calc) {
    out.textContent = '--';
    if (sub) sub.textContent = '';
    return;
  }
  const parts = formatDurationParts(calc.finalHours * 60);
  out.textContent = `${calc.finalHours.toFixed(2)} h  (${parts.hrMin})`;
  if (sub) {
    const rawParts = formatDurationParts(calc.rawSpanMinutes);
    sub.textContent = calc.deductedLunchMinutes > 0
      ? `Clock span ${rawParts.hrMin} − ${Math.round(calc.deductedLunchMinutes)}m lunch = ${parts.totalMin} min`
      : `Clock span ${rawParts.hrMin} (${parts.totalMin} min · no lunch deducted)`;
  }
}

function leaveWorkOverlapMinutes(date, fromTime, thruTime) {
  const day = state.days[date];
  if (!day || !fromTime || !thruTime) return 0;
  const c = calcDay(day);
  const anchor = minutesOf(day.schedStart) ?? minutesOf(day.beginTour);
  const raw = minutesOf(fromTime);
  if (raw == null) return 0;
  const a = canonicalNear(raw, anchor);
  const b = canonicalAfter(minutesOf(thruTime), a);
  if (b == null) return 0;
  let total = 0;
  for (const [x, y] of c.segments || []) total += overlap(a, b, x, y);
  return total;
}

function buildLeavePreview() {
  const start = document.getElementById('leaveStart').value;
  const end = document.getElementById('leaveEnd').value;
  const daily = Number(document.getElementById('leaveDailyHours').value || 0);
  const markOff = document.getElementById('markOffUnavailable').checked;

  if (!start || !end || start > end) {
    showToast('Choose a valid start and end date.', 'bad');
    return false;
  }
  if (dateDiff(end, start) > 120) {
    showToast('Limit one leave request to 121 days.', 'bad');
    return false;
  }

  const from = pairValue('leaveFromClock', 'leaveFromUsps');
  const thru = pairValue('leaveThruClock', 'leaveThruUsps');
  const timed = Boolean(from || thru);
  if (from === null || thru === null || (timed && (!from || !thru))) {
    showToast('Complete both From and Thru times, or clear both.', 'bad');
    return false;
  }
  if (timed && start !== end) {
    showToast('Timed partial-day intervals apply to a single calendar date.', 'warn');
    return false;
  }

  const lunchMode = document.getElementById('leaveLunchMode')?.value || 'auto';
  const lunchMinOverride = document.getElementById('leaveLunchMinutes')?.value;
  const manualRaw = document.getElementById('leaveManualHours')?.value;
  const hasManual = manualRaw != null && String(manualRaw).trim() !== '' && isFinite(Number(manualRaw));

  const timedCalc = timed
    ? calcTimedLeaveHours(start, from, thru, { mode: lunchMode, lunchMinutesOverride: lunchMinOverride, manualHours: manualRaw })
    : null;
  if (timed && (!timedCalc || !isFinite(timedCalc.finalHours) || timedCalc.finalHours <= 0)) {
    showToast('Net partial leave hours must be greater than 0.', 'bad');
    return false;
  }

  let rows = '';
  const chargeNow = document.getElementById('leaveCharge')?.value || 'annual';
  const isHolExchangeReq = chargeNow === 'holiday';
  const isHolLeaveReq = chargeNow === 'holiday-leave';
  for (let d = parseDate(start); d <= parseDate(end); d = addDays(d, 1)) {
    const date = isoDate(d);
    const scheduled = scheduledHoursForDate(date);
    const schedInfo = effectiveScheduleForDate(date);
    const hCtx = holidayContextForDate(date);
    const allowOnHoliday = Boolean(hCtx?.isActive) && (isHolExchangeReq || isHolLeaveReq);
    const day = state.days[date];
    const worked = day ? calcDay(day).worked : null;
    const remaining = worked == null ? Math.min(daily, scheduled || 8) : Math.max(0, scheduled - worked / 60);
    const off = scheduled <= 0 && !allowOnHoliday;
    let baseHours;
    if (timed) {
      baseHours = timedCalc.finalHours;
    } else if (off) {
      baseHours = 0;
    } else if (hasManual) {
      baseHours = Math.max(0, Number(manualRaw));
    } else if (isHolExchangeReq) {
      // Code 28 Holiday-AL Exchange applies on a worked holiday (up to 8.00h), so do not subtract worked hours
      baseHours = Math.min(daily > 0 ? daily : 8, 8);
    } else if (isHolLeaveReq) {
      baseHours = daily > 0 ? daily : (scheduled || 8);
    } else {
      baseHours = remaining;
    }
    const overlapMin = (timed && !isHolExchangeReq) ? leaveWorkOverlapMinutes(date, from, thru) : 0;
    const lunchTag = off
      ? ''
      : timed
        ? (timedCalc.deductedLunchMinutes > 0 ? ` · −${Math.round(timedCalc.deductedLunchMinutes)}m lunch` : ' · 0m lunch deducted')
        : ` · ${Number(schedInfo.lunchMinutes || 0)}m lunch excluded`;
    const statusPillHtml = off
      ? '<span class="status-pill status-off">Nonscheduled (0 h)</span>'
      : isHolExchangeReq
        ? `<span class="status-pill status-work">Holiday AL Exchange (Code 28)${hCtx?.isActive ? ` · ${escHtml(hCtx.holiday.name)}` : ''}</span>`
        : `<span class="status-pill status-work">Scheduled ${(scheduled || 8).toFixed(2)}h${escHtml(lunchTag)}</span>`;

    rows += `
      <tr data-date="${date}" data-off="${off ? '1' : '0'}" data-from="${timed ? escHtml(from) : ''}" data-thru="${timed ? escHtml(thru) : ''}">
        <td class="tabular">${date}<br><span class="smalltext muted">${d.toLocaleDateString(undefined, { weekday: 'long' })}</span></td>
        <td>
          ${statusPillHtml}
          ${timed ? `<div class="smalltext tabular" style="margin-top:4px">${formatClockShort(from)} – ${formatClockShort(thru)} (${formatUspsFromClock(from)}–${formatUspsFromClock(thru)})</div>` : ''}
          ${overlapMin > 0.5 ? `<div class="smalltext" style="color:var(--warn-text);margin-top:3px">Review: ${Math.round(overlapMin)}m overlaps work punches</div>` : ''}
        </td>
        <td>
          <input class="leave-row-hours" type="number" min="0" max="24" step="0.01" value="${baseHours.toFixed(2)}" ${off ? 'disabled' : ''} style="max-width:110px" title="Editable — override hours for this date if needed" />
        </td>
        <td><input class="leave-row-unavailable" type="checkbox" ${off && markOff ? 'checked' : ''} style="width:18px;height:18px" /></td>
      </tr>
    `;
  }

  document.getElementById('leavePreview').innerHTML = `
    <div class="table-frame">
      <table>
        <tr><th>Date</th><th>Schedule, Interval &amp; Lunch</th><th>Leave hours (editable)</th><th>Unavailable</th></tr>
        ${rows}
      </table>
    </div>
    <div class="footer-note">You can manually adjust any scheduled day's leave hours directly in the table before saving. Nonscheduled days remain 0 hours.</div>
  `;
  leavePreviewBuilt = true;
  return true;
}

function prospectiveLeaveWarning(newRecords) {
  const last = newRecords.reduce((m, l) => (l.date > m ? l.date : m), todayIso());
  const summary = computeLeaveSummary(last);
  const newAl = newRecords.filter(l => leaveCharge(l) === 'annual').reduce((s, l) => s + Number(l.hours || 0), 0);
  const newSl = newRecords.filter(l => leaveCharge(l) === 'sick').reduce((s, l) => s + Number(l.hours || 0), 0);
  const newWwl = newRecords.filter(l => leaveCharge(l) === 'wounded-warrior').reduce((s, l) => s + Number(l.hours || 0), 0);
  const alAfter = summary.alAvailable - newAl;
  const slAfter = summary.slBalance - newSl;
  const wwlAfter = summary.wwlEnabled ? (summary.wwlAvailable - newWwl) : 0;
  return {
    alAfter,
    slAfter,
    wwlAfter,
    negative: (newAl > 0 && alAfter < 0) || (newSl > 0 && slAfter < 0) || (summary.wwlEnabled && newWwl > 0 && wwlAfter < 0)
  };
}

let editingLeaveId = null;
let editingCaseId = null;
let editingHolidayId = null;

function resetLeaveEditMode() {
  editingLeaveId = null;
  const btn = document.getElementById('addLeave');
  if (btn) btn.textContent = 'Save leave request';
  document.getElementById('cancelEditLeave')?.classList.add('hidden');
}

function resetCaseEditMode() {
  editingCaseId = null;
  const btn = document.getElementById('addCase');
  if (btn) btn.textContent = 'Save FMLA case';
  document.getElementById('cancelEditCase')?.classList.add('hidden');
}

function resetHolidayEditMode() {
  editingHolidayId = null;
  const btn = document.getElementById('addHoliday');
  if (btn) btn.textContent = 'Save holiday record';
  document.getElementById('cancelEditHoliday')?.classList.add('hidden');
}

function loadLeaveForEdit(id) {
  const rec = state.leaves.find(x => x.id === id);
  if (!rec) return;
  editingLeaveId = rec.id;
  switchLeaveTab('request');
  document.getElementById('leaveStart').value = rec.date;
  document.getElementById('leaveEnd').value = rec.date;
  document.getElementById('leaveCharge').value = leaveCharge(rec);
  document.getElementById('leaveReason').value = rec.reason || 'other';
  document.getElementById('leaveProtection').value = leaveProtection(rec);
  syncLeaveCaseVisibility();
  const caseSel = document.getElementById('leaveCase');
  if (caseSel) caseSel.value = rec.caseId || '';
  document.getElementById('leaveCode').value = rec.code || '';
  document.getElementById('leaveNote').value = rec.note || '';
  const markOff = document.getElementById('markOffUnavailable');
  if (markOff) markOff.checked = Boolean(rec.unavailable);

  if (rec.fromTime && rec.thruTime) {
    setLeaveDurationMode('partial');
    const fMin = clockToMinute(rec.fromTime);
    const tMin = clockToMinute(rec.thruTime);
    document.getElementById('leaveFromClock').value = fMin != null ? formatClock(fMin) : rec.fromTime;
    document.getElementById('leaveFromUsps').value = fMin != null ? minuteToUsps(fMin) : '';
    document.getElementById('leaveThruClock').value = tMin != null ? formatClock(tMin) : rec.thruTime;
    document.getElementById('leaveThruUsps').value = tMin != null ? minuteToUsps(tMin) : '';
    document.getElementById('leaveManualHours').value = rec.hours != null ? Number(rec.hours).toFixed(2) : '';
    updatePartialStatus();
  } else {
    setLeaveDurationMode('full');
    const dailyEl = document.getElementById('leaveDailyHours');
    if (dailyEl) dailyEl.value = rec.hours != null ? Number(rec.hours) : 8;
  }

  buildLeavePreview();
  const btn = document.getElementById('addLeave');
  if (btn) btn.textContent = 'Update leave entry';
  document.getElementById('cancelEditLeave')?.classList.remove('hidden');
  document.getElementById('leaveStart')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  showToast(`Editing leave entry for ${rec.date}.`, 'info');
}

function loadCaseForEdit(id) {
  const c = state.fmlaCases.find(x => x.id === id);
  if (!c) return;
  editingCaseId = c.id;
  switchLeaveTab('fmla');
  document.getElementById('caseName').value = c.name || '';
  document.getElementById('caseType').value = c.type || 'own';
  document.getElementById('caseExpiry').value = c.expiry || '';
  document.getElementById('caseReminder').value = Number(c.reminder || 30);
  document.getElementById('caseReference').value = c.reference || '';
  document.getElementById('caseDetails').value = c.details || '';
  const btn = document.getElementById('addCase');
  if (btn) btn.textContent = 'Update FMLA case';
  document.getElementById('cancelEditCase')?.classList.remove('hidden');
  document.getElementById('caseName')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  showToast(`Editing FMLA case "${c.name}".`, 'info');
}

function loadHolidayForEdit(id) {
  const h = state.holidays.find(x => x.id === id);
  if (!h) return;
  editingHolidayId = h.id;
  switchLeaveTab('holidays');
  document.getElementById('holidayActual').value = h.actual || '';
  document.getElementById('holidayObserved').value = h.observed || '';
  document.getElementById('holidayName').value = h.name || '';
  document.getElementById('holidayWorked').value = h.worked ? 'yes' : 'no';
  document.getElementById('holidayExchange').value = h.exchange ? 'yes' : 'no';
  document.getElementById('holidayCredit').value = h.credit != null ? Number(h.credit) : 8;
  document.getElementById('holidayPaidOffHours').value = h.holidayLeaveHours != null ? Number(h.holidayLeaveHours) : '';
  document.getElementById('holidayCode').value = h.code || '28';
  document.getElementById('holidayAssignmentStatus').value = h.assignmentStatus || 'not-reviewed';
  document.getElementById('holidayVolunteeredAt').value = h.volunteeredAt || '';
  document.getElementById('holidaySchedulePostedAt').value = h.schedulePostedAt || '';
  document.getElementById('holidayNotifiedAt').value = h.notifiedAt || '';
  document.getElementById('holidayAssignmentNotes').value = h.assignmentNotes || '';
  if (h.assignmentNotes || (h.assignmentStatus && h.assignmentStatus !== 'not-reviewed') || h.volunteeredAt || h.schedulePostedAt || h.notifiedAt) {
    const det = document.getElementById('holidayAssignmentStatus')?.closest('details');
    if (det) det.open = true;
  }
  const btn = document.getElementById('addHoliday');
  if (btn) btn.textContent = 'Update holiday record';
  document.getElementById('cancelEditHoliday')?.classList.remove('hidden');
  document.getElementById('holidayName')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  showToast(`Editing holiday "${h.name}".`, 'info');
}

function saveLeaveRequest() {
  if (!leavePreviewBuilt || !document.querySelector('#leavePreview tr[data-date]')) {
    if (!buildLeavePreview()) return;
  }
  const protection = document.getElementById('leaveProtection').value;
  const caseId = document.getElementById('leaveCase').value;
  if (String(protection).startsWith('fmla') && !caseId) {
    showToast('Select a linked FMLA case for an FMLA leave request.', 'warn');
    return;
  }
  const reason = document.getElementById('leaveReason').value;
  const charge = document.getElementById('leaveCharge').value;
  const code = document.getElementById('leaveCode').value.trim();
  const note = document.getElementById('leaveNote').value.trim();
  const existingEdit = editingLeaveId ? state.leaves.find(x => x.id === editingLeaveId) : null;
  const groupId = existingEdit?.groupId || uid();
  const records = [];

  for (const tr of document.querySelectorAll('#leavePreview tr[data-date]')) {
    const hours = Number(tr.querySelector('.leave-row-hours').value || 0);
    const unavailable = tr.querySelector('.leave-row-unavailable').checked;
    const date = tr.dataset.date;
    const off = tr.dataset.off === '1';
    const fromTime = tr.dataset.from || '';
    const thruTime = tr.dataset.thru || '';
    if (off && hours > 0) {
      showToast(`${date} is nonscheduled — leave hours cannot be charged.`, 'bad');
      return;
    }
    if (hours > 0 || unavailable) {
      records.push({
        id: existingEdit && records.length === 0 ? existingEdit.id : uid(),
        groupId, date, hours, unavailable,
        reason, charge, hoursCharge: charge, protection, caseId, code, note,
        fromTime, thruTime, intervalVersion: fromTime && thruTime ? 1 : 0,
        createdAt: existingEdit?.createdAt || new Date().toISOString()
      });
    }
  }

  if (!records.length) {
    showToast('No leave hours or unavailable dates to save.', 'warn');
    return;
  }

  // Temporarily exclude the entry being edited when checking prospective negative balance
  const prevLeaves = state.leaves;
  if (existingEdit) state.leaves = state.leaves.filter(x => x.id !== existingEdit.id);
  const warn = prospectiveLeaveWarning(records);
  state.leaves = prevLeaves;

  const wwlWarnPart = state.settings?.leavePolicy?.wwlEnabled ? `, WWL: ${warn.wwlAfter.toFixed(2)}` : '';
  if (warn.negative && !confirm(`This request projects a negative leave balance (AL: ${warn.alAfter.toFixed(2)}, SL: ${warn.slAfter.toFixed(2)}${wwlWarnPart}). Save anyway?`)) {
    return;
  }

  if (existingEdit) {
    const idx = state.leaves.findIndex(x => x.id === existingEdit.id);
    if (idx >= 0) state.leaves.splice(idx, 1, ...records);
    else state.leaves.push(...records);
  } else {
    state.leaves.push(...records);
  }
  if (charge === 'holiday') {
    for (const r of records) {
      if (Number(r.hours || 0) > 0) {
        upsertHolidayRecordForDate(r.date, {
          worked: true,
          exchange: true,
          credit: Number(r.hours),
          code: state.settings?.holidayPolicy?.defaultExchangeCode || '28'
        });
      }
    }
  }
  const wasEditing = Boolean(existingEdit);
  resetLeaveEditMode();
  document.getElementById('leaveNote').value = '';
  setLeaveDurationMode('full');
  const lunchEl = document.getElementById('leaveLunchMinutes');
  if (lunchEl) delete lunchEl.dataset.userEdited;
  syncLeaveLunchBaselineForDate(document.getElementById('leaveStart')?.value || activeDate());
  leavePreviewBuilt = false;
  updatePartialStatus();
  syncOfficialLeaveCode(true);
  queueSave();
  renderLeave();
  renderCalendar();
  renderToday();
  showToast(wasEditing ? 'Leave entry updated.' : 'Leave request saved — PS Form 3971 ready on the right/below.', 'good');
}

/* PS Form 3971 Grouping & Pure-JS Preview/Export */
function groupRecords(leave) {
  return state.leaves
    .filter(x => (leave.groupId && x.groupId === leave.groupId) || (!leave.groupId && x.id === leave.id))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function uniqueLeaveGroups() {
  const seen = new Set(), out = [];
  const sorted = [...state.leaves]
    .filter(x => Number(x.hours || 0) > 0)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  for (const l of sorted) {
    const key = l.groupId || l.id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, first: l, records: groupRecords(l) });
  }
  return out;
}

function requestNumberFor(group) {
  const firstDate = group.records[0]?.date || group.first.date;
  const sameDateGroups = uniqueLeaveGroups()
    .filter(g => (g.records[0]?.date || g.first.date) === firstDate)
    .sort((a, b) => String(a.first.createdAt).localeCompare(String(b.first.createdAt)));
  return Math.max(1, sameDateGroups.findIndex(g => g.key === group.key) + 1);
}

function fileToken(value) {
  const s = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 _-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
  return s || 'Unknown';
}

function leaveTypeToken(l) {
  const map = {
    annual: 'Annual', sick: 'Sick', lwop: 'LWOP',
    'lwop-sick': 'LWOP-Sick', 'lwop-maternity': 'LWOP-Maternity',
    'lwop-personal': 'LWOP-Personal', 'lwop-proffered': 'LWOP-Proffered',
    'union-lwop': 'Union-LWOP', 'iod-owcp': 'LWOP-OWCP',
    'wounded-warrior': 'Wounded-Warrior', military: 'Military', 'military-lwop': 'Military-LWOP',
    holiday: 'Holiday-AL-Exch', 'holiday-leave': 'Holiday-Leave-58', cop: 'COP', 'court-duty': 'Court-Duty',
    'blood-donor': 'Blood-Donor', 'act-of-nature': 'Act-of-Nature',
    'hq-admin': 'HQ-Admin', voting: 'Voting-Leave', donated: 'Donated-Leave',
    relocation: 'Relocation', 'civil-defense': 'Civil-Defense', 'civil-disorder': 'Civil-Disorder',
    awol: 'AWOL', admin: 'Other-Paid', other: 'Other', none: 'No-Leave'
  };
  let token = map[leaveCharge(l)] || fileToken(leaveCharge(l));
  if (String(leaveProtection(l) || '').startsWith('fmla')) token += '-FMLA';
  return token;
}

function filenameForGroup(group) {
  const p = state.settings.profile || {};
  const first = fileToken(p.firstName);
  const last = fileToken(p.lastName);
  const ein = String(p.ein || '').replace(/\D/g, '') || 'NoEIN';
  const date = group.records[0]?.date || group.first.date;
  const type = leaveTypeToken(group.first);
  const n = String(requestNumberFor(group)).padStart(2, '0');
  return `PS3971_${first}_${last}_${ein}_${date}_${type}_${n}.pdf`;
}

function usDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${m}/${d}/${y}`;
}

function inferLate3971(group, day) {
  const first = group.records[0];
  if (!first.fromTime || !first.thruTime || !day?.beginTour || !day?.schedStart) return false;
  const ss = minutesOf(day.schedStart), bt = minutesOf(day.beginTour);
  const lf = minutesOf(first.fromTime), lt = minutesOf(first.thruTime);
  if ([ss, bt, lf, lt].some(v => v == null)) return false;
  const btA = canonicalAfter(bt, ss), lfA = canonicalNear(lf, ss), ltA = canonicalAfter(lt, lfA);
  return btA > ss + 0.5 && Math.abs(lfA - ss) <= 2 && Math.abs(ltA - btA) <= 2;
}

function render3971Panel() {
  const target = document.getElementById('ps3971Records');
  if (!target) return;
  const groups = uniqueLeaveGroups().slice(0, 12);
  if (!groups.length) {
    target.innerHTML = '<div class="smalltext muted">Save a leave request above to generate its filled PS Form 3971 PDF.</div>';
    return;
  }
  target.innerHTML = groups.map(g => {
    const a = g.records[0], z = g.records[g.records.length - 1];
    const hours = g.records.reduce((s, l) => s + Number(l.hours || 0), 0);
    const range = a.date === z.date ? a.date : `${a.date} to ${z.date}`;
    const timed = a.fromTime && z.thruTime ? ` · ${formatClockShort(a.fromTime)}–${formatClockShort(z.thruTime)}` : '';
    return `
      <div class="ps3971-record">
        <div class="ps3971-record-head">
          <div>
            <div class="ps3971-record-title">${escHtml(leaveTypeToken(a))}</div>
            <div class="smalltext muted tabular">${range}${timed} · ${hours.toFixed(2)} h</div>
          </div>
          <button class="btn small" type="button" data-generate-3971="${escHtml(g.key)}">Preview &amp; Export 3971 PDF</button>
        </div>
      </div>
    `;
  }).join('');
}

function recalc3971RevisedTotal() {
  const b = uspsToClock(document.getElementById('p3971RevBegin')?.value) || parseClockText(document.getElementById('p3971RevBegin')?.value);
  const e = uspsToClock(document.getElementById('p3971RevEnd')?.value) || parseClockText(document.getElementById('p3971RevEnd')?.value);
  const ol = uspsToClock(document.getElementById('p3971RevLunchOut')?.value) || parseClockText(document.getElementById('p3971RevLunchOut')?.value);
  const il = uspsToClock(document.getElementById('p3971RevLunchIn')?.value) || parseClockText(document.getElementById('p3971RevLunchIn')?.value);
  const totalEl = document.getElementById('p3971RevTotal');
  if (!totalEl || !b || !e) return;
  const bMin = minutesOf(b);
  const eMin = canonicalAfter(minutesOf(e), bMin);
  let lunchMin = 0;
  if (ol && il) {
    const olMin = canonicalAfter(minutesOf(ol), bMin);
    const ilMin = canonicalAfter(minutesOf(il), olMin);
    if (ilMin >= olMin && ilMin <= eMin) lunchMin = ilMin - olMin;
  }
  const netHours = Math.max(0, (eMin - bMin - lunchMin) / 60);
  totalEl.value = netHours.toFixed(2);
}

function selected3971Payload() {
  const group = uniqueLeaveGroups().find(g => g.key === active3971GroupId);
  if (!group) return null;
  const first = group.records[0];
  const pp = payPeriodFor(first.date);
  const includeWork = document.getElementById('p3971IncludeWork').checked;
  const mask = document.getElementById('p3971MaskEin').checked;
  const rawEin = document.getElementById('p3971Ein').value.trim();
  const charge = document.getElementById('p3971ChargeSelect').value;
  const reason = document.getElementById('p3971ReasonSelect').value;
  const protection = document.getElementById('p3971ProtectionSelect').value;

  return {
    fileName: filenameForGroup(group),
    employeeName: document.getElementById('p3971EmployeeName').value.trim(),
    employeeId: mask ? maskEin(rawEin) : rawEin,
    dateSubmitted: usDate(document.getElementById('p3971Submitted').value),
    hoursRequested: Number(document.getElementById('p3971Hours').value || 0).toFixed(2),
    payPeriod: pad(pp.pp),
    payYear: String(pp.year),
    installation: document.getElementById('p3971Installation').value.trim(),
    nonScheduledDay: document.getElementById('p3971NsDay').value.trim(),
    payLocation: document.getElementById('p3971PayLocation').value.trim(),
    daCode: document.getElementById('p3971DaCode').value.trim(),
    fromDate: document.getElementById('p3971FromDate').value.trim(),
    fromHour: document.getElementById('p3971FromHour').value.trim(),
    thruDate: document.getElementById('p3971ThruDate').value.trim(),
    thruHour: document.getElementById('p3971ThruHour').value.trim(),
    timeOfRequest: document.getElementById('p3971TimeOfRequest').value.trim(),
    scheduledReportingTime: document.getElementById('p3971Scheduled').value.trim(),
    contact: document.getElementById('p3971Contact').value.trim(),
    doNotCall: document.getElementById('p3971DoNotCallPreview').checked,
    charge,
    protection,
    reason,
    otherType: charge === 'other' ? (reasonLabels[reason] || reason || 'Other') : '',
    remarks: document.getElementById('p3971Remarks').value.trim(),
    fmlaCaseNumber: document.getElementById('p3971FmlaCase').value.trim(),
    fmlaNewCondition: document.getElementById('p3971FmlaNewCondition').checked,
    late: document.getElementById('p3971Late').checked,
    includeWork,
    revisedScheduleDate: includeWork ? document.getElementById('p3971RevDate').value.trim() : '',
    beginWork: includeWork ? document.getElementById('p3971RevBegin').value.trim() : '',
    lunchOut: includeWork ? document.getElementById('p3971RevLunchOut').value.trim() : '',
    lunchIn: includeWork ? document.getElementById('p3971RevLunchIn').value.trim() : '',
    endWork: includeWork ? document.getElementById('p3971RevEnd').value.trim() : '',
    totalHours: includeWork ? document.getElementById('p3971RevTotal').value.trim() : ''
  };
}

async function refresh3971LiveCanvas() {
  const includeWork = document.getElementById('p3971IncludeWork')?.checked;
  document.getElementById('p3971RevisedFields')?.classList.toggle('hidden', !includeWork);
  const payload = selected3971Payload();
  const canvas = document.getElementById('ps3971PreviewCanvas');
  if (!payload || !canvas) return;
  try {
    await renderPs3971PreviewCanvas(canvas, payload);
  } catch (err) {
    console.error('3971 preview error:', err);
  }
}

async function open3971Preview(key) {
  const group = uniqueLeaveGroups().find(g => g.key === key);
  if (!group) return;
  active3971GroupId = key;
  const p = state.settings.profile || {};
  const s = state.settings.ps3971 || {};
  const first = group.records[0], last = group.records[group.records.length - 1];
  const firstSched = effectiveScheduleForDate(first.date);
  const lastSched = effectiveScheduleForDate(last.date);
  const day = state.days[first.date] || getDay(first.date);
  const caseRec = state.fmlaCases.find(c => c.id === first.caseId);
  const hours = group.records.reduce((sum, l) => sum + Number(l.hours || 0), 0);
  const single = first.date === last.date;
  const mi = p.middleInitial ? ` ${p.middleInitial}.` : '';
  const empName = `${p.lastName || ''}, ${p.firstName || ''}${mi}`.trim().replace(/^,\s*/, '');

  const defaultFromHour = first.fromTime
    ? formatUspsFromClock(first.fromTime)
    : (!firstSched.isNonScheduled && firstSched.start ? formatUspsFromClock(firstSched.start) : '');
  const defaultThruHour = last.thruTime
    ? formatUspsFromClock(last.thruTime)
    : (!lastSched.isNonScheduled && lastSched.end ? formatUspsFromClock(lastSched.end) : '');

  document.getElementById('p3971EmployeeName').value = empName;
  document.getElementById('p3971Ein').value = p.ein || '';
  document.getElementById('p3971MaskEin').checked = false;
  document.getElementById('p3971Installation').value = p.installation || '';
  document.getElementById('p3971NsDay').value = regularNsDaysLabel();
  document.getElementById('p3971Submitted').value = todayIso();
  document.getElementById('p3971Hours').value = hours.toFixed(2);
  document.getElementById('p3971FromDate').value = usDate(first.date);
  document.getElementById('p3971FromHour').value = defaultFromHour;
  document.getElementById('p3971ThruDate').value = usDate(last.date);
  document.getElementById('p3971ThruHour').value = defaultThruHour;
  document.getElementById('p3971TimeOfRequest').value = '';
  document.getElementById('p3971Scheduled').value = (!firstSched.isNonScheduled && firstSched.start) ? formatUspsFromClock(firstSched.start) : '';
  document.getElementById('p3971PayLocation').value = s.payLocation || '';
  // Never use first.code (055/056 leave code) as D/A Code — D/A Code is employee designation (e.g. 11-0)
  document.getElementById('p3971DaCode').value = s.daCode || '';
  document.getElementById('p3971Contact').value = s.contact || '';
  document.getElementById('p3971ChargeSelect').value = leaveCharge(first) || 'annual';
  document.getElementById('p3971ReasonSelect').value = first.reason || 'vacation';
  const prot = leaveProtection(first);
  document.getElementById('p3971ProtectionSelect').value = String(prot || '').startsWith('fmla') ? prot : 'none';
  document.getElementById('p3971FmlaCase').value = caseRec?.reference || '';
  document.getElementById('p3971FmlaNewCondition').checked = String(prot || '').startsWith('fmla') && !caseRec?.reference;
  document.getElementById('p3971Remarks').value = first.note || '';
  document.getElementById('p3971Late').checked = inferLate3971(group, day);
  document.getElementById('p3971DoNotCallPreview').checked = Boolean(s.doNotCall);

  // Leave Revised Schedule BLANK by default on standard leave requests!
  document.getElementById('p3971IncludeWork').checked = false;
  document.getElementById('p3971RevisedFields').classList.add('hidden');

  // Pre-stage clean scheduled defaults in Revised Schedule fields (never accidental identical 17.14 stamps)
  const dayCalc = calcDay(day);
  const hasRealWorkSpan = single && dayCalc.worked != null && dayCalc.worked >= 5;
  const lunchWin = expectedLunchWindowForDate(first.date);
  const revBegin = hasRealWorkSpan ? formatUspsFromClock(day.beginTour) : (firstSched.start ? formatUspsFromClock(firstSched.start) : '');
  const revEnd = hasRealWorkSpan ? formatUspsFromClock(day.endTour) : (firstSched.end ? formatUspsFromClock(firstSched.end) : '');
  const revOl = hasRealWorkSpan && day.outLunch
    ? formatUspsFromClock(day.outLunch)
    : (lunchWin.windowStart != null ? formatUspsFromClock(clockFromMinute(lunchWin.windowStart)) : '');
  const revIl = hasRealWorkSpan && day.inLunch
    ? formatUspsFromClock(day.inLunch)
    : (lunchWin.windowEnd != null ? formatUspsFromClock(clockFromMinute(lunchWin.windowEnd)) : '');

  document.getElementById('p3971RevDate').value = usDate(first.date);
  document.getElementById('p3971RevBegin').value = revBegin;
  document.getElementById('p3971RevLunchOut').value = revOl;
  document.getElementById('p3971RevLunchIn').value = revIl;
  document.getElementById('p3971RevEnd').value = revEnd;
  recalc3971RevisedTotal();

  document.getElementById('p3971Filename').textContent = filenameForGroup(group);

  document.getElementById('ps3971Dialog').showModal();
  await refresh3971LiveCanvas();
}

/* ==================== FILLABLE OFFICIAL PS FORM 1260 CONTROLLER ==================== */
let active1260Date = '';
let ps1260RowsState = [];

function mmddFromIso(iso) {
  if (!iso) return '';
  const parts = String(iso).split('-');
  return parts.length === 3 ? `${parts[1]}/${parts[2]}` : String(iso);
}

function shortUsDate(iso) {
  if (!iso) return '';
  const parts = String(iso).split('-');
  return parts.length === 3 ? `${parts[1]}/${parts[2]}/${parts[0].slice(-2)}` : String(iso);
}

function employeeInitials(p = {}) {
  return [p.firstName?.[0], p.middleInitial?.[0], p.lastName?.[0]]
    .filter(Boolean)
    .join('')
    .toUpperCase();
}

function buildDefault1260Rows(date) {
  const day = state.days[date] || getDay(date);
  const p = state.settings.profile || {};
  const s1260 = state.settings.ps1260 || {};
  const opn = s1260.operationNo || p.financeNumber || '';
  const carrierRoute = isCarrierRole() ? resolveAssignedRouteForDate(date).routeId : '';
  const route = String(carrierRoute || s1260.route || '').slice(0, 5);
  const btCalDate = btCalendarDateForCard(date, day);
  let prevCanonical = minutesOf(day.beginTour) ?? minutesOf(day.schedStart) ?? 0;

  const mk = (ringType, clockVal) => {
    let rowDateIso = btCalDate;
    if (clockVal) {
      const m = minutesOf(clockVal);
      if (m != null) {
        const cMin = canonicalAfter(m, prevCanonical);
        prevCanonical = cMin;
        rowDateIso = addDaysIso(btCalDate, Math.floor(cMin / 1440));
      }
    } else if (btCalDate !== date && ringType !== 'BT') {
      rowDateIso = date;
    }
    return {
      dayIndicator: '',
      mmdd: mmddFromIso(rowDateIso),
      ringType,
      opnLu: opn,
      routeNo: route,
      clockTime: clockVal ? formatClockShort(clockVal) : '',
      uspsTime: clockVal ? formatUspsFromClock(clockVal) : ''
    };
  };
  return [
    mk('BT', day.beginTour),
    mk('OL', day.outLunch),
    mk('IL', day.inLunch),
    mk('ET', day.endTour)
  ];
}

function recalc1260TotalsFromRows() {
  const noteEl = document.getElementById('p1260TotalsNote');
  if (!noteEl) return;
  const findClock = code => {
    const row = ps1260RowsState.find(r => String(r.ringType || '').toUpperCase() === code && (r.clockTime || r.uspsTime));
    if (!row) return null;
    return parseClockText(row.clockTime) || uspsToClock(row.uspsTime);
  };
  const bt = findClock('BT'), ol = findClock('OL'), il = findClock('IL'), et = findClock('ET');
  let workedMin = null, lunchMin = null;
  if (bt && et) {
    const bM = minutesOf(bt);
    if (ol && il) {
      const oM = canonicalAfter(minutesOf(ol), bM);
      const iM = canonicalAfter(minutesOf(il), oM);
      const eM = canonicalAfter(minutesOf(et), iM);
      lunchMin = Math.max(0, iM - oM);
      workedMin = Math.max(0, (oM - bM) + (eM - iM));
    } else {
      const eM = canonicalAfter(minutesOf(et), bM);
      workedMin = Math.max(0, eM - bM);
    }
  }
  if (workedMin == null) {
    noteEl.textContent = 'Card check: Enter BT & ET rows to verify net worked & lunch duration.';
    return;
  }
  const wp = formatDurationParts(workedMin);
  const lp = formatDurationParts(lunchMin ?? 0);
  noteEl.textContent = `Card check: Worked ${wp.hrMin} (${wp.usps}) · Lunch ${lp.hrMin} (${lp.usps})`;
}

function render1260RowsTable() {
  const tbody = document.getElementById('p1260RowsBody');
  if (!tbody) return;
  tbody.innerHTML = ps1260RowsState.map((row, idx) => `
    <tr data-1260-idx="${idx}">
      <td><input data-1260-field="dayIndicator" value="${escHtml(row.dayIndicator || '')}" maxlength="2" placeholder="--" style="max-width:44px;text-align:center" /></td>
      <td><input data-1260-field="mmdd" value="${escHtml(row.mmdd || '')}" maxlength="10" placeholder="12/18" /></td>
      <td>
        <select data-1260-field="ringType">
          ${['BT', 'OL', 'IL', 'ET', 'MV', ''].map(code => `<option value="${code}" ${row.ringType === code ? 'selected' : ''}>${code || '--'}</option>`).join('')}
        </select>
      </td>
      <td><input data-1260-field="opnLu" value="${escHtml(row.opnLu || '')}" maxlength="10" placeholder="FON-LU" /></td>
      <td><input data-1260-field="routeNo" value="${escHtml(row.routeNo || '')}" maxlength="5" placeholder="Route" /></td>
      <td><input data-1260-field="clockTime" value="${escHtml(row.clockTime || '')}" placeholder="5:00 AM" /></td>
      <td><input data-1260-field="uspsTime" value="${escHtml(row.uspsTime || '')}" placeholder="05.00" /></td>
    </tr>
  `).join('');
}

function filenameFor1260(date) {
  const p = state.settings.profile || {};
  const first = fileToken(p.firstName);
  const last = fileToken(p.lastName);
  return `PS1260_${first}_${last}_${date}.pdf`;
}

function selected1260Payload() {
  const date = active1260Date || activeDate();
  const mask = document.getElementById('p1260MaskEin')?.checked;
  const rawEin = document.getElementById('p1260Ein')?.value.trim() || '';
  const submittedIso = document.getElementById('p1260Submitted')?.value || '';

  return {
    fileName: filenameFor1260(date),
    employeeName: document.getElementById('p1260EmployeeName')?.value.trim() || '',
    employeeId: mask ? maskEin(rawEin) : rawEin,
    desAct: document.getElementById('p1260DesAct')?.value.trim() || '',
    payLocation: document.getElementById('p1260PayLoc')?.value.trim() || '',
    route: document.getElementById('p1260Route')?.value.trim().slice(0, 5) || '',
    initials: document.getElementById('p1260Initials')?.value.trim() || '',
    inputDate: document.getElementById('p1260InputDate')?.value.trim() || '',
    dateSubmitted: shortUsDate(submittedIso),
    supervisorName: document.getElementById('p1260Supervisor')?.value.trim() || '',
    rows: ps1260RowsState.slice(0, 6)
  };
}

function refresh1260LiveCanvas() {
  const canvas = document.getElementById('ps1260PreviewCanvas');
  if (!canvas) return;
  renderPs1260PreviewCanvas(canvas, selected1260Payload());
}

function open1260Dialog(date = activeDate()) {
  active1260Date = date;
  const p = state.settings.profile || {};
  const s3971 = state.settings.ps3971 || {};
  const s1260 = state.settings.ps1260 || {};
  const mi = p.middleInitial ? ` ${p.middleInitial}.` : '';
  const empName = `${p.lastName || ''}, ${p.firstName || ''}${mi}`.trim().replace(/^,\s*/, '');
  const today = todayIso();

  document.getElementById('p1260EmployeeName').value = empName;
  document.getElementById('p1260Ein').value = p.ein || '';
  document.getElementById('p1260MaskEin').checked = false;
  document.getElementById('p1260DesAct').value = s3971.daCode || '';
  document.getElementById('p1260PayLoc').value = s1260.payLocation || s3971.payLocation || '';
  const carrierRoute = isCarrierRole() ? resolveAssignedRouteForDate(date).routeId : '';
  document.getElementById('p1260Route').value = String(carrierRoute || s1260.route || '').slice(0, 5);
  document.getElementById('p1260Initials').value = employeeInitials(p);
  document.getElementById('p1260InputDate').value = shortUsDate(today);
  document.getElementById('p1260Submitted').value = today;
  document.getElementById('p1260Supervisor').value = '';
  document.getElementById('p1260Filename').textContent = filenameFor1260(date);

  ps1260RowsState = buildDefault1260Rows(date);
  render1260RowsTable();
  recalc1260TotalsFromRows();

  document.getElementById('ps1260Dialog').showModal();
  refresh1260LiveCanvas();
}

async function export1260Pdf(mode = 'download') {
  const payload = selected1260Payload();
  try {
    const pdfBytes = generatePs1260PdfBytes(payload);
    if (mode === 'share') {
      const res = await shareOrDownloadFile(payload.fileName, pdfBytes, 'application/pdf', 'PS Form 1260');
      if (res.ok) showToast(res.method === 'shared' ? 'PS Form 1260 shared.' : `Downloaded ${payload.fileName}`, 'good');
    } else {
      const ok = await downloadBytes(payload.fileName, pdfBytes, 'application/pdf');
      if (ok) showToast(`Downloaded ${payload.fileName}`, 'good');
    }
  } catch (err) {
    console.error('export1260Pdf failed:', err);
    showToast('Could not generate PS Form 1260 PDF.', 'bad');
  }
}

function setHolidayExchangeForDate(date, electAl, customCredit = null) {
  const hCalc = calcHolidayForDate(date);
  const policy = state.settings?.holidayPolicy || HOLIDAY_POLICY_DEFAULTS;
  const credit = customCredit != null
    ? Math.max(0, Number(customCredit))
    : (hCalc?.alCreditHours > 0 ? hCalc.alCreditHours : (Number(policy.defaultHolidayHours ?? 8) || 8));

  if (electAl) {
    upsertHolidayRecordForDate(date, {
      worked: true,
      exchange: true,
      credit,
      code: hCalc?.exchangeCode || policy.defaultExchangeCode || '28'
    });
  } else {
    upsertHolidayRecordForDate(date, {
      exchange: false
    });
    // Remove any linked Code 28 AL-exchange leave entries on this date so AL balance reflects Holiday Pay (Code 58)
    state.leaves = state.leaves.filter(l => !(l.date === date && leaveCharge(l) === 'holiday'));
  }
  queueSave();
  renderToday();
  renderLeave();
  renderCalendar();
}

function setHolidayOffHoursForDate(date, hoursVal) {
  const parsed = hoursVal === '' || hoursVal == null ? null : Math.max(0, Math.min(24, Number(hoursVal)));
  upsertHolidayRecordForDate(date, { holidayLeaveHours: parsed });
  queueSave();
  renderToday();
  renderLeave();
  renderCalendar();
}

async function openOrCreateHolidayExchange3971(date) {
  const hCalc = calcHolidayForDate(date);
  const h = hCalc?.holiday || holidayForDate(date);
  const credit = (hCalc?.alCreditHours > 0 ? hCalc.alCreditHours : (hCalc?.basePaidHours || 8)) || 8;
  upsertHolidayRecordForDate(date, {
    worked: true,
    exchange: true,
    credit,
    code: hCalc?.exchangeCode || state.settings?.holidayPolicy?.defaultExchangeCode || '28'
  });

  let exchLeave = state.leaves.find(l => l.date === date && leaveCharge(l) === 'holiday' && Number(l.hours || 0) > 0);
  if (!exchLeave) {
    const groupId = uid();
    exchLeave = {
      id: uid(),
      groupId,
      date,
      hours: credit,
      unavailable: false,
      reason: 'other',
      charge: 'holiday',
      hoursCharge: 'holiday',
      protection: 'none',
      caseId: '',
      code: '28 (02800)',
      note: `${h?.name || 'Designated Holiday'} — Holiday Work to Annual Leave Exchange`,
      fromTime: '',
      thruTime: '',
      intervalVersion: 0,
      createdAt: new Date().toISOString()
    };
    state.leaves.push(exchLeave);
  }
  queueSave();
  renderToday();
  renderLeave();
  renderCalendar();
  await open3971Preview(exchLeave.groupId || exchLeave.id);
}

async function export3971Pdf(mode = 'download') {
  const payload = selected3971Payload();
  if (!payload) return;
  try {
    const pdfBytes = await generatePs3971PdfBytes(payload);
    if (mode === 'share') {
      const res = await shareOrDownloadFile(payload.fileName, pdfBytes, 'application/pdf', 'PS Form 3971');
      if (res.ok) showToast(res.method === 'shared' ? 'PS Form 3971 shared.' : `Downloaded ${payload.fileName}`, 'good');
    } else {
      const ok = await downloadBytes(payload.fileName, pdfBytes, 'application/pdf');
      if (ok) showToast(`Downloaded ${payload.fileName}`, 'good');
    }
  } catch (err) {
    console.error('export3971Pdf failed:', err);
    showToast('Could not generate PS Form 3971 PDF.', 'bad');
  }
}

function defaultLastEndedPpFriday() {
  const today = todayIso();
  const pp = payPeriodFor(today);
  return pp.periodEnd <= today ? pp.periodEnd : addDaysIso(pp.periodStart, -1);
}

function openEpayrollSyncDrawer(prefill = null) {
  const drawer = document.getElementById('epayrollSyncDrawer');
  if (!drawer) return;
  drawer.classList.remove('hidden');
  const lp = state.settings?.leavePolicy || LEAVE_POLICY_DEFAULTS;
  const cp = state.settings?.leaveCheckpoint || LEAVE_CHECKPOINT_DEFAULTS;
  document.getElementById('syncEpayrollWwlField')?.classList.toggle('hidden', !lp.wwlEnabled);
  document.getElementById('syncEpayrollSlField')?.classList.toggle('hidden', lp.accrualMode === 'noncareer');

  const dateEl = document.getElementById('syncEpayrollDate');
  if (dateEl) dateEl.value = prefill?.date || (cp.active && cp.asOfDate ? cp.asOfDate : defaultLastEndedPpFriday());
  const expected = computeLeaveSummary(dateEl.value || todayIso());

  const alEl = document.getElementById('syncEpayrollAl');
  const slEl = document.getElementById('syncEpayrollSl');
  const wwlEl = document.getElementById('syncEpayrollWwl');
  const lwopEl = document.getElementById('syncEpayrollLwop');
  if (alEl) alEl.value = prefill?.al != null ? Number(prefill.al).toFixed(2) : expected.alAvailable.toFixed(2);
  if (slEl) slEl.value = prefill?.sl != null ? Number(prefill.sl).toFixed(2) : expected.slBalance.toFixed(2);
  if (wwlEl && lp.wwlEnabled) wwlEl.value = prefill?.wwl != null ? Number(prefill.wwl).toFixed(2) : expected.wwlAvailable.toFixed(2);
  if (lwopEl) lwopEl.value = expected.lwopYtd > 0 ? expected.lwopYtd.toFixed(2) : '';

  renderEpayrollSyncHistory();
  if (prefill) {
    runEpayrollDiscrepancyCheck();
  } else {
    document.getElementById('epayrollSyncResult').innerHTML = '';
  }
  drawer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function renderEpayrollSyncHistory() {
  const wrap = document.getElementById('epayrollSyncHistoryWrap');
  if (!wrap) return;
  const hist = state.leaveSyncHistory || [];
  if (!hist.length) {
    wrap.innerHTML = '';
    return;
  }
  wrap.innerHTML = `
    <details class="collapsible-box">
      <summary>
        <span>Recent ePayroll checkpoints (${hist.length})</span>
        <span class="settings-summary tabular">${escHtml(hist[0].asOfDate)}</span>
      </summary>
      <div class="accordion-body">
        <div style="display:grid;gap:6px">
          ${hist.slice(0, 6).map(item => {
            const dAl = Math.abs(item.alDiff || 0) >= 0.02 ? ` (ΔAL ${item.alDiff > 0 ? '+' : ''}${Number(item.alDiff).toFixed(2)}h)` : '';
            const dSl = Math.abs(item.slDiff || 0) >= 0.02 ? ` (ΔSL ${item.slDiff > 0 ? '+' : ''}${Number(item.slDiff).toFixed(2)}h)` : '';
            return `<div class="smalltext tabular" style="padding:6px 8px;border:1px solid var(--border);border-radius:8px;background:var(--bg-card)">
              <b>${escHtml(item.asOfDate)}</b> (${escHtml(item.ppKey)}) · AL <b>${Number(item.availableAl).toFixed(2)}h</b>${escHtml(dAl)} · SL <b>${Number(item.currentSl).toFixed(2)}h</b>${escHtml(dSl)}
              ${item.note ? `<div class="muted">${escHtml(item.note)}</div>` : ''}
            </div>`;
          }).join('')}
        </div>
      </div>
    </details>
  `;
}

function readEpayrollDrawerValues() {
  const asOfDate = document.getElementById('syncEpayrollDate')?.value || defaultLastEndedPpFriday();
  const alRaw = document.getElementById('syncEpayrollAl')?.value.trim();
  const slRaw = document.getElementById('syncEpayrollSl')?.value.trim();
  const wwlRaw = document.getElementById('syncEpayrollWwl')?.value.trim();
  const lwopRaw = document.getElementById('syncEpayrollLwop')?.value.trim();
  return {
    asOfDate,
    epayrollAl: alRaw === '' ? null : Number(alRaw),
    epayrollSl: slRaw === '' ? null : Number(slRaw),
    epayrollWwl: wwlRaw === '' ? null : Number(wwlRaw),
    lwopYtd: lwopRaw === '' ? null : Number(lwopRaw)
  };
}

function runEpayrollDiscrepancyCheck() {
  const vals = readEpayrollDrawerValues();
  if (vals.epayrollAl == null && vals.epayrollSl == null) {
    showToast('Enter Available AL or Current SL from your ePayroll stub.', 'warn');
    return;
  }
  const res = analyzeEpayrollSync(vals);
  const host = document.getElementById('epayrollSyncResult');
  if (!host) return;

  if (!res.hasMismatch) {
    host.innerHTML = `
      <div class="sync-diff-box match">
        <b>Exact Match ✓ (${escHtml(res.asOfDate)} · PP${pad(res.pp.pp)}-W${res.pp.week})</b>
        <div class="smalltext" style="margin-top:3px">TourClicks matches your ePayroll stub (Available AL <b>${res.stubAl.toFixed(2)}h</b>, Current SL <b>${res.stubSl.toFixed(2)}h</b>${res.expected.wwlEnabled ? `, WWL <b>${res.stubWwl.toFixed(2)}h</b>` : ''}).</div>
        <div class="row" style="margin-top:8px">
          <button type="button" class="btn small" data-sync-confirm-fresh="exact">Save Verified Checkpoint ✓</button>
        </div>
      </div>
    `;
    return;
  }

  const fmtDelta = n => (n > 0 ? `+${n.toFixed(2)}h` : `${n.toFixed(2)}h`);
  const suspectHtml = res.suspectDays.length
    ? `
      <div style="margin-top:8px">
        <b>Unlogged scheduled workdays found (tap to fill missing leave):</b>
        <div class="suspect-days-row">
          ${res.suspectDays.map(sd => `<button type="button" class="preset-chip" data-fill-suspect-date="${escHtml(sd.date)}" data-fill-suspect-hours="${sd.scheduledHours}">${escHtml(sd.weekday)} ${escHtml(sd.date)} (${sd.scheduledHours}h)</button>`).join('')}
        </div>
      </div>
    `
    : '';

  host.innerHTML = `
    <div class="sync-diff-box">
      <b>Discrepancy Flagged vs. TourClicks (${escHtml(res.asOfDate)} · PP${pad(res.pp.pp)}-W${res.pp.week})</b>
      <div class="smalltext tabular" style="margin-top:4px">
        <b>AL:</b> TourClicks ${res.expected.alAvailable.toFixed(2)}h vs. Stub <b>${res.stubAl.toFixed(2)}h</b> (<b>${fmtDelta(res.alDiff)}</b>) &nbsp;·&nbsp;
        <b>SL:</b> TourClicks ${res.expected.slBalance.toFixed(2)}h vs. Stub <b>${res.stubSl.toFixed(2)}h</b> (<b>${fmtDelta(res.slDiff)}</b>)
        ${res.expected.wwlEnabled ? ` &nbsp;·&nbsp; <b>WWL:</b> ${res.expected.wwlAvailable.toFixed(2)}h vs. <b>${res.stubWwl.toFixed(2)}h</b> (<b>${fmtDelta(res.wwlDiff)}</b>)` : ''}
      </div>
      <ul style="margin:6px 0 0 18px;padding:0;font-size:12px">
        ${res.reasons.map(r => `<li>${escHtml(r)}</li>`).join('')}
      </ul>
      ${suspectHtml}
      <div class="row" style="margin-top:10px">
        <button type="button" class="btn small" data-sync-confirm-fresh="resync">I missed logging leave — Sync &amp; Start Fresh (${res.stubAl.toFixed(2)}h AL)</button>
        <button type="button" class="btn small secondary" data-sync-flag-dispute="1">Manager / TACS error — Flag Timeline Dispute</button>
      </div>
    </div>
  `;
}

function commitEpayrollSyncFromDrawer(notePrefix = 'Synced to ePayroll stub') {
  const vals = readEpayrollDrawerValues();
  if (vals.epayrollAl == null && vals.epayrollSl == null) {
    showToast('Enter Available AL or Current SL from your ePayroll stub.', 'warn');
    return;
  }
  const cp = applyEpayrollCheckpoint({
    asOfDate: vals.asOfDate,
    availableAl: vals.epayrollAl,
    currentSl: vals.epayrollSl,
    availableWwl: vals.epayrollWwl,
    lwopYtd: vals.lwopYtd,
    note: notePrefix
  });
  queueSave();
  document.getElementById('epayrollSyncDrawer')?.classList.add('hidden');
  renderLeave();
  renderSettings();
  showToast(`Synced leave balances to ePayroll checkpoint (${cp.asOfDate}).`, 'good');
}

function flagEpayrollDisputeToTimeline() {
  const vals = readEpayrollDrawerValues();
  const res = analyzeEpayrollSync(vals);
  const fmtDelta = n => (n > 0 ? `+${n.toFixed(2)}h` : `${n.toFixed(2)}h`);
  const text = `ePayroll Leave Discrepancy (${res.pp.key}, ending ${res.asOfDate}): ePayroll stub shows Available AL ${res.stubAl.toFixed(2)}h / SL ${res.stubSl.toFixed(2)}h vs. TourClicks expected AL ${res.expected.alAvailable.toFixed(2)}h / SL ${res.expected.slBalance.toFixed(2)}h (Delta: AL ${fmtDelta(res.alDiff)}, SL ${fmtDelta(res.slDiff)}). Verify TACS clock rings, Code 28/58 holiday entries, and PS Form 3971s.`;
  state.entries.push({
    id: uid(),
    date: res.asOfDate,
    time: nowTime(),
    type: 'Leave request',
    text,
    images: [],
    createdAt: new Date().toISOString()
  });
  queueSave();
  renderCalendar();
  renderTimeline(activeDate());
  showToast(`Logged ePayroll discrepancy dispute on Timeline (${res.asOfDate}) — kept your TourClicks balance.`, 'warn', 4500);
}

function syncAccrualSettingsVisibility() {
  const mode = document.getElementById('setAccrualMode')?.value || 'career-ft';
  const isNoncareer = mode === 'noncareer';
  document.getElementById('careerAlCategoryField')?.classList.toggle('hidden', isNoncareer);
  document.getElementById('careerCarryoverCapField')?.classList.toggle('hidden', isNoncareer);
  document.getElementById('careerLcdRow')?.classList.toggle('hidden', isNoncareer);
  document.getElementById('noncareerSettingsFields')?.classList.toggle('hidden', !isNoncareer);
  const wwlChecked = Boolean(document.getElementById('setWwlEnabled')?.checked);
  document.getElementById('wwlSettingsFields')?.classList.toggle('hidden', !wwlChecked);
}

function renderLeave() {
  const fmlaCountEl = document.getElementById('fmlaTabCount');
  if (fmlaCountEl) fmlaCountEl.textContent = String(state.fmlaCases.length);
  syncLeaveCaseVisibility();

  const caseSel = document.getElementById('leaveCase');
  const selected = caseSel.value;
  caseSel.innerHTML = '<option value="">Not linked</option>' + state.fmlaCases.map(c => `<option value="${c.id}">${escHtml(c.name)}</option>`).join('');
  if ([...caseSel.options].some(o => o.value === selected)) caseSel.value = selected;

  document.getElementById('caseList').innerHTML = state.fmlaCases.length ? state.fmlaCases.map(c => {
    const used = state.leaves.filter(l => l.caseId === c.id).reduce((s, l) => s + Number(l.hours || 0), 0);
    const expired = c.expiry && parseDate(c.expiry) < parseDate(todayIso());
    return `
      <div class="alert ${expired ? 'bad' : ''}">
        <div class="row between">
          <b>${escHtml(c.name)}</b>
          <span class="tag fmla">${used.toFixed(2)} h used</span>
        </div>
        <div class="smalltext" style="margin-top:4px">${escHtml(c.type)} · Expires ${escHtml(c.expiry || 'not set')} · Warning ${Number(c.reminder || 30)}d${c.reference ? ` · Case #${escHtml(c.reference)}` : ''}</div>
        ${c.details ? `<div class="smalltext muted" style="margin-top:4px">${escHtml(c.details)}</div>` : ''}
        <div class="row" style="margin-top:8px">
          <button class="btn small secondary" type="button" data-edit-case="${c.id}">Edit</button>
          <button class="btn small danger" type="button" data-del-case="${c.id}">Delete</button>
        </div>
      </div>
    `;
  }).join('') : '<div class="muted smalltext">No FMLA cases saved yet.</div>';

  document.getElementById('holidayList').innerHTML = state.holidays.length
    ? `<div class="leave-entry-list">${[...state.holidays].sort((a, b) => b.actual.localeCompare(a.actual)).map(h => {
        const status = h.assignmentStatus || 'not-reviewed';
        const hCalc = calcHolidayForDate(h.observed);
        const offHoursLabel = h.holidayLeaveHours != null ? `${Number(h.holidayLeaveHours).toFixed(2)} h` : `Auto (${(hCalc?.basePaidHours ?? 8).toFixed(2)} h)`;
        const compBadge = h.exchange
          ? `+${Number(h.credit || 8).toFixed(2)} h to AL`
          : (hCalc?.worked ? `${(hCalc?.totalHolidayLeaveCode58 ?? 8).toFixed(2)} h Hol Pay (58)` : `${(hCalc?.totalHolidayLeaveCode58 ?? 8).toFixed(2)} h Paid Off (58)`);
        return `
          <div class="leave-entry-card">
            <div class="leave-entry-head">
              <div>
                <div class="leave-entry-date">${escHtml(h.name)}</div>
                <div class="smalltext muted tabular">Actual ${h.actual} · Designated ${h.observed}</div>
              </div>
              <div class="leave-entry-hours">${escHtml(compBadge)}</div>
            </div>
            <div style="margin-top:6px"><span class="tag holiday">${escHtml(status.replace(/-/g, ' '))}</span></div>
            <div class="leave-entry-grid">
              <div class="leave-entry-field"><span>Worked</span>${(h.worked || hCalc?.hasWorkedPunches) ? 'Yes (Code 57)' : 'No (Day Off)'}</div>
              <div class="leave-entry-field"><span>AL Exchange</span>${h.exchange ? `Yes · Code ${escHtml(h.code || '28')}` : 'No (Code 58 Pay)'}</div>
              <div class="leave-entry-field"><span>Code 58 Baseline</span>${escHtml(offHoursLabel)}</div>
            </div>
            ${h.assignmentNotes ? `<div class="smalltext muted" style="margin-top:8px">${escHtml(h.assignmentNotes)}</div>` : ''}
            <div class="leave-entry-actions">
              <button class="btn small secondary" type="button" data-edit-holiday="${h.id}">Edit</button>
              <button class="btn small secondary" type="button" data-open-holiday-date="${escHtml(h.observed)}">Open in Today</button>
              <button class="btn small outline" type="button" data-3971-holiday="${escHtml(h.observed)}">PS Form 3971 (Code 28)</button>
              <button class="btn small danger" type="button" data-del-holiday="${h.id}">Delete</button>
            </div>
          </div>
        `;
      }).join('')}</div>`
    : '<div class="muted smalltext">No custom holiday records saved. Built-in USPS holidays &amp; schedule-aware designated holidays apply automatically.</div>';

  const current = computeLeaveSummary();
  const projectionDate = latestProjectionDate();
  const projected = computeLeaveSummary(projectionDate);
  const ly = current.leaveYear;
  const subEl = document.getElementById('leaveCheckpointSubtitle');
  if (subEl) {
    const modeTxt = current.accrualMode === 'noncareer'
      ? 'Noncareer (1h/20h)'
      : current.accrualMode === 'career-pt'
        ? 'Part-Time Career'
        : `Leave Year ${ly.year} (${ly.start} to ${ly.end} · PP ${current.periods}/${ly.totalPeriods})`;
    const cpTxt = current.isCheckpointActive
      ? ` · Synced stub: ${current.checkpointDate}`
      : ' · Tap Sync / Check with ePayroll to anchor from your latest stub';
    subEl.textContent = modeTxt + cpTxt;
  }

  // Render proactive Leave Audit Flags & New-Leave-Year Rollover Banner
  const warnings = auditLeaveWarnings(todayIso());
  const warnHost = document.getElementById('leaveAuditWarnings');
  if (warnHost) {
    warnHost.innerHTML = warnings.map(w => {
      const cls = w.kind === 'bad' ? 'alert bad' : w.kind === 'good' ? 'alert good' : w.kind === 'info' ? 'callout info' : 'alert';
      const actions = w.canConfirmRollover
        ? `<div class="row" style="margin-top:7px">
             <button type="button" class="btn small" data-confirm-ly-rollover="${w.year}">Confirm ${w.year} Rollover ✓</button>
             <button type="button" class="btn small secondary" data-open-epayroll-sync="1">Adjust from ePayroll Stub</button>
           </div>`
        : w.date
          ? `<div style="margin-top:6px"><button type="button" class="btn small secondary" data-open-holiday-date="${escHtml(w.date)}">Inspect ${escHtml(w.date)} in Today</button></div>`
          : '';
      return `<div class="${cls}" style="margin-bottom:8px"><b>${escHtml(w.title)}</b><div class="smalltext" style="margin-top:2px">${escHtml(w.detail)}</div>${actions}</div>`;
    }).join('');
  }

  const pr = (label, value, total = false, negative = false) =>
    `<div class="paystub-row ${total ? 'total' : ''}"><span>${label}</span><b class="${negative ? 'negative' : ''}">${Number(value || 0).toFixed(2)}</b></div>`;

  const wwlTileHtml = current.wwlEnabled
    ? `<div class="metric wwl-metric ${current.wwlAvailable < 0 ? 'negative' : ''}">
         <span>Wounded Warrior (WWL)</span>
         <strong class="${current.wwlAvailable < 0 ? 'negative' : ''}">${current.wwlAvailable.toFixed(2)}</strong>
         <small class="metric-sub mono">of ${current.wwlAllotment.toFixed(0)}h · resets ${addDaysIso(ly.end, 1)}</small>
       </div>`
    : '';

  const slTileHtml = current.accrualMode === 'noncareer'
    ? `<div class="metric"><span>Accrual mode</span><strong>1h / 20h</strong><small class="metric-sub mono">Max 4.00h AL / PP</small></div>`
    : `<div class="metric ${current.slBalance < 0 ? 'negative' : ''}"><span>Current SL now</span><strong class="${current.slBalance < 0 ? 'negative' : ''}">${current.slBalance.toFixed(2)}</strong></div>`;

  const projSlTileHtml = current.accrualMode === 'noncareer'
    ? ''
    : `<div class="metric ${projected.slBalance < 0 ? 'negative' : ''}"><span>Projected SL (${projectionDate})</span><strong class="${projected.slBalance < 0 ? 'negative' : ''}">${projected.slBalance.toFixed(2)}</strong></div>`;

  const wwlPanelHtml = current.wwlEnabled
    ? `<details class="paystub-panel">
         <summary><span>Wounded Warrior Leave (Code 86 · MI EL-510)</span><span>${current.wwlAvailable.toFixed(2)} h</span></summary>
         <div class="paystub-rows">
           ${pr(`${ly.year} Leave Year allotment`, current.wwlAllotment)}
           ${pr('WWL used', current.wwlUsed)}
           ${pr('Available WWL (0h carryover)', current.wwlAvailable, true, current.wwlAvailable < 0)}
         </div>
       </details>`
    : '';

  document.getElementById('leaveSummary').innerHTML = `
    <div class="metric-grid" style="margin-top:0">
      <div class="metric ${current.alAvailable < 0 ? 'negative' : ''}"><span>Available AL now</span><strong class="${current.alAvailable < 0 ? 'negative' : ''}">${current.alAvailable.toFixed(2)}</strong>${current.isCheckpointActive ? `<small class="metric-sub mono">Earned ${current.alEarnedBalance.toFixed(2)}h</small>` : ''}</div>
      ${slTileHtml}
      ${wwlTileHtml}
      <div class="metric ${projected.alAvailable < 0 ? 'negative' : ''}"><span>Projected AL (${projectionDate})</span><strong class="${projected.alAvailable < 0 ? 'negative' : ''}">${projected.alAvailable.toFixed(2)}</strong></div>
      ${projSlTileHtml}
    </div>
    <div class="paystub-panels">
      <details class="paystub-panel">
        <summary><span>Annual Leave Breakdown</span><span>${current.alAvailable.toFixed(2)} h</span></summary>
        <div class="paystub-rows">
          ${pr(current.isCheckpointActive ? `Earned AL base (${current.checkpointDate})` : 'AL carried over', current.openingAlEffective)}
          ${pr(current.isCheckpointActive ? 'AL earned since sync' : 'AL earned YTD', current.alEarned)}
          ${pr('Holiday AL credits (28/106)', current.holidayCredits)}
          ${pr(current.isCheckpointActive ? 'AL used since sync' : 'AL used YTD', current.alUsed)}
          ${current.lwopReductionHours > 0 ? pr('80h LWOP accrual reduction', -current.lwopReductionHours, false, true) : ''}
          ${pr('Earned AL balance', current.alEarnedBalance, false, current.alEarnedBalance < 0)}
          ${pr('Unearned advance remaining', current.alAdvancedRemaining)}
          ${pr('Available AL balance', current.alAvailable, true, current.alAvailable < 0)}
        </div>
      </details>
      ${current.accrualMode !== 'noncareer' ? `
      <details class="paystub-panel">
        <summary><span>Sick Leave &amp; FMLA Breakdown</span><span>${current.slBalance.toFixed(2)} h</span></summary>
        <div class="paystub-rows">
          ${!current.isCheckpointActive ? pr('SL prior-year balance', state.settings.openingSl) : ''}
          ${pr(current.isCheckpointActive ? 'SL earned since sync' : 'SL earned YTD', current.slEarned)}
          ${pr(current.isCheckpointActive ? 'SL used since sync' : 'SL used YTD', current.slUsed)}
          ${current.dependentCareSlUsed > 0 ? pr('Dependent Care SL (80h/yr cap)', current.dependentCareSlUsed, false, current.dependentCareSlUsed > 80) : ''}
          ${current.lwopYtd > 0 ? pr('Qualifying LWOP YTD (80h rule)', current.lwopYtd) : ''}
          ${pr('Current SL balance', current.slBalance, true, current.slBalance < 0)}
          ${pr('FMLA hours recorded (LY)', current.fmlaUsed)}
        </div>
      </details>` : ''}
      ${wwlPanelHtml}
    </div>
  `;

  const rows = [...state.leaves].sort((a, b) => b.date.localeCompare(a.date));
  const negAl = projected.alAvailable < 0, negSl = projected.slBalance < 0, negWwl = projected.wwlEnabled && projected.wwlAvailable < 0;
  document.getElementById('leaveEntries').innerHTML = rows.length
    ? `<div class="leave-entry-list">${rows.map(l => {
        const ch = leaveCharge(l);
        const bad = (ch === 'annual' && negAl) || (ch === 'sick' && negSl) || (ch === 'wounded-warrior' && negWwl);
        const interval = l.fromTime && l.thruTime ? ` · ${formatClockShort(l.fromTime)}–${formatClockShort(l.thruTime)}` : '';
        return `
          <article class="leave-entry-card ${bad ? 'row-alert' : ''}">
            <div class="leave-entry-head">
              <div>
                <div class="leave-entry-date tabular">${l.date}${interval}</div>
                ${l.unavailable ? '<span class="tag">Unavailable</span>' : ''}
              </div>
              <div class="leave-entry-hours ${bad ? 'negative' : ''}">${Number(l.hours || 0).toFixed(2)} h</div>
            </div>
            <div class="leave-entry-grid">
              <div class="leave-entry-field"><span>Reason</span>${escHtml(reasonLabels[l.reason] || l.reason || 'Leave')}</div>
              <div class="leave-entry-field"><span>Charge</span>${escHtml(chargeLabels[ch] || ch)}</div>
              <div class="leave-entry-field"><span>Protection</span>${escHtml(protectionLabels[leaveProtection(l)] || 'None')}</div>
              <div class="leave-entry-field"><span>Code</span>${escHtml(l.code || '--')}</div>
            </div>
            ${l.note ? `<div class="smalltext muted" style="margin-top:8px">${escHtml(l.note)}</div>` : ''}
            <div class="leave-entry-actions">
              <button class="btn small secondary" type="button" data-edit-leave="${l.id}">Edit</button>
              <button class="btn small danger" type="button" data-del-leave="${l.id}">Delete</button>
            </div>
          </article>
        `;
      }).join('')}</div>`
    : '<div class="muted smalltext" style="margin-top:12px">No leave requests saved yet.</div>';

  render3971Panel();
}

/* ==================== 6. REPORTS & EXPORTS ==================== */
function renderReportProfile() {
  const target = document.getElementById('reportProfileContent');
  if (!target) return;
  const p = state.settings.profile || PROFILE_DEFAULTS;
  const mode = document.getElementById('reportPrivacy')?.value || state.settings.reportPrivacy || 'union';
  state.settings.reportPrivacy = mode;
  const name = [p.firstName, p.middleInitial ? `${p.middleInitial}.` : '', p.lastName].filter(Boolean).join(' ') || 'Employee profile not set (configure in Settings ⚙)';
  const ein = mode === 'private' ? (p.ein || '--') : mode === 'union' ? maskEin(p.ein) : 'Omitted';
  const fields = [
    ['EIN', ein],
    ['Craft / Union', [p.craft, p.union].filter(Boolean).join(' / ') || '--'],
    ['Status / Step', [p.careerStatus, p.position, formatProfileLevelStep(p)].filter(Boolean).join(' · ') || '--'],
    ['Installation', p.installation || '--'],
    ['Location', [p.facilityType, p.workLocation].filter(Boolean).join(' · ') || '--'],
    ['City / State', [p.city, p.stateCode, p.zip].filter(Boolean).join(' ') || '--'],
    ['Finance #', p.financeNumber || '--'],
    ['Regular Schedule', scheduleSummaryText()]
  ];
  target.innerHTML = `
    <div class="report-profile">
      <div class="report-profile-name">${escHtml(name)}</div>
      <div class="smalltext muted">${mode === 'private' ? 'Private report — full profile' : mode === 'union' ? 'Union / Steward report — EIN masked' : 'Shareable report — EIN omitted'}</div>
      <div class="report-profile-grid">
        ${fields.map(([lbl, val]) => `<div class="report-profile-field"><span>${lbl}</span><b class="${lbl === 'EIN' ? 'mono' : ''}">${escHtml(val)}</b></div>`).join('')}
      </div>
    </div>
  `;
}

function buildReport(scroll = false) {
  const from = document.getElementById('reportFrom').value;
  const to = document.getElementById('reportTo').value;
  if (!from || !to || from > to) {
    showToast('Choose a valid report date range.', 'bad');
    return;
  }
  renderReportProfile();
  renderComparisonHistory();

  const reportRows = [];
  let worked = 0, late = 0, ot = 0, pot = 0, night = 0;
  let holidayCode58Total = 0, holidayAlExchTotal = 0, workedDaysCount = 0;

  for (let dt = parseDate(from); dt <= parseDate(to); dt = addDays(dt, 1)) {
    const iso = isoDate(dt);
    const d = state.days[iso];
    const hasPunches = Boolean(d && (d.beginTour || d.endTour));
    const hCalc = calcHolidayForDate(iso);
    const isActiveHol = Boolean(hCalc?.isActive && (hCalc.totalHolidayLeaveCode58 > 0 || hCalc.exchange || hCalc.worked));
    if (!hasPunches && !isActiveHol) continue;

    const c = hasPunches ? calcDay(d) : { worked: null, startVariance: null, regularOt: 0, penaltyOt: 0, nightHours: 0, late: 0 };
    if (hasPunches) {
      workedDaysCount++;
      worked += c.worked || 0;
      late += c.late || 0;
      ot += Number(c.regularOt || 0);
      pot += Number(c.penaltyOt || 0);
      night += Number(c.nightHours || 0);
    }
    if (hCalc?.isActive) {
      holidayCode58Total += Number(hCalc.totalHolidayLeaveCode58 || 0);
      holidayAlExchTotal += Number(hCalc.alCreditHours || 0);
    }
    reportRows.push({ date: iso, day: d || { date: iso }, calc: c, hasPunches, hCalc: hCalc?.isActive ? hCalc : null });
  }

  const leaves = state.leaves.filter(l => l.date >= from && l.date <= to && leaveCharge(l) !== 'holiday');
  const leaveHours = leaves.reduce((sum, l) => sum + Number(l.hours || 0), 0);
  const entries = state.entries.filter(e => e.date >= from && e.date <= to);
  const rangeCLogs = (state.carrierLogs || []).filter(l => l.date >= from && l.date <= to).sort((a, b) => a.date.localeCompare(b.date));
  const rangeProofs = (state.scheduleProofs || []).filter(p => p.date >= from && p.date <= to).sort((a, b) => a.date.localeCompare(b.date));

  const holMetricSub = holidayAlExchTotal > 0
    ? `<small class="metric-sub mono">+${holidayAlExchTotal.toFixed(2)}h AL Exch</small>`
    : (holidayCode58Total > 0 ? '<small class="metric-sub mono">Code 58 paid</small>' : '');

  document.getElementById('reportSummary').innerHTML = `
    <div class="metric-grid" style="margin-top:0">
      <div class="metric"><span>Work time</span><strong>${fmtMinutes(worked)}</strong></div>
      <div class="metric"><span>Overtime</span><strong>${ot.toFixed(2)} h</strong></div>
      <div class="metric"><span>Penalty OT</span><strong>${pot.toFixed(2)} h</strong></div>
      <div class="metric"><span>Night diff</span><strong>${night.toFixed(2)} h</strong></div>
      <div class="metric"><span>Holiday (58)</span><strong>${holidayCode58Total.toFixed(2)} h</strong>${holMetricSub}</div>
      <div class="metric"><span>Leave hours</span><strong>${leaveHours.toFixed(2)} h</strong></div>
      <div class="metric"><span>Late minutes</span><strong>${Math.round(late)} min</strong></div>
      <div class="metric"><span>Days / notes</span><strong>${workedDaysCount}d · ${entries.length}n</strong></div>
    </div>
  `;

  const holRowLabel = r => {
    if (!r.hCalc) return '--';
    if (r.hCalc.exchange) return `+${r.hCalc.alCreditHours.toFixed(2)}h AL (${escHtml(r.hCalc.exchangeCode)})`;
    return `${r.hCalc.totalHolidayLeaveCode58.toFixed(2)}h ${r.hasPunches ? 'Pay (58)' : 'Off (58)'}`;
  };

  const table = reportRows.length
    ? `<div class="table-frame report-table"><table>
        <tr><th>Date</th><th>PP-WK</th><th>BT</th><th>OL</th><th>IL</th><th>ET</th><th>Worked</th><th>Holiday (58/28)</th><th>Variance</th><th>OT / POT / Night</th></tr>
        ${reportRows.map(r => {
          const d = r.day, c = r.calc;
          const hBadge = r.hCalc ? ` <span class="tag holiday">${r.hCalc.isDesignatedShift ? 'DH' : 'H'}</span>` : '';
          return `<tr class="tabular">
            <td>${r.date}${hBadge}</td>
            <td>PP${pad(payPeriodFor(r.date).pp)}-W${payPeriodFor(r.date).week}</td>
            <td>${d.beginTour ? formatUspsFromClock(d.beginTour) : '--'}</td>
            <td>${d.outLunch ? formatUspsFromClock(d.outLunch) : '--'}</td>
            <td>${d.inLunch ? formatUspsFromClock(d.inLunch) : '--'}</td>
            <td>${d.endTour ? formatUspsFromClock(d.endTour) : '--'}</td>
            <td>${r.hasPunches ? fmtMinutes(c.worked) : (r.hCalc ? 'Holiday Off' : '--')}</td>
            <td>${holRowLabel(r)}</td>
            <td>${r.hasPunches ? varianceText(c.startVariance) : '--'}</td>
            <td>${Number(c.regularOt || 0).toFixed(2)} / ${Number(c.penaltyOt || 0).toFixed(2)} / ${Number(c.nightHours || 0).toFixed(2)}</td>
          </tr>`;
        }).join('')}
      </table></div>`
    : '<div class="muted smalltext">No recorded timecard punches or paid holidays in this range.</div>';

  const cards = reportRows.length
    ? `<div class="report-cards">${reportRows.map(r => {
        const d = r.day, c = r.calc, pp = payPeriodFor(r.date);
        const box = (l, k) => `<div class="report-punch"><span>${l}</span><b class="tabular">${d[k] ? formatUspsFromClock(d[k]) : '--'}</b></div>`;
        const hTag = r.hCalc ? `<span class="tag holiday">${escHtml(r.hCalc.holiday.name)}</span>` : '';
        return `<div class="report-day">
          <div class="report-day-head"><b class="tabular">${r.date}</b><div class="row" style="gap:5px">${hTag}<span class="tag tabular">PP${pad(pp.pp)}-W${pp.week}</span></div></div>
          ${r.hasPunches ? `<div class="report-punches">${box('BT', 'beginTour')}${box('OL', 'outLunch')}${box('IL', 'inLunch')}${box('ET', 'endTour')}</div>` : ''}
          <div class="report-stats tabular">
            <div class="report-stat"><span>Worked</span><b>${r.hasPunches ? fmtMinutes(c.worked) : 'Holiday Off'}</b></div>
            ${r.hCalc ? `<div class="report-stat"><span>Holiday</span><b>${holRowLabel(r)}</b></div>` : ''}
            <div class="report-stat"><span>OT / POT</span><b>${Number(c.regularOt || 0).toFixed(2)} / ${Number(c.penaltyOt || 0).toFixed(2)}</b></div>
            <div class="report-stat"><span>Night</span><b>${Number(c.nightHours || 0).toFixed(2)}</b></div>
          </div>
        </div>`;
      }).join('')}</div>`
    : '';

  let carrierReportHtml = '';
  if (rangeCLogs.length || rangeProofs.length) {
    carrierReportHtml = `
      <div style="margin-top:14px">
        <h3 style="margin:0 0 8px;font-size:14px">Carrier Quick-Logs &amp; Schedule Proofs (${rangeCLogs.length + rangeProofs.length})</h3>
        <div class="carrier-log-list">
          ${rangeCLogs.map(item => {
            const fmt = formatCarrierLogSummary(item);
            return `<div class="carrier-log-item">
              <div>
                <b class="tabular">${escHtml(item.date)}</b> · <b>${escHtml(fmt.title)}</b> · <span class="mono">${escHtml(fmt.metric)}</span> <span class="tag ${fmt.badgeCls}">${escHtml(fmt.badge)}</span>
                ${fmt.detail ? `<div class="smalltext muted">${escHtml(fmt.detail)}</div>` : ''}
              </div>
              ${item.photoDataUrl ? `<span class="tag">📷 Photo attached</span>` : ''}
            </div>`;
          }).join('')}
          ${rangeProofs.map(p => `<div class="carrier-log-item">
            <div><b class="tabular">${escHtml(p.date)}</b> · <b>Posted Schedule Proof</b>${p.note ? ` — ${escHtml(p.note)}` : ''}</div>
            ${p.imageUriOrBlob ? `<span class="tag">📷 Photo attached</span>` : ''}
          </div>`).join('')}
        </div>
      </div>
    `;
  }

  document.getElementById('reportDetails').innerHTML = table + cards + carrierReportHtml;
  if (scroll) {
    document.getElementById('reportSummary')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

async function handleReportPdf(mode = 'download') {
  buildReport(false);
  const from = document.getElementById('reportFrom').value;
  const to = document.getElementById('reportTo').value;
  const privacyMode = document.getElementById('reportPrivacy').value || 'union';
  const fileName = `TourClicks_Report_${from}_to_${to}.pdf`;
  const status = document.getElementById('reportExportStatus');
  status.textContent = 'Generating styled PDF...';

  try {
    const pdfBytes = generateReportPdfBytes({ from, to, privacyMode });
    if (mode === 'share') {
      const res = await shareOrDownloadFile(fileName, pdfBytes, 'application/pdf', 'TourClicks Report');
      status.textContent = res.ok ? (res.method === 'shared' ? 'Report PDF shared.' : `Downloaded ${fileName}`) : 'PDF share canceled.';
      if (res.ok) showToast(status.textContent, 'good');
    } else {
      const ok = await downloadBytes(fileName, pdfBytes, 'application/pdf');
      status.textContent = ok ? `Downloaded ${fileName}` : 'PDF download canceled.';
      if (ok) showToast(`Downloaded ${fileName}`, 'good');
    }
  } catch (err) {
    console.error('Report PDF failed:', err);
    status.textContent = 'PDF generation failed.';
    showToast('Could not generate report PDF.', 'bad');
  }
}

function exportCsv() {
  const from = document.getElementById('reportFrom').value;
  const to = document.getElementById('reportTo').value;
  const csvCell = x => '"' + String(x ?? '').replace(/"/g, '""') + '"';
  const rows = [['Date', 'Pay Period Key', 'Holiday Status', 'Scheduled BT', 'Actual BT Clock', 'Actual BT USPS', 'Out Lunch Clock', 'Out Lunch USPS', 'In Lunch Clock', 'In Lunch USPS', 'Scheduled ET', 'Actual ET Clock', 'Actual ET USPS', 'Worked Minutes', 'Start Variance Min', 'Holiday Leave Pay (58) Hours', 'Holiday Work (57) Hours', 'Holiday AL Exchange (28/106) Hours', 'OT Hours', 'Penalty OT Hours', 'Night Hours', 'Leave Summary', 'Notes Count', 'Carrier Logs (3996/Pivot/1571/Proof)']];
  for (let d = parseDate(from); d <= parseDate(to); d = addDays(d, 1)) {
    const date = isoDate(d), day = state.days[date] || {}, c = state.days[date] ? calcDay(day) : {};
    const hCalc = calcHolidayForDate(date);
    const holStatus = !hCalc
      ? ''
      : hCalc.isShiftedActualOnly
        ? `${hCalc.holiday.name} (Actual on N/S -> Designated ${hCalc.holiday.observed})`
        : `${hCalc.holiday.name} (${hCalc.isDesignatedShift ? 'Designated' : 'Holiday'} · ${hCalc.exchange ? `AL Exch Code ${hCalc.exchangeCode}` : (hCalc.worked ? 'Worked + Code 58' : 'Off Code 58')})`;
    const ls = state.leaves.filter(l => l.date === date && leaveCharge(l) !== 'holiday').map(l => `${leaveDisplay(l)} ${l.hours}h`).join('; ');
    const clSummary = [
      ...(state.carrierLogs || []).filter(l => l.date === date).map(l => {
        const fmt = formatCarrierLogSummary(l);
        return `${fmt.title} ${fmt.metric} [${fmt.badge}]${fmt.detail ? ' - ' + fmt.detail : ''}`;
      }),
      ...(state.scheduleProofs || []).filter(p => p.date === date).map(p => `Schedule Proof${p.note ? ': ' + p.note : ''}`)
    ].join('; ');
    rows.push([
      date, payPeriodFor(date).key, holStatus,
      day.schedStart ? formatClock(day.schedStart) : '',
      day.beginTour ? formatClock(day.beginTour) : '', day.beginTour ? formatUspsFromClock(day.beginTour) : '',
      day.outLunch ? formatClock(day.outLunch) : '', day.outLunch ? formatUspsFromClock(day.outLunch) : '',
      day.inLunch ? formatClock(day.inLunch) : '', day.inLunch ? formatUspsFromClock(day.inLunch) : '',
      day.schedEnd ? formatClock(day.schedEnd) : '',
      day.endTour ? formatClock(day.endTour) : '', day.endTour ? formatUspsFromClock(day.endTour) : '',
      c.worked == null ? '' : c.worked.toFixed(2),
      c.startVariance == null ? '' : c.startVariance.toFixed(2),
      hCalc?.isActive ? Number(hCalc.totalHolidayLeaveCode58 || 0).toFixed(2) : '0.00',
      hCalc?.isActive ? Number(hCalc.holidayWorkHours || 0).toFixed(2) : '0.00',
      hCalc?.isActive ? Number(hCalc.alCreditHours || 0).toFixed(2) : '0.00',
      c.regularOt || 0, c.penaltyOt || 0, c.nightHours || 0,
      ls, state.entries.filter(e => e.date === date).length, clSummary
    ]);
  }
  downloadText(`tourclicks-report-${from}-to-${to}.csv`, rows.map(r => r.map(csvCell).join(',')).join('\n'), 'text/csv');
  showToast('CSV exported.', 'good');
}

/* ==================== 7. SETTINGS, SCHEDULE EDITOR & BACKUPS ==================== */
function scheduleEditorHtml(prefix = 'weekly') {
  const order = [6, 0, 1, 2, 3, 4, 5];
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return order.map(i => {
    const s = weeklyScheduleForDay(i);
    return `
      <article class="schedule-day-card ${s.isNonScheduled ? 'is-ns' : ''}" data-weekday="${i}">
        <div class="schedule-day-head">
          <div class="schedule-day-title">
            <span class="day-orb">${names[i].slice(0, 3)}</span>
            <div>
              ${names[i]}<br>
              <button type="button" class="schedule-copy" data-copy-day="${i}">Copy to all days</button>
            </div>
          </div>
          <label class="inline-check">
            <input type="checkbox" id="${prefix}Ns${i}" ${s.isNonScheduled ? 'checked' : ''} />
            <span>Nonscheduled</span>
          </label>
        </div>
        <div class="schedule-day-fields">
          <div class="field"><label for="${prefix}Start${i}">Begin Tour</label><input id="${prefix}Start${i}" type="text" value="${formatClock(s.start)}" /></div>
          <div class="field"><label for="${prefix}End${i}">End Tour</label><input id="${prefix}End${i}" type="text" value="${formatClock(s.end)}" /></div>
          <div class="field"><label for="${prefix}Lunch${i}">Lunch (min)</label><input id="${prefix}Lunch${i}" type="number" min="0" max="180" value="${s.lunchMinutes}" /></div>
        </div>
      </article>
    `;
  }).join('');
}

function readScheduleEditorDay(prefix, i) {
  return normalizeWeeklyScheduleEntry({
    isNonScheduled: document.getElementById(`${prefix}Ns${i}`).checked,
    start: document.getElementById(`${prefix}Start${i}`).value,
    end: document.getElementById(`${prefix}End${i}`).value,
    lunchMinutes: document.getElementById(`${prefix}Lunch${i}`).value
  }, i);
}

function writeScheduleEditorDay(prefix, i, s) {
  const card = document.getElementById(`${prefix}Ns${i}`)?.closest('.schedule-day-card');
  if (!card) return;
  document.getElementById(`${prefix}Ns${i}`).checked = Boolean(s.isNonScheduled);
  document.getElementById(`${prefix}Start${i}`).value = formatClock(s.start);
  document.getElementById(`${prefix}End${i}`).value = formatClock(s.end);
  document.getElementById(`${prefix}Lunch${i}`).value = Number(s.lunchMinutes || 0);
  card.classList.toggle('is-ns', Boolean(s.isNonScheduled));
}

function renderNsDayPills(prefix = 'weekly') {
  const host = document.getElementById(`${prefix}NsPills`);
  if (!host) return;
  const order = [6, 0, 1, 2, 3, 4, 5];
  const abbr = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  host.innerHTML = order.map(d => {
    const box = document.getElementById(`${prefix}Ns${d}`);
    const isOff = box ? box.checked : Boolean(weeklyScheduleForDay(d).isNonScheduled);
    return `<button type="button" class="ns-day-pill ${isOff ? 'is-off' : ''}" data-ns-pill="${d}" aria-pressed="${isOff ? 'true' : 'false'}">${abbr[d]} ${isOff ? '· Off' : ''}</button>`;
  }).join('');
  host.querySelectorAll('[data-ns-pill]').forEach(btn => {
    btn.addEventListener('click', () => {
      const d = Number(btn.dataset.nsPill);
      const box = document.getElementById(`${prefix}Ns${d}`);
      if (!box) return;
      box.checked = !box.checked;
      box.closest('.schedule-day-card')?.classList.toggle('is-ns', box.checked);
      renderNsDayPills(prefix);
      updateSetupScheduleSummary(prefix);
    });
  });
}

function updateSetupScheduleSummary(prefix = 'setup') {
  if (prefix !== 'setup') return;
  const el = document.getElementById('setupScheduleSummary');
  if (!el) return;
  const order = [6, 0, 1, 2, 3, 4, 5];
  const abbr = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  let firstWork = null;
  const offList = [];
  for (const d of order) {
    const ns = document.getElementById(`setupNs${d}`)?.checked;
    if (ns) offList.push(abbr[d]);
    else if (!firstWork) {
      firstWork = `${document.getElementById(`setupStart${d}`)?.value || ''} – ${document.getElementById(`setupEnd${d}`)?.value || ''}`;
    }
  }
  el.textContent = `${firstWork || 'All off'}${offList.length ? ` · Off: ${offList.join('/')}` : ''}`;
}

function applyTourSchedulePreset(prefix, presetKey) {
  const preset = TOUR_SCHEDULE_PRESETS[presetKey];
  if (!preset) return;
  for (let d = 0; d < 7; d++) {
    writeScheduleEditorDay(prefix, d, {
      isNonScheduled: preset.nsDays.includes(d),
      start: preset.start,
      end: preset.end,
      lunchMinutes: preset.lunchMinutes
    });
  }
  renderNsDayPills(prefix);
  updateSetupScheduleSummary(prefix);
  document.querySelectorAll(`[data-preset-target="${prefix}"] [data-tour-preset]`).forEach(b => {
    b.classList.toggle('active', b.dataset.tourPreset === presetKey);
  });
  if (presetKey === 'tour1') {
    const autoSd = document.getElementById('autoServiceDayToggle');
    if (autoSd) autoSd.checked = true;
    state.settings.autoServiceDay = true;
  }
  showToast(`Applied ${preset.label}. Tap any N/S day pill to adjust days off.`, 'info', 2600);
}

function applyReportPreset(preset) {
  const ref = activeDate();
  const pp = payPeriodFor(ref);
  let from = pp.periodStart, to = pp.periodEnd;
  if (preset === 'last-pp') {
    const prev = payPeriodFor(addDaysIso(pp.periodStart, -1));
    from = prev.periodStart;
    to = prev.periodEnd;
  } else if (preset === 'this-week') {
    from = pp.weekStart;
    to = pp.weekEnd;
  } else if (preset === 'last-30') {
    to = todayIso();
    from = addDaysIso(to, -29);
  }
  document.getElementById('reportFrom').value = from;
  document.getElementById('reportTo').value = to;
  document.querySelectorAll('#reportPresetBar [data-report-preset]').forEach(b => {
    b.classList.toggle('active', b.dataset.reportPreset === preset);
  });
  buildReport(false);
}

function refreshScheduleEditor(prefix = 'weekly') {
  const host = document.getElementById(prefix === 'setup' ? 'setupScheduleEditor' : 'weeklyScheduleEditor');
  if (!host) return;
  host.innerHTML = scheduleEditorHtml(prefix);
  host.querySelectorAll(`[id^="${prefix}Ns"]`).forEach(box => {
    box.addEventListener('change', () => {
      box.closest('.schedule-day-card').classList.toggle('is-ns', box.checked);
      renderNsDayPills(prefix);
      updateSetupScheduleSummary(prefix);
    });
  });
  host.querySelectorAll('input[type="text"]').forEach(inp => {
    inp.addEventListener('change', () => updateSetupScheduleSummary(prefix));
  });
  host.querySelectorAll('[data-copy-day]').forEach(btn => {
    btn.addEventListener('click', () => {
      const source = readScheduleEditorDay(prefix, Number(btn.dataset.copyDay));
      for (let d = 0; d < 7; d++) writeScheduleEditorDay(prefix, d, source);
      renderNsDayPills(prefix);
      updateSetupScheduleSummary(prefix);
      showToast('Copied schedule across all days.', 'good');
    });
  });
  renderNsDayPills(prefix);
  updateSetupScheduleSummary(prefix);
}

function saveScheduleEditor(prefix = 'weekly') {
  const next = {};
  for (let i = 0; i < 7; i++) {
    const start = parseClockText(document.getElementById(`${prefix}Start${i}`).value);
    const end = parseClockText(document.getElementById(`${prefix}End${i}`).value);
    if (!start || !end) throw new Error('Enter valid Begin Tour and End Tour times for every weekday.');
    next[i] = normalizeWeeklyScheduleEntry({
      isNonScheduled: document.getElementById(`${prefix}Ns${i}`).checked,
      start, end,
      lunchMinutes: document.getElementById(`${prefix}Lunch${i}`).value
    }, i);
  }
  state.settings.scheduleByWeekday = next;
  state.settings.schedule = {};
  for (let i = 0; i < 7; i++) state.settings.schedule[i] = { work: !next[i].isNonScheduled, start: next[i].start, end: next[i].end };
  state.settings.lunchMinutes = Number(next[1]?.lunchMinutes || 30);
  return next;
}

function syncCraftRoleSettingsUi() {
  const role = document.getElementById('setCraftRole')?.value || 'standard';
  const rawMode = document.getElementById('setScheduleMode')?.value || 'auto';
  const isFlex = isFlexibleCarrierRole(role);
  const effMode = isFlex ? 'flexible' : (rawMode === 'rotating' || rawMode === 'fixed' ? rawMode : (isRotatingCarrierRole(role) ? 'rotating' : 'fixed'));
  const showRotBox = effMode === 'rotating';
  document.getElementById('scheduleModeFieldWrap')?.classList.toggle('hidden', isFlex);
  document.getElementById('autoLunchCarrierWrap')?.classList.toggle('hidden', !isCarrierRole(role));
  document.getElementById('rotatingSdoConfigBox')?.classList.toggle('hidden', !showRotBox);
  document.getElementById('setRegularRouteField')?.classList.toggle('hidden', role !== 'carrier_regular');
  document.getElementById('t6RouteConfigBox')?.classList.toggle('hidden', role !== 'carrier_t6');
  document.getElementById('flexCarrierConfigBox')?.classList.toggle('hidden', !isFlex);
  document.getElementById('ccaTermFieldWrap')?.classList.toggle('hidden', role !== 'carrier_cca');

  const anchor = document.getElementById('setSdoAnchorDate')?.value || '';
  const prevEl = document.getElementById('settingsSdoPreview');
  if (prevEl && showRotBox) {
    if (!anchor) {
      prevEl.innerHTML = '<span class="muted">Select any known Mon–Sat SDO anchor date above to preview your 6-week rotation.</span>';
    } else {
      const anchorDow = parseDate(anchor).getDay();
      if (anchorDow === 0) {
        prevEl.innerHTML = '<span style="color:var(--warn-text)">Sunday is off every week — please pick your rotating <b>Monday–Saturday</b> day off from any week.</span>';
      } else {
        const abbr = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        const curWeekSat = postalWeekStartIso(todayIso());
        const upcoming = [];
        for (let w = 0; w < 6; w++) {
          const wkSat = addDaysIso(curWeekSat, w * 7);
          const info = calcRotatingSdoInfo(wkSat, anchor);
          upcoming.push(`${abbr[info.sdoWeekday]} ${info.sdoDateInWeek}${info.sdoWeekday === 5 ? ' (Long Wknd Fri–Sun)' : ''}`);
        }
        prevEl.innerHTML = `<b>Next 6 Rotating SDOs:</b> ${escHtml(upcoming.join(' · '))}`;
      }
    }
  }

  // Update T-6 slot labels with live current-week dates (or fixed weekdays if fixed-SDO office)
  if (role === 'carrier_t6') {
    const baseLabels = ['Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const curWeekSat = postalWeekStartIso(todayIso());
    const slotDates = {};
    if (effMode === 'fixed') {
      const wdNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const workWds = [1, 2, 3, 4, 5, 6].filter(wd => !weeklyScheduleForDay(wd).isNonScheduled);
      workWds.slice(0, 5).forEach((wd, idx) => { slotDates[idx + 1] = `Fixed ${wdNames[wd]}`; });
    } else if (anchor && parseDate(anchor).getDay() !== 0) {
      for (let d = 0; d < 7; d++) {
        const cand = addDaysIso(curWeekSat, d);
        const info = calcRotatingSdoInfo(cand, anchor);
        if (!info.isSdo && info.swingSlot) {
          const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][parseDate(cand).getDay()];
          slotDates[info.swingSlot] = `${wd} ${cand.slice(5)}`;
        }
      }
    }
    for (let s = 1; s <= 5; s++) {
      const lbl = document.getElementById(`lblT6Slot${s}`);
      if (lbl) {
        lbl.textContent = slotDates[s]
          ? `Swing ${s} (${slotDates[s]})`
          : `Swing Slot ${s} (${baseLabels[s - 1]} on Mon-SDO wk)`;
      }
    }
  }

  if (role === 'carrier_cca') {
    const ccaStart = document.getElementById('setCcaStartDate')?.value || '';
    const ccaPrev = document.getElementById('settingsCcaTermPreview');
    if (ccaPrev) {
      const term = calcCca360TermStatus(ccaStart, todayIso());
      ccaPrev.innerHTML = term
        ? `<b>Day ${term.clampedTermDay}/360</b> · Day 360: <b>${escHtml(term.termEndDate)}</b> · 5-Day Break: <b>${escHtml(term.breakStartDate)} – ${escHtml(term.breakEndDate)}</b>`
        : 'Enter your appointment start date to track Day 360 and your 5-day break in service.';
    }
  }
}

function applyCraftProfileSideEffects(up) {
  state.settings.userProfile = normalizeUserProfile(up);
  const role = state.settings.userProfile.craftRole;
  if (role === 'carrier_cca') {
    state.settings.profile = { ...(state.settings.profile || PROFILE_DEFAULTS), craft: 'City Carrier', union: 'NALC', careerStatus: 'Noncareer' };
    state.settings.leavePolicy = {
      ...(state.settings.leavePolicy || LEAVE_POLICY_DEFAULTS),
      accrualMode: 'noncareer',
      noncareerBreakDate: state.settings.userProfile.ccaStartDate
        ? addDaysIso(state.settings.userProfile.ccaStartDate, 360)
        : (state.settings.leavePolicy?.noncareerBreakDate || '')
    };
  } else if (role === 'carrier_ptf') {
    state.settings.profile = { ...(state.settings.profile || PROFILE_DEFAULTS), craft: 'City Carrier', union: 'NALC', careerStatus: 'Career' };
    if (state.settings.leavePolicy?.accrualMode === 'noncareer') {
      state.settings.leavePolicy.accrualMode = 'career-pt';
    }
  } else if (role === 'carrier_regular' || role === 'carrier_t6') {
    state.settings.profile = { ...(state.settings.profile || PROFILE_DEFAULTS), craft: 'City Carrier', union: 'NALC', careerStatus: 'Career' };
    if (state.settings.leavePolicy?.accrualMode === 'noncareer') {
      state.settings.leavePolicy.accrualMode = 'career-ft';
    }
  }
  syncWeeklyDerivedDays();
  _retWorkdaysCache = { key: '', count: 0 };
}

function saveCraftProfileFromSettings(showFeedback = true) {
  const role = document.getElementById('setCraftRole')?.value || 'standard';
  const anchor = document.getElementById('setSdoAnchorDate')?.value || '';
  if (isRotatingCarrierRole(role) && anchor && parseDate(anchor).getDay() === 0 && showFeedback) {
    showToast('Sunday is off every week — pick your rotating Mon–Sat SDO anchor date.', 'warn');
  }
  const t6RouteMap = {};
  for (let s = 1; s <= 5; s++) {
    t6RouteMap[s] = String(document.getElementById(`setT6Route${s}`)?.value || '').trim();
  }
  applyCraftProfileSideEffects({
    craftRole: role,
    scheduleMode: document.getElementById('setScheduleMode')?.value || 'auto',
    sdoAnchorDate: anchor,
    sdoColor: document.getElementById('setSdoColor')?.value || 'sky',
    sdoGroup: document.getElementById('setSdoGroup')?.value || '',
    regularRouteId: document.getElementById('setRegularRouteId')?.value || '',
    t6RouteMap,
    ccaStartDate: document.getElementById('setCcaStartDate')?.value || '',
    limitIncludeLunch: document.getElementById('setLimitIncludeLunch') ? document.getElementById('setLimitIncludeLunch').checked : true,
    autoLunchCarrier: document.getElementById('setAutoLunchCarrier') ? document.getElementById('setAutoLunchCarrier').checked : true
  });
  queueSave();
  renderAll();
  if (showFeedback) {
    showToast(`Profile saved offline: ${CRAFT_ROLE_SHORT[role] || role}`, 'good');
  }
}

function renderSettings() {
  refreshScheduleEditor('weekly');
  const up = normalizeUserProfile(state.settings.userProfile);
  const roleSel = document.getElementById('setCraftRole');
  if (roleSel) roleSel.value = up.craftRole;
  const schedModeEl = document.getElementById('setScheduleMode');
  if (schedModeEl) schedModeEl.value = up.scheduleMode || 'auto';
  const sdoAnchorEl = document.getElementById('setSdoAnchorDate');
  if (sdoAnchorEl) sdoAnchorEl.value = up.sdoAnchorDate || '';
  const sdoColorEl = document.getElementById('setSdoColor');
  if (sdoColorEl) sdoColorEl.value = up.sdoColor || 'sky';
  const sdoGrpEl = document.getElementById('setSdoGroup');
  if (sdoGrpEl) sdoGrpEl.value = up.sdoGroup || '';
  const regRteEl = document.getElementById('setRegularRouteId');
  if (regRteEl) regRteEl.value = up.regularRouteId || '';
  for (let s = 1; s <= 5; s++) {
    const el = document.getElementById(`setT6Route${s}`);
    if (el) el.value = up.t6RouteMap?.[s] || '';
  }
  const ccaStartEl = document.getElementById('setCcaStartDate');
  if (ccaStartEl) ccaStartEl.value = up.ccaStartDate || '';
  const limLunchEl = document.getElementById('setLimitIncludeLunch');
  if (limLunchEl) limLunchEl.checked = up.limitIncludeLunch !== false;
  const autoLunchEl = document.getElementById('setAutoLunchCarrier');
  if (autoLunchEl) autoLunchEl.checked = up.autoLunchCarrier !== false;
  const roleSummaryEl = document.getElementById('craftRoleSummary');
  if (roleSummaryEl) {
    const extra = isRotatingCarrierRole(up.craftRole) && up.sdoAnchorDate
      ? ` · 6-Wk SDO (${up.sdoAnchorDate})`
      : (up.craftRole === 'carrier_cca' && up.ccaStartDate ? ` · Term ${up.ccaStartDate}` : '');
    roleSummaryEl.textContent = (CRAFT_ROLE_SHORT[up.craftRole] || 'Standard') + extra;
  }
  syncCraftRoleSettingsUi();
  const uiSel = document.getElementById('setUiModeSelect');
  if (uiSel) uiSel.value = getUiMode();
  const autoSdEl = document.getElementById('autoServiceDayToggle');
  if (autoSdEl) autoSdEl.checked = state.settings.autoServiceDay !== false;
  const p = state.settings.profile || PROFILE_DEFAULTS;
  for (const key of Object.keys(PROFILE_DEFAULTS)) {
    const id = 'profile' + key[0].toUpperCase() + key.slice(1);
    const el = document.getElementById(id);
    if (el) el.value = p[key] || '';
  }
  document.getElementById('profileSummary').textContent = [
    [p.firstName, p.lastName].filter(Boolean).join(' '),
    formatProfileLevelStep(p)
  ].filter(Boolean).join(' · ') || 'Optional report & 3971 header';

  const ret = state.settings.retirement || RETIREMENT_DEFAULTS;
  const retEnEl = document.getElementById('setRetirementEnabled');
  if (retEnEl) retEnEl.checked = Boolean(ret.enabled);
  const retDateEl = document.getElementById('setRetirementDate');
  if (retDateEl) retDateEl.value = ret.targetDate || '';
  const retTimeEl = document.getElementById('setRetirementTime');
  if (retTimeEl) retTimeEl.value = ret.targetTime ? ret.targetTime.slice(0, 5) : '';
  const retPosEl = document.getElementById('setRetirementPosition');
  if (retPosEl) retPosEl.value = ret.position === 'top' ? 'top' : 'bottom';
  const retLblEl = document.getElementById('setRetirementLabel');
  if (retLblEl) retLblEl.value = ret.label || 'Countdown to Retirement';
  const retSumEl = document.getElementById('retirementSettingsSummary');
  if (retSumEl) {
    retSumEl.textContent = (ret.enabled && ret.targetDate)
      ? `${ret.targetDate} (${ret.position === 'top' ? 'Top' : 'Bottom'})`
      : 'Off';
  }

  const lp = state.settings.leavePolicy || LEAVE_POLICY_DEFAULTS;
  const accModeEl = document.getElementById('setAccrualMode');
  if (accModeEl) accModeEl.value = lp.accrualMode || 'career-ft';
  const alCatEl = document.getElementById('setAlCategory');
  if (alCatEl) alCatEl.value = lp.alCategory || '6';
  const capEl = document.getElementById('setCarryoverCap');
  if (capEl) capEl.value = Number(lp.carryoverCap ?? 520);
  const lcdEl = document.getElementById('setLcdDate');
  if (lcdEl) lcdEl.value = lp.lcdDate || '';
  const lwopBaseEl = document.getElementById('setLwopBaselineYtd');
  if (lwopBaseEl) lwopBaseEl.value = Number(lp.lwopBaselineYtd || 0);
  const ncBreakEl = document.getElementById('setNoncareerBreakDate');
  if (ncBreakEl) ncBreakEl.value = lp.noncareerBreakDate || '';
  const ncAdvEl = document.getElementById('setNoncareerAdvance');
  if (ncAdvEl) ncAdvEl.value = Number(lp.noncareerReappointAdvance ?? 40);
  const wwlEnEl = document.getElementById('setWwlEnabled');
  if (wwlEnEl) wwlEnEl.checked = Boolean(lp.wwlEnabled);
  const wwlAllotEl = document.getElementById('setWwlAllotment');
  if (wwlAllotEl) wwlAllotEl.value = Number(lp.wwlAnnualAllotment ?? 104);
  const wwlUsedEl = document.getElementById('setWwlBaselineUsed');
  if (wwlUsedEl) wwlUsedEl.value = Number(lp.wwlBaselineUsed || 0);
  syncAccrualSettingsVisibility();

  for (const [id, k] of [
    ['setAlRate', 'alRate'], ['setSlRate', 'slRate'], ['setAlBonus', 'alBonus'],
    ['setAdvancedAl', 'advancedAl'], ['setOpeningAl', 'openingAl'], ['setOpeningSl', 'openingSl'],
    ['setBaselineAlUsed', 'baselineAlUsed'], ['setBaselineSlUsed', 'baselineSlUsed']
  ]) {
    document.getElementById(id).value = state.settings[k] || 0;
  }
  const curLy = uspsLeaveYearForDate(todayIso());
  document.getElementById('setBalanceDate').value = state.settings.balanceDate || '';
  document.getElementById('setLeaveYearStart').value = state.settings.leaveYearStart || curLy.start;
  document.getElementById('setLeaveYearEnd').value = state.settings.leaveYearEnd || curLy.end;
  document.getElementById('penaltyExclusionStart').value = state.settings.penaltyExclusionStart || '';
  document.getElementById('penaltyExclusionEnd').value = state.settings.penaltyExclusionEnd || '';

  const hp = state.settings.holidayPolicy || HOLIDAY_POLICY_DEFAULTS;
  const hpModeEl = document.getElementById('setHolidayLeaveMode');
  if (hpModeEl) hpModeEl.value = hp.holidayLeaveMode || 'auto';
  const hpHoursEl = document.getElementById('setDefaultHolidayHours');
  if (hpHoursEl) hpHoursEl.value = Number(hp.defaultHolidayHours ?? 8);
  const hpSizeEl = document.getElementById('setNoncareerOfficeSize');
  if (hpSizeEl) hpSizeEl.value = hp.noncareerOfficeSize || 'medium';
  const hpCodeEl = document.getElementById('setDefaultExchangeCode');
  if (hpCodeEl) hpCodeEl.value = hp.defaultExchangeCode || '28';
  const hpSchedEl = document.getElementById('setScheduleAwareDesignated');
  if (hpSchedEl) hpSchedEl.checked = hp.scheduleAwareDesignated !== false;
  const hpSummaryEl = document.getElementById('holidayPolicySummary');
  if (hpSummaryEl) {
    const effHrs = defaultPaidHolidayHoursForDate(todayIso());
    hpSummaryEl.textContent = `${effHrs.toFixed(2)}h Code 58 · ${hp.scheduleAwareDesignated !== false ? 'Schedule-aware' : 'Mon–Fri'} · Exch ${hp.defaultExchangeCode || '28'}`;
  }

  const s3971 = state.settings.ps3971 || {};
  document.getElementById('ps3971PayLocation').value = s3971.payLocation || '';
  document.getElementById('ps3971DaCode').value = s3971.daCode || '';
  document.getElementById('ps3971Contact').value = s3971.contact || '';
  document.getElementById('ps3971DoNotCall').checked = Boolean(s3971.doNotCall);

  const order = [6, 0, 1, 2, 3, 4, 5], abbr = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const activeDays = order.filter(i => !weeklyScheduleForDay(i).isNonScheduled).map(i => abbr[i]).join(', ');
  document.getElementById('scheduleSummary').textContent = activeDays || 'No regular workdays';
  const wwlSumTxt = lp.wwlEnabled ? ' · WWL 104h' : '';
  const modeSumTxt = lp.accrualMode === 'noncareer'
    ? 'Noncareer (1h/20h)'
    : `AL ${state.settings.alRate}/PP · SL ${state.settings.slRate}/PP · Cap ${lp.carryoverCap}h`;
  document.getElementById('accrualSummary').textContent = modeSumTxt + wwlSumTxt;
  document.getElementById('lastBackupSummary').textContent = state.settings.lastBackupAt
    ? `Last backup: ${state.settings.lastBackupAt.slice(0, 10)}`
    : 'No backup exported yet';
  const bkpAudioEl = document.getElementById('setBackupIncludeAudio');
  if (bkpAudioEl) bkpAudioEl.checked = state.settings.backupIncludeAudio !== false;

  document.getElementById('anchorList').innerHTML = `
    <div class="table-frame"><table>
      <tr><th>Pay year</th><th>Anchor PP</th><th>Week 1 start</th><th>Periods</th><th></th></tr>
      ${[...state.settings.payAnchors].sort((a, b) => a.year - b.year).map(a => `
        <tr class="tabular">
          <td>${a.year}</td><td>${pad(a.pp)}</td><td>${a.start}</td><td>${a.count}</td>
          <td><button type="button" class="btn small danger" data-del-anchor="${a.year}:${a.pp}">Delete</button></td>
        </tr>
      `).join('')}
    </table></div>
  `;

  renderAboutInfo();
}

function renderAboutInfo() {
  const verTxt = `v${TC_VERSION}`;
  const setText = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };
  setText('aboutVersionSummary', `${verTxt} · Pure PWA`);
  setText('aboutBadgeVersion', verTxt);
  setText('aboutAppVersion', `TourClicks ${verTxt} · Pure Offline PWA`);
  setText('aboutDbSchema', `IndexedDB (${DB_NAME} · Schema v${state?.settings?.schemaVersion || DEFAULT_STATE.settings.schemaVersion})`);

  const dayCount = Object.values(state.days || {}).filter(d => d && (d.beginTour || d.outLunch || d.inLunch || d.endTour || d.scheduleSource === 'manual')).length;
  const leaveCount = (state.leaves || []).length;
  const fmlaCount = (state.fmlaCases || []).length;
  const noteCount = (state.entries || []).length;
  const ocrCount = (state.comparisons || []).length;
  const clogCount = (state.carrierLogs || []).length;
  const proofCount = (state.scheduleProofs || []).length;
  const audioCount = (state.entries || []).reduce((s, e) => s + (e.audioMemos?.length || 0), 0);
  const extraParts = [];
  if (fmlaCount) extraParts.push(`${fmlaCount} FMLA`);
  if (audioCount) extraParts.push(`${audioCount} voice`);
  if (clogCount) extraParts.push(`${clogCount} carrier logs`);
  if (proofCount) extraParts.push(`${proofCount} proofs`);
  if (ocrCount) extraParts.push(`${ocrCount} OCR`);
  setText('aboutLocalStats', `${dayCount} days · ${leaveCount} leave · ${noteCount} notes${extraParts.length ? ' · ' + extraParts.join(' · ') : ''}`);

  const modeLbl = getUiMode() === 'full' ? 'Full view' : 'Simple view';
  const fmtLbl = getSimpleTimeFormat() === 'clock' ? 'AM/PM' : 'USPS 100s';
  const themeLbl = getTheme() === 'light' ? 'Light' : 'Dark';
  const bkpLbl = state.settings?.lastBackupAt ? `Backup ${state.settings.lastBackupAt.slice(0, 10)}` : 'No backup yet';
  setText('aboutInterfaceStatus', `${modeLbl} · ${fmtLbl} · ${themeLbl} · ${bkpLbl}`);

  const swSupported = 'serviceWorker' in navigator;
  const offlineEl = document.getElementById('aboutOfflineStatus');
  if (offlineEl) {
    const swActive = Boolean(swSupported && navigator.serviceWorker.controller);
    const baseOffline = swActive ? 'Service Worker Active' : (swSupported ? 'Service Worker Ready' : 'Local Browser Cache');
    offlineEl.textContent = `${baseOffline} · Local IndexedDB`;
    if (navigator.storage?.persisted) {
      navigator.storage.persisted().then(persisted => {
        offlineEl.textContent = `${baseOffline} · ${persisted ? 'Durable Storage Locked' : 'Standard Local Storage'}`;
      }).catch(() => {});
    }
  }
}

function openAboutSection() {
  const sup = document.getElementById('supportDialog');
  if (sup?.open) sup.close();
  const hdrMenu = document.getElementById('headerQuickMenu');
  if (hdrMenu?.open) hdrMenu.open = false;
  switchView('settings');
  switchSettingsTab('about');
  const panel = document.getElementById('aboutSettingsPanel');
  if (panel) {
    panel.open = true;
    setTimeout(() => panel.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40);
  }
}

function openBugReportEmail() {
  const subject = encodeURIComponent(`TourClicks ${TC_VERSION} PWA bug report`);
  const body = encodeURIComponent(
    `TourClicks version: ${TC_VERSION} (Pure PWA · Schema v${state?.settings?.schemaVersion || 8})\nBrowser: ${navigator.userAgent}\nScreen: ${document.querySelector('.view.active')?.id || 'today'}\nDate: ${activeDate()}\n\nExpected:\n\nActual:\n\n(Do not attach EIN, medical info, or unredacted workplace documents.)`
  );
  window.open(`mailto:${SUPPORT_DEFAULTS.email}?subject=${subject}&body=${body}`, '_blank');
}

async function exportBackupJson(mode = 'download') {
  const status = document.getElementById('backupExportStatus');
  const name = `tourclicks-backup-${todayIso()}.json`;
  state.settings.lastBackupAt = new Date().toISOString();
  await saveState();
  const includeAudio = state.settings.backupIncludeAudio !== false;
  const payload = prepareBackupPayload(state, { includeAudio });
  const text = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(text);
  const mb = (bytes.length / 1048576).toFixed(2);

  if (mode === 'share') {
    const res = await shareOrDownloadFile(name, bytes, 'application/json', 'TourClicks Backup');
    status.textContent = res.ok ? `Backup (${mb} MB) ${res.method}.` : 'Backup canceled.';
    if (res.ok) showToast(`Backup ${res.method} (${mb} MB)`, 'good');
  } else {
    const ok = await downloadBytes(name, bytes, 'application/json');
    status.textContent = ok ? `Backup downloaded (${mb} MB).` : 'Backup canceled.';
    if (ok) showToast(`Backup downloaded (${mb} MB)`, 'good');
  }
  renderSettings();
}

/* ==================== SETUP WIZARD & PWA BANNER ==================== */
const TERMS_VERSION = '2026-12-27';

function isSetupTermsAccepted() {
  const chk = document.getElementById('setupTermsAgree');
  return Boolean(chk && chk.checked);
}

function syncSetupTermsGate() {
  const agreed = isSetupTermsAccepted();
  const nextBtn = document.getElementById('setupNext');
  const skipBtn = document.getElementById('setupSkip');
  const box = document.getElementById('setupTermsBox');
  const err = document.getElementById('setupTermsError');
  if (nextBtn) {
    nextBtn.disabled = !agreed;
    nextBtn.title = agreed ? '' : 'Check the Terms of Use & Privacy Notice box first';
  }
  if (skipBtn) {
    skipBtn.disabled = !agreed;
    skipBtn.title = agreed ? '' : 'Check the Terms of Use & Privacy Notice box first';
  }
  if (box) {
    box.classList.toggle('accepted', agreed);
    if (agreed) box.classList.remove('needs-agree');
  }
  if (err && agreed) err.classList.add('hidden');
}

function enforceSetupTermsGate() {
  if (isSetupTermsAccepted()) return true;
  renderSetupStep(0);
  const box = document.getElementById('setupTermsBox');
  const err = document.getElementById('setupTermsError');
  if (err) err.classList.remove('hidden');
  if (box) {
    box.classList.add('needs-agree');
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  showToast('Please read and check the Terms of Use & Privacy Notice to continue.', 'warn');
  return false;
}

function renderSetupStep(step) {
  setupStep = Math.max(0, Math.min(2, step));
  document.querySelectorAll('.setup-step').forEach(x => x.classList.toggle('active', Number(x.dataset.step) === setupStep));
  document.querySelectorAll('.setup-progress span').forEach((x, i) => x.classList.toggle('active', i <= setupStep));
  document.getElementById('setupBack').style.visibility = setupStep === 0 ? 'hidden' : 'visible';
  document.getElementById('setupNext').textContent = setupStep === 2 ? 'Finish setup' : 'Continue';
  syncSetupTermsGate();
}

function syncSetupCarrierFields() {
  const role = document.getElementById('setupCraftRole')?.value || 'standard';
  const isCarrier = isCarrierRole(role);
  const isRot = isRotatingCarrierRole(role);
  document.getElementById('setupCarrierFields')?.classList.toggle('hidden', !isCarrier || role === 'carrier_ptf');
  document.getElementById('setupRotatingRow')?.classList.toggle('hidden', !isRot);
  document.getElementById('setupRegularRouteWrap')?.classList.toggle('hidden', role !== 'carrier_regular');
  document.getElementById('setupT6RoutesRow')?.classList.toggle('hidden', role !== 'carrier_t6');
  document.getElementById('setupCcaRow')?.classList.toggle('hidden', role !== 'carrier_cca');
}

function openSetupWizard(force = false) {
  const dialog = document.getElementById('setupDialog');
  if (!dialog || (!force && state.settings.setupComplete)) return;
  renderSetupStep(0);
  refreshScheduleEditor('setup');
  const up = normalizeUserProfile(state.settings.userProfile);
  const roleEl = document.getElementById('setupCraftRole');
  if (roleEl) roleEl.value = up.craftRole || 'standard';
  const sdoEl = document.getElementById('setupSdoAnchorDate');
  if (sdoEl) sdoEl.value = up.sdoAnchorDate || '';
  const regEl = document.getElementById('setupRegularRouteId');
  if (regEl) regEl.value = up.regularRouteId || '';
  for (let s = 1; s <= 5; s++) {
    const t6El = document.getElementById(`setupT6Route${s}`);
    if (t6El) t6El.value = up.t6RouteMap?.[s] || '';
  }
  const ccaEl = document.getElementById('setupCcaStartDate');
  if (ccaEl) ccaEl.value = up.ccaStartDate || '';
  syncSetupCarrierFields();
  const termsChk = document.getElementById('setupTermsAgree');
  if (termsChk) termsChk.checked = Boolean(state.settings.termsAccepted);
  const termsErr = document.getElementById('setupTermsError');
  if (termsErr) termsErr.classList.add('hidden');
  document.getElementById('setupTermsBox')?.classList.remove('needs-agree');
  syncSetupTermsGate();
  document.getElementById('setupBalanceDate').value = state.settings.balanceDate || todayIso();
  document.getElementById('setupAlRate').value = state.settings.alRate || 6;
  document.getElementById('setupSlRate').value = state.settings.slRate || 4;
  if (!dialog.open) dialog.showModal();
}

function hasAcceptedCurrentTerms() {
  return Boolean(state.settings.termsAccepted && state.settings.termsVersion === TERMS_VERSION);
}

function syncReturningTermsGate() {
  const chk = document.getElementById('returningTermsAgree');
  const agreed = Boolean(chk && chk.checked);
  const btn = document.getElementById('returningTermsAccept');
  const box = document.getElementById('returningTermsBox');
  const err = document.getElementById('returningTermsError');
  if (btn) {
    btn.disabled = !agreed;
    btn.title = agreed ? '' : 'Check the Terms of Use & Privacy Notice box first';
  }
  if (box) {
    box.classList.toggle('accepted', agreed);
    if (agreed) box.classList.remove('needs-agree');
  }
  if (err && agreed) err.classList.add('hidden');
}

function openTermsGateIfNeeded() {
  // New users go through the full Setup Wizard (which already gates on Terms)
  if (!state.settings.setupComplete || hasAcceptedCurrentTerms()) return;
  const dialog = document.getElementById('termsConsentDialog');
  if (!dialog) return;
  const chk = document.getElementById('returningTermsAgree');
  if (chk) chk.checked = false;
  document.getElementById('returningTermsError')?.classList.add('hidden');
  document.getElementById('returningTermsBox')?.classList.remove('needs-agree');
  syncReturningTermsGate();
  if (!dialog.open) dialog.showModal();
}

async function finishSetupWizard() {
  try {
    if (!enforceSetupTermsGate()) return;
    saveScheduleEditor('setup');
    const chosenRole = document.getElementById('setupCraftRole')?.value || 'standard';
    const setupT6 = {};
    for (let s = 1; s <= 5; s++) {
      setupT6[s] = String(document.getElementById(`setupT6Route${s}`)?.value || '').trim();
    }
    applyCraftProfileSideEffects({
      ...(state.settings.userProfile || USER_PROFILE_DEFAULTS),
      craftRole: chosenRole,
      sdoAnchorDate: document.getElementById('setupSdoAnchorDate')?.value || '',
      regularRouteId: document.getElementById('setupRegularRouteId')?.value || '',
      t6RouteMap: setupT6,
      ccaStartDate: document.getElementById('setupCcaStartDate')?.value || ''
    });
    const alRate = Number(document.getElementById('setupAlRate').value || 6);
    const slRate = Number(document.getElementById('setupSlRate').value || 4);
    state.settings.alRate = alRate;
    state.settings.slRate = slRate;
    state.settings.leavePolicy = {
      ...(state.settings.leavePolicy || LEAVE_POLICY_DEFAULTS),
      alCategory: alRate === 4 ? '4' : alRate === 8 ? '8' : alRate === 6 ? '6' : 'custom'
    };
    const rawAl = document.getElementById('setupAvailableAl').value.trim();
    const rawSl = document.getElementById('setupCurrentSl').value.trim();
    const balDate = document.getElementById('setupBalanceDate').value || defaultLastEndedPpFriday();
    if (rawAl !== '' || rawSl !== '') {
      applyEpayrollCheckpoint({
        asOfDate: balDate,
        availableAl: Number(rawAl || 0),
        currentSl: Number(rawSl || 0),
        note: 'Initial setup ePayroll balance'
      });
    } else {
      const ly = uspsLeaveYearForDate(todayIso());
      state.settings.leaveYearStart = ly.start;
      state.settings.leaveYearEnd = ly.end;
      state.settings.balanceDate = balDate;
    }
    state.settings.termsAccepted = true;
    state.settings.termsAcceptedAt = state.settings.termsAcceptedAt || new Date().toISOString();
    state.settings.termsVersion = TERMS_VERSION;
    state.settings.setupComplete = true;
    await saveState();
    document.getElementById('setupDialog').close();
    renderAll();
    showToast('TourClicks setup saved.', 'good');
  } catch (err) {
    showToast(err.message, 'bad');
  }
}

function initPwaBanner() {
  const banner = document.getElementById('pwaBanner');
  if (!banner) return;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  let dismissed = false;
  try { dismissed = localStorage.getItem('tourclicks-pwa-banner-dismissed') === '1'; } catch (_) {}
  if (!isStandalone && !dismissed) banner.classList.remove('hidden');

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (!isStandalone) banner.classList.remove('hidden');
  });

  document.getElementById('pwaInstallBtn')?.addEventListener('click', async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
    } else {
      showToast('In Chrome/Edge tap Menu ⋮ → Install App. On iPhone Safari tap Share → Add to Home Screen.', 'info', 5200);
    }
  });

  document.getElementById('requestPersistentStorage')?.addEventListener('click', async () => {
    const status = document.getElementById('webStorageStatus');
    if (!navigator.storage?.persist) {
      status.textContent = 'Browser manages storage automatically. Export JSON backups regularly.';
      return;
    }
    const granted = await navigator.storage.persist();
    status.textContent = granted
      ? 'Durable persistent storage granted by browser.'
      : 'Browser declined persistent lock — export JSON backups regularly.';
    showToast(status.textContent, granted ? 'good' : 'info');
  });

  document.getElementById('dismissPwaBanner')?.addEventListener('click', () => {
    banner.classList.add('hidden');
    try { localStorage.setItem('tourclicks-pwa-banner-dismissed', '1'); } catch (_) {}
  });
}

/* ==================== EVENT BINDINGS & INIT ==================== */
function renderAll() {
  renderToday();
  renderCalendar();
  renderLeave();
  renderSettings();
  renderCalculators();
  buildReport(false);
}

function bindEvents() {
  const today = todayIso();
  const initialActive = resolveSmartActiveDate().date;
  lastObservedCalendarToday = today;
  document.getElementById('workDate').value = initialActive;
  document.getElementById('timelineDate').value = initialActive;
  refreshLiveEntryTime(true);
  document.getElementById('leaveStart').value = initialActive;
  document.getElementById('leaveEnd').value = initialActive;
  document.getElementById('reportTo').value = initialActive;
  document.getElementById('reportFrom').value = isoDate(addDays(parseDate(initialActive), -13));
  document.getElementById('ocrComparisonDate').value = initialActive;
  document.getElementById('calcSourceDate').value = initialActive;

  for (const id of PUNCH_ORDER) {
    const a = document.getElementById(id), b = document.getElementById(id + 'UspsInput');
    a.dataset.basePlaceholder = a.placeholder;
    b.dataset.basePlaceholder = b.placeholder;
    a.addEventListener('change', () => commitPunchInput(id, false));
    b.addEventListener('change', () => commitPunchInput(id, true));
    for (const el of [a, b]) {
      el.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); el.blur(); }
      });
    }
  }

  // Navigation & Top Bar
  document.querySelectorAll('#nav .nav-btn').forEach(b => b.addEventListener('click', () => switchView(b.dataset.view)));
  document.getElementById('settingsNavBtn')?.addEventListener('click', () => switchView('settings'));

  const handleUiModeChange = next => {
    applyUiMode(next);
    if (next === 'simple') {
      document.querySelectorAll('.punch-card.show-usps').forEach(c => c.classList.remove('show-usps'));
      const timerPanel = document.getElementById('timerPanel');
      const anyActive = state.timers?.lunch?.active ||
        timerElapsed(state.timers?.lunch || TIMER_DEFAULTS.lunch) > 0;
      if (timerPanel && !anyActive) {
        delete timerPanel.dataset.userToggled;
        timerPanel.open = false;
      }
    } else {
      const timerPanel = document.getElementById('timerPanel');
      if (timerPanel) timerPanel.open = true;
    }
    syncLeaveCaseVisibility();
    queueSave();
    renderToday();
    renderTimers();
    showToast(
      next === 'full'
        ? 'Full view enabled — all dual inputs & payroll metrics shown.'
        : 'Simple view enabled — clean essentials (tap any 100s chip or expand as needed).',
      'info',
      2400
    );
  };
  document.getElementById('uiModeToggleBtn')?.addEventListener('click', () => {
    handleUiModeChange(getUiMode() === 'simple' ? 'full' : 'simple');
  });
  document.getElementById('setUiModeSelect')?.addEventListener('change', e => {
    handleUiModeChange(e.target.value);
  });
  document.querySelectorAll('[data-menu-ui-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      handleUiModeChange(btn.dataset.menuUiMode);
      const hdrMenu = document.getElementById('headerQuickMenu');
      if (hdrMenu?.open) hdrMenu.open = false;
    });
  });

  document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
    const next = getTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    renderAboutInfo();
    const hdrMenu = document.getElementById('headerQuickMenu');
    if (hdrMenu?.open) hdrMenu.open = false;
    showToast(next === 'light' ? 'Postal Cobalt (Light) enabled' : 'Carbon & Sky (Dark) enabled', 'info', 2000);
  });
  document.getElementById('openAboutMenuBtn')?.addEventListener('click', openAboutSection);
  document.getElementById('openAboutPanelBtn')?.addEventListener('click', openAboutSection);
  document.getElementById('aboutExportBackupBtn')?.addEventListener('click', () => exportBackupJson('download'));
  document.getElementById('aboutOpenSupportBtn')?.addEventListener('click', () => {
    const supPanel = document.getElementById('supportSettingsPanel');
    if (supPanel) {
      supPanel.open = true;
      supPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
  document.getElementById('aboutReportBugBtn')?.addEventListener('click', openBugReportEmail);

  document.addEventListener('click', e => {
    const hdrMenu = document.getElementById('headerQuickMenu');
    if (hdrMenu?.open && !hdrMenu.contains(e.target)) {
      hdrMenu.open = false;
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      const hdrMenu = document.getElementById('headerQuickMenu');
      if (hdrMenu?.open) hdrMenu.open = false;
    }
  });
  document.getElementById('headerTimerPill')?.addEventListener('click', () => {
    switchView('today');
    const panel = document.getElementById('timerPanel');
    if (panel) panel.open = true;
    panel?.scrollIntoView({ behavior: 'smooth' });
  });
  document.getElementById('timerPanel')?.addEventListener('toggle', e => {
    e.currentTarget.dataset.userToggled = '1';
    renderTimers();
  });

  // Sub-Tab Navigations & Today Progressive Disclosure
  document.getElementById('simpleFmtUspsBtn')?.addEventListener('click', () => {
    applySimpleTimeFormat('usps');
    document.querySelectorAll('.punch-card.show-usps').forEach(c => c.classList.remove('show-usps'));
    queueSave();
    renderToday();
  });
  document.getElementById('simpleFmtClockBtn')?.addEventListener('click', () => {
    applySimpleTimeFormat('clock');
    document.querySelectorAll('.punch-card.show-usps').forEach(c => c.classList.remove('show-usps'));
    queueSave();
    renderToday();
  });
  document.querySelectorAll('[data-reveal-usps]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.revealUsps;
      const card = btn.closest('.punch-card');
      const showingBoth = card?.classList.toggle('show-usps');
      if (showingBoth) {
        const targetEl = getSimpleTimeFormat() === 'usps'
          ? document.getElementById(id)
          : document.getElementById(id + 'UspsInput');
        targetEl?.focus();
      }
    });
  });
  document.getElementById('toggleTodayMetricsBtn')?.addEventListener('click', e => {
    const grid = document.getElementById('todayMetricGrid');
    if (!grid) return;
    const expanded = grid.classList.toggle('show-all-metrics');
    e.currentTarget.textContent = expanded ? 'Show fewer metrics ▴' : 'Show all 8 payroll metrics ▾';
  });
  document.getElementById('calcSubNav')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-calc-tab]');
    if (btn) switchCalcTab(btn.dataset.calcTab);
  });
  document.getElementById('leaveSubNav')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-leave-tab]');
    if (btn) switchLeaveTab(btn.dataset.leaveTab);
  });
  document.getElementById('reportsSubNav')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-reports-tab]');
    if (btn) switchReportsTab(btn.dataset.reportsTab);
  });
  document.getElementById('settingsSubNav')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-settings-tab]');
    if (btn) switchSettingsTab(btn.dataset.settingsTab);
  });
  document.getElementById('leaveModeFullBtn')?.addEventListener('click', () => setLeaveDurationMode('full'));
  document.getElementById('leaveModePartialBtn')?.addEventListener('click', () => setLeaveDurationMode('partial'));
  document.getElementById('jumpAccrualSettingsBtn')?.addEventListener('click', () => {
    switchView('settings');
    switchSettingsTab('rules');
    const panel = document.getElementById('accrualSettingsPanel');
    if (panel) {
      panel.open = true;
      panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
  document.getElementById('reportPresetBar')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-report-preset]');
    if (btn) applyReportPreset(btn.dataset.reportPreset);
  });
  document.querySelectorAll('[data-preset-target]').forEach(bar => {
    bar.addEventListener('click', e => {
      const btn = e.target.closest('[data-tour-preset]');
      if (btn) applyTourSchedulePreset(bar.dataset.presetTarget, btn.dataset.tourPreset);
    });
  });

  // Today Date & Punches
  document.getElementById('workDate').addEventListener('change', e => setActiveDate(e.target.value));
  document.getElementById('prevDayBtn').addEventListener('click', () => setActiveDate(isoDate(addDays(parseDate(activeDate()), -1))));
  document.getElementById('nextDayBtn').addEventListener('click', () => setActiveDate(isoDate(addDays(parseDate(activeDate()), 1))));
  document.getElementById('jumpTodayBtn').addEventListener('click', () => {
    const smart = resolveSmartActiveDate();
    const calToday = todayIso();
    if (activeDate() === smart.date && smart.date !== calToday) {
      setActiveDate(calToday);
      showToast(`Switched to calendar date ${calToday}`, 'info', 2200);
    } else {
      setActiveDate(smart.date);
      if (smart.reason === 'open-tour' && smart.date !== calToday) {
        showToast(`Jumped to active overnight tour (${smart.date})`, 'info', 2200);
      } else if (smart.reason !== 'calendar-today' && smart.date !== calToday) {
        showToast(`Jumped to Tour 1 USPS Service Day (${smart.date})`, 'info', 2200);
      }
    }
  });
  document.getElementById('openToday1260Btn')?.addEventListener('click', () => open1260Dialog(activeDate()));

  document.getElementById('heroStampBtn').addEventListener('click', e => {
    const target = e.currentTarget.dataset.targetPunch;
    if (!target) return;
    const day = getDay(activeDate());
    day[target] = nowTime();
    queueSave();
    renderToday();
    renderCalendar();
    showToast(`Stamped ${PUNCH_LABELS[target][1]} (${formatUspsFromClock(day[target])})`, 'good');
  });

  document.querySelectorAll('[data-now]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.now;
    const day = getDay(activeDate());
    day[id] = nowTime();
    queueSave();
    renderToday();
    renderCalendar();
    showToast(`Stamped ${PUNCH_LABELS[id][0]} · ${formatUspsFromClock(day[id])}`, 'good');
  }));

  document.getElementById('schedStart').addEventListener('change', e => {
    const v = parseClockText(e.target.value);
    if (!v && e.target.value.trim()) return showToast('Enter valid time like 5:00 AM or 05:00', 'bad');
    const d = getDay(activeDate()); d.schedStart = v || ''; d.scheduleSource = 'manual';
    queueSave(); renderToday(); renderCalendar();
  });
  document.getElementById('schedEnd').addEventListener('change', e => {
    const v = parseClockText(e.target.value);
    if (!v && e.target.value.trim()) return showToast('Enter valid time like 1:30 PM or 13:30', 'bad');
    const d = getDay(activeDate()); d.schedEnd = v || ''; d.scheduleSource = 'manual';
    queueSave(); renderToday(); renderCalendar();
  });
  document.getElementById('dayLunch').addEventListener('change', e => {
    const d = getDay(activeDate());
    d.lunchMinutes = Math.max(0, Math.min(180, Number(e.target.value || 0)));
    d.scheduleSource = 'manual';
    queueSave(); renderToday(); renderCalendar();
  });
  document.getElementById('dayStatus').addEventListener('change', e => {
    const d = getDay(activeDate()); d.status = e.target.value; d.scheduleSource = 'manual';
    queueSave(); renderToday(); renderCalendar();
  });
  document.getElementById('resetSchedule').addEventListener('click', () => {
    const date = activeDate(), s = weeklyScheduleForDay(parseDate(date).getDay());
    Object.assign(getDay(date), {
      schedStart: s.start, schedEnd: s.end, lunchMinutes: s.lunchMinutes,
      status: s.isNonScheduled ? 'off' : 'work', scheduleSource: 'weekly'
    });
    queueSave(); renderToday(); renderCalendar();
    showToast('Reset to weekly schedule.', 'good');
  });

  document.getElementById('premiumOverride').addEventListener('change', e => {
    getDay(activeDate()).premiumOverride = e.target.checked;
    queueSave(); renderToday();
  });
  for (const id of ['regularOt', 'penaltyOt', 'nightHours']) {
    document.getElementById(id).addEventListener('change', e => {
      const day = getDay(activeDate());
      if (day.premiumOverride) {
        day[id] = Number(e.target.value || 0);
        queueSave(); renderToday();
      }
    });
  }

  // Lunch Countdown Presets, Custom Minutes & Browser Alert
  document.querySelectorAll('[data-timer][data-action]').forEach(btn => {
    btn.addEventListener('click', () => timerMutate(btn.dataset.timer, btn.dataset.action));
  });
  document.getElementById('lunchPresetBar')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-lunch-preset]');
    if (!btn) return;
    const preset = btn.dataset.lunchPreset;
    if (preset === '30') setLunchDurationMinutes(30, '30', false);
    else if (preset === '60') setLunchDurationMinutes(60, '60', false);
    else {
      const customEl = document.getElementById('lunchCustomMinutes');
      const customMins = (customEl && Number(customEl.value) >= 1)
        ? Number(customEl.value)
        : computeSmartLunchOffset().offsetMin;
      setLunchDurationMinutes(customMins, 'custom', Boolean(customEl?.dataset.userEdited));
    }
  });
  document.getElementById('lunchCustomMinutes')?.addEventListener('input', e => {
    const v = Number(e.target.value);
    if (v >= 1 && v <= 180) {
      setLunchDurationMinutes(v, 'custom', true);
    }
  });
  document.getElementById('enableLunchAlertBtn')?.addEventListener('click', async () => {
    if (!('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    renderTimers();
    showToast(
      perm === 'granted'
        ? 'Browser notification enabled for Lunch Countdown.'
        : 'Browser notifications blocked — use Target IL time for your phone alarm.',
      perm === 'granted' ? 'good' : 'info'
    );
  });

  // Retirement Countdown Card Quick Actions (Top/Bottom Flip & Edit)
  const handleRetirementCardClick = e => {
    if (e.target.closest('[data-ret-flip-pos]')) {
      state.settings.retirement = { ...(state.settings.retirement || RETIREMENT_DEFAULTS) };
      state.settings.retirement.position = state.settings.retirement.position === 'top' ? 'bottom' : 'top';
      queueSave();
      renderRetirementCountdown(true);
      renderSettings();
      showToast(
        state.settings.retirement.position === 'top'
          ? 'Pinned Retirement Countdown to the top of Today.'
          : 'Moved Retirement Countdown below Lunch Countdown.',
        'info',
        2000
      );
      return;
    }
    if (e.target.closest('[data-ret-open-settings]')) {
      switchView('settings');
      switchSettingsTab('backup');
      const panel = document.getElementById('retirementSettingsPanel');
      if (panel) {
        panel.open = true;
        panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };
  document.getElementById('retirementTopHost')?.addEventListener('click', handleRetirementCardClick);
  document.getElementById('retirementBottomHost')?.addEventListener('click', handleRetirementCardClick);

  // Calculators
  document.getElementById('uspsInput').addEventListener('input', renderCalculators);
  document.getElementById('clockInput').addEventListener('input', renderCalculators);
  document.getElementById('calcFormat').addEventListener('change', e => convertCalcFormat(e.target.value));
  for (const id of ['calcSchedStart', 'calcActualStart', 'calcSchedEnd', 'calcNormalLunch', 'calcOutLunch', 'calcInLunch']) {
    document.getElementById(id).addEventListener('input', calcMakeup);
  }
  document.getElementById('useSelectedDayCalc').addEventListener('click', () => fillCalculatorFromDate(activeDate()));
  document.getElementById('calcSourceDate').addEventListener('change', e => fillCalculatorFromDate(e.target.value));
  document.getElementById('clearCalcInputs').addEventListener('click', clearCalculatorInputs);

  for (const [cId, uId] of [['calcLeaveFromClock', 'calcLeaveFromUsps'], ['calcLeaveThruClock', 'calcLeaveThruUsps']]) {
    document.getElementById(cId).addEventListener('change', () => syncTimePair(cId, uId, 'clock', updatePartialCalculator));
    document.getElementById(uId).addEventListener('change', () => syncTimePair(cId, uId, 'usps', updatePartialCalculator));
  }
  document.getElementById('calcLeaveLunchMode')?.addEventListener('change', updatePartialCalculator);
  document.getElementById('calcLeaveLunchMin')?.addEventListener('input', updatePartialCalculator);
  document.getElementById('copyPartialLeaveToEntry').addEventListener('click', () => {
    const from = pairValue('calcLeaveFromClock', 'calcLeaveFromUsps');
    const thru = pairValue('calcLeaveThruClock', 'calcLeaveThruUsps');
    if (!from || !thru) return showToast('Enter valid From and Thru times first.', 'warn');
    const d = activeDate();
    switchView('leave');
    switchLeaveTab('request');
    setLeaveDurationMode('partial');
    document.getElementById('leaveFromClock').value = formatClock(from);
    document.getElementById('leaveFromUsps').value = formatUspsFromClock(from);
    document.getElementById('leaveThruClock').value = formatClock(thru);
    document.getElementById('leaveThruUsps').value = formatUspsFromClock(thru);
    document.getElementById('leaveLunchMode').value = document.getElementById('calcLeaveLunchMode').value;
    document.getElementById('leaveLunchMinutes').value = document.getElementById('calcLeaveLunchMin').value;
    document.getElementById('leaveStart').value = d;
    document.getElementById('leaveEnd').value = d;
    updatePartialStatus();
    syncOfficialLeaveCode(false);
    showToast('Interval & lunch setting copied to Leave & 3971.', 'good');
  });

  // Calendar
  document.getElementById('prevMonth').addEventListener('click', () => { calendarCursor.setMonth(calendarCursor.getMonth() - 1); renderCalendar(); });
  document.getElementById('nextMonth').addEventListener('click', () => { calendarCursor.setMonth(calendarCursor.getMonth() + 1); renderCalendar(); });
  document.getElementById('calTodayBtn')?.addEventListener('click', () => {
    calendarCursor = parseDate(todayIso());
    renderCalendar();
  });
  document.getElementById('calendarMonthPicker')?.addEventListener('change', e => {
    const v = String(e.target.value || '');
    const m = v.match(/^(\d{4})-(\d{2})$/);
    if (m) {
      calendarCursor = new Date(Number(m[1]), Number(m[2]) - 1, 1, 12);
      renderCalendar();
    }
  });
  document.getElementById('calendarCarrierGlance')?.addEventListener('click', e => {
    const jump = e.target.closest('[data-cal-jump-iso]');
    if (!jump) return;
    const iso = jump.getAttribute('data-cal-jump-iso');
    if (iso) {
      calendarCursor = parseDate(iso);
      renderCalendar();
    }
  });
  document.getElementById('closeDayDialog').addEventListener('click', () => document.getElementById('dayDialog').close());
  document.getElementById('dayDialog').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });

  // Timeline
  document.getElementById('timelineDate').addEventListener('change', e => setActiveDate(e.target.value));
  document.getElementById('timelineDateStrip').addEventListener('click', e => {
    const btn = e.target.closest('[data-date]');
    if (btn) setActiveDate(btn.dataset.date);
  });
  const entryTimeEl = document.getElementById('entryTime');
  const entryTimeUspsEl = document.getElementById('entryTimeUsps');
  if (entryTimeEl) {
    const lockManualClock = () => {
      entryTimeEl.classList.remove('field-error');
      entryTimeUspsEl?.classList.remove('field-error');
      entryTimeLastSource = 'clock';
      if (!entryTimeLockedManual) {
        entryTimeLockedManual = true;
        updateEntryTimeLabel();
      }
    };
    const syncClockToUsps = () => {
      lockManualClock();
      const val = entryTimeEl.value.trim();
      if (val && entryTimeUspsEl) {
        const u = formatUspsFromClock(val);
        if (u) entryTimeUspsEl.value = u;
      }
    };
    entryTimeEl.addEventListener('pointerdown', lockManualClock);
    entryTimeEl.addEventListener('mousedown', lockManualClock);
    entryTimeEl.addEventListener('focus', lockManualClock);
    entryTimeEl.addEventListener('keydown', lockManualClock);
    entryTimeEl.addEventListener('input', syncClockToUsps);
    entryTimeEl.addEventListener('change', syncClockToUsps);
    document.getElementById('entryTimePickerBtn')?.addEventListener('click', () => {
      lockManualClock();
      entryTimeEl.focus();
      if (typeof entryTimeEl.showPicker === 'function') {
        try { entryTimeEl.showPicker(); } catch (_) {}
      }
    });
  }
  if (entryTimeUspsEl) {
    let pendingUspsSelect = false;
    const lockManualUsps = () => {
      entryTimeUspsEl.classList.remove('field-error');
      entryTimeEl?.classList.remove('field-error');
      entryTimeLastSource = 'usps';
      if (!entryTimeLockedManual) {
        entryTimeLockedManual = true;
        updateEntryTimeLabel();
      }
    };
    entryTimeUspsEl.addEventListener('focus', () => {
      const wasLive = !entryTimeLockedManual;
      lockManualUsps();
      if (wasLive) {
        pendingUspsSelect = true;
        entryTimeUspsEl.select();
      }
    });
    entryTimeUspsEl.addEventListener('mouseup', e => {
      if (pendingUspsSelect) {
        pendingUspsSelect = false;
        e.preventDefault();
        entryTimeUspsEl.select();
      }
    });
    entryTimeUspsEl.addEventListener('input', () => {
      pendingUspsSelect = false;
      lockManualUsps();
      const raw = entryTimeUspsEl.value.trim();
      const canonical = uspsToClock(raw);
      if (canonical && entryTimeEl) {
        entryTimeEl.value = canonical.slice(0, 5);
      }
    });
    entryTimeUspsEl.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); entryTimeUspsEl.blur(); }
    });
    entryTimeUspsEl.addEventListener('blur', () => {
      const raw = entryTimeUspsEl.value.trim();
      if (!raw && !entryTimeEl?.value.trim()) {
        refreshLiveEntryTime(true);
        return;
      }
      if (!raw && entryTimeEl?.value.trim()) {
        entryTimeLastSource = 'clock';
        entryTimeUspsEl.value = formatUspsFromClock(entryTimeEl.value);
        return;
      }
      const canonical = uspsToClock(raw);
      if (canonical) {
        entryTimeUspsEl.classList.remove('field-error');
        entryTimeUspsEl.value = formatUspsFromClock(canonical);
        if (entryTimeEl) entryTimeEl.value = canonical.slice(0, 5);
      } else {
        entryTimeUspsEl.classList.add('field-error');
        showToast('Enter USPS hundredths like 05.00 or 13.50 (or tap Now).', 'bad');
      }
    });
  }
  document.getElementById('entryTimeNowBtn')?.addEventListener('click', () => {
    refreshLiveEntryTime(true);
    showToast('Entry time set to live current time.', 'info', 1600);
  });
  document.getElementById('entryImages').addEventListener('change', e => {
    const count = e.target.files?.length || 0;
    document.getElementById('entryImagesLabel').textContent = count ? `${count} photo(s) selected.` : 'Images are compressed locally before storage.';
  });
  document.getElementById('recordVoiceBtn')?.addEventListener('click', toggleVoiceMemoRecording);
  if (window.SpeechRecognition || window.webkitSpeechRecognition) {
    document.getElementById('dictateTextBtn')?.classList.remove('hidden');
    document.getElementById('dictateTextBtn')?.addEventListener('click', toggleSpeechDictation);
  }
  document.getElementById('pendingAudioMemosList')?.addEventListener('click', e => {
    const rm = e.target.closest('[data-remove-pending-audio]');
    if (!rm) return;
    pendingAudioMemos.splice(Number(rm.getAttribute('data-remove-pending-audio')), 1);
    renderPendingAudioMemos();
  });
  document.getElementById('addEntry').addEventListener('click', addTimelineEntry);
  document.getElementById('timeline').addEventListener('click', e => {
    const del = e.target.closest('[data-del-entry]');
    if (del && confirm('Delete this timeline entry?')) {
      state.entries = state.entries.filter(x => x.id !== del.dataset.delEntry);
      queueSave(); renderTimeline(activeDate()); renderCalendar();
    }
    const openImg = e.target.closest('[data-open-img]');
    if (openImg) {
      const [eId, idx] = openImg.dataset.openImg.split(':');
      openTimelineImage(eId, Number(idx));
    }
    const dlAud = e.target.closest('[data-dl-audio]');
    if (dlAud) {
      const [eId, idx] = dlAud.dataset.dlAudio.split(':');
      const entry = state.entries.find(x => x.id === eId);
      const memo = entry?.audioMemos?.[Number(idx)];
      if (memo?.dataUrl) {
        const ext = memo.mime.includes('mp4') ? 'm4a' : memo.mime.includes('ogg') ? 'ogg' : 'webm';
        downloadBytes(`tourclicks-voice-${entry.date}-${Number(idx) + 1}.${ext}`, dataUrlToUint8Array(memo.dataUrl), memo.mime);
      }
    }
  });
  document.getElementById('exportDay').addEventListener('click', () => {
    const date = activeDate();
    downloadText(`tourclicks-${date}.json`, JSON.stringify({
      day: getDay(date),
      entries: state.entries.filter(e => e.date === date),
      leave: state.leaves.filter(l => l.date === date)
    }, null, 2), 'application/json');
    showToast(`Exported ${date} JSON.`, 'good');
  });

  // Image Viewer Modal
  document.getElementById('closeImageDialog').addEventListener('click', () => document.getElementById('imageDialog').close());
  document.getElementById('saveImageButton').addEventListener('click', async () => {
    if (!activeTimelineImage) return;
    const bytes = dataUrlToUint8Array(activeTimelineImage.img.data);
    const name = `tourclicks-${activeTimelineImage.entry.date}-${activeTimelineImage.index + 1}.jpg`;
    await downloadBytes(name, bytes, 'image/jpeg');
    document.getElementById('imageActionStatus').textContent = 'Downloaded.';
  });
  document.getElementById('shareImageButton').addEventListener('click', async () => {
    if (!activeTimelineImage) return;
    const bytes = dataUrlToUint8Array(activeTimelineImage.img.data);
    const name = `tourclicks-${activeTimelineImage.entry.date}-${activeTimelineImage.index + 1}.jpg`;
    const res = await shareOrDownloadFile(name, bytes, 'image/jpeg', 'TourClicks Photo');
    document.getElementById('imageActionStatus').textContent = res.ok ? `Image ${res.method}.` : '';
  });

  // Leave, FMLA, Holidays & PS Form 3971
  document.getElementById('leaveCharge').addEventListener('change', () => syncOfficialLeaveCode(true));
  document.getElementById('leaveReason').addEventListener('change', () => syncOfficialLeaveCode(true));
  document.getElementById('leaveProtection').addEventListener('change', () => {
    syncLeaveCaseVisibility();
    syncOfficialLeaveCode(true);
  });
  document.getElementById('leaveCode')?.addEventListener('input', e => {
    if (e.target.value.trim()) {
      e.target.dataset.userEdited = '1';
      syncOfficialLeaveCode(false);
    } else {
      delete e.target.dataset.userEdited;
      syncOfficialLeaveCode(false);
    }
  });
  for (const id of ['leaveStart', 'leaveEnd', 'leaveDailyHours', 'markOffUnavailable']) {
    document.getElementById(id).addEventListener('change', () => {
      if (id === 'leaveStart') {
        const sVal = document.getElementById('leaveStart').value;
        syncLeaveLunchBaselineForDate(sVal);
        if (document.getElementById('leaveModePartialBtn')?.classList.contains('active')) {
          document.getElementById('leaveEnd').value = sVal;
        }
      }
      leavePreviewBuilt = false;
      document.getElementById('leavePreview').innerHTML = '';
      updatePartialStatus();
      syncOfficialLeaveCode(false);
    });
  }
  document.getElementById('leaveLunchMode')?.addEventListener('change', () => {
    leavePreviewBuilt = false;
    document.getElementById('leavePreview').innerHTML = '';
    updatePartialStatus();
    syncOfficialLeaveCode(false);
  });
  document.getElementById('leaveLunchMinutes')?.addEventListener('input', e => {
    e.target.dataset.userEdited = '1';
    leavePreviewBuilt = false;
    document.getElementById('leavePreview').innerHTML = '';
    updatePartialStatus();
    syncOfficialLeaveCode(false);
  });
  document.getElementById('leaveManualHours')?.addEventListener('input', () => {
    leavePreviewBuilt = false;
    document.getElementById('leavePreview').innerHTML = '';
    updatePartialStatus();
    syncOfficialLeaveCode(false);
  });
  syncLeaveLunchBaselineForDate(today);
  syncOfficialLeaveCode(true);
  for (const [cId, uId] of [['leaveFromClock', 'leaveFromUsps'], ['leaveThruClock', 'leaveThruUsps']]) {
    document.getElementById(cId).addEventListener('change', () => {
      leavePreviewBuilt = false;
      syncTimePair(cId, uId, 'clock', () => {
        updatePartialStatus();
        syncOfficialLeaveCode(false);
      });
    });
    document.getElementById(uId).addEventListener('change', () => {
      leavePreviewBuilt = false;
      syncTimePair(cId, uId, 'usps', () => {
        updatePartialStatus();
        syncOfficialLeaveCode(false);
      });
    });
  }
  document.getElementById('previewLeave').addEventListener('click', buildLeavePreview);
  document.getElementById('addLeave').addEventListener('click', saveLeaveRequest);

  document.getElementById('ps3971Panel').addEventListener('click', e => {
    const btn = e.target.closest('[data-generate-3971]');
    if (btn) open3971Preview(btn.getAttribute('data-generate-3971'));
  });
  for (const revId of ['p3971RevBegin', 'p3971RevLunchOut', 'p3971RevLunchIn', 'p3971RevEnd']) {
    document.getElementById(revId)?.addEventListener('change', () => {
      recalc3971RevisedTotal();
      refresh3971LiveCanvas();
    });
  }
  document.getElementById('ps3971Dialog').addEventListener('input', refresh3971LiveCanvas);
  document.getElementById('ps3971Dialog').addEventListener('change', refresh3971LiveCanvas);
  document.getElementById('close3971Dialog').addEventListener('click', () => document.getElementById('ps3971Dialog').close());
  document.getElementById('cancel3971').addEventListener('click', () => document.getElementById('ps3971Dialog').close());
  document.getElementById('save3971Pdf').addEventListener('click', () => export3971Pdf('download'));
  document.getElementById('share3971Pdf').addEventListener('click', () => export3971Pdf('share'));

  // Fillable Official PS Form 1260 Modal Events
  document.getElementById('p1260RowsBody')?.addEventListener('input', e => {
    const tr = e.target.closest('tr[data-1260-idx]');
    if (!tr) return;
    const idx = Number(tr.getAttribute('data-1260-idx'));
    const field = e.target.getAttribute('data-1260-field');
    if (!ps1260RowsState[idx] || !field) return;
    ps1260RowsState[idx][field] = e.target.value.trim();
    refresh1260LiveCanvas();
  });
  document.getElementById('p1260RowsBody')?.addEventListener('change', e => {
    const tr = e.target.closest('tr[data-1260-idx]');
    if (!tr) return;
    const idx = Number(tr.getAttribute('data-1260-idx'));
    const field = e.target.getAttribute('data-1260-field');
    if (!ps1260RowsState[idx] || !field) return;
    const val = e.target.value.trim();
    ps1260RowsState[idx][field] = val;
    if (field === 'clockTime') {
      const parsed = parseClockText(val);
      if (parsed) {
        ps1260RowsState[idx].clockTime = formatClockShort(parsed);
        ps1260RowsState[idx].uspsTime = formatUspsFromClock(parsed);
        render1260RowsTable();
      }
    } else if (field === 'uspsTime') {
      const parsed = uspsToClock(val);
      if (parsed) {
        ps1260RowsState[idx].clockTime = formatClockShort(parsed);
        ps1260RowsState[idx].uspsTime = formatUspsFromClock(parsed);
        render1260RowsTable();
      }
    }
    recalc1260TotalsFromRows();
    refresh1260LiveCanvas();
  });
  document.getElementById('p1260AddMvRow')?.addEventListener('click', () => {
    if (ps1260RowsState.length >= 6) return showToast('Official PS Form 1260 fits up to 6 transaction rows.', 'warn');
    const p = state.settings.profile || {};
    const s1260 = state.settings.ps1260 || {};
    ps1260RowsState.push({
      dayIndicator: '',
      mmdd: mmddFromIso(active1260Date || activeDate()),
      ringType: 'MV',
      opnLu: s1260.operationNo || p.financeNumber || '',
      routeNo: document.getElementById('p1260Route')?.value.trim().slice(0, 5) || '',
      clockTime: '',
      uspsTime: ''
    });
    render1260RowsTable();
    refresh1260LiveCanvas();
  });
  document.getElementById('p1260ResetFromDay')?.addEventListener('click', () => {
    ps1260RowsState = buildDefault1260Rows(active1260Date || activeDate());
    render1260RowsTable();
    recalc1260TotalsFromRows();
    refresh1260LiveCanvas();
    showToast('Reset 1260 rows from saved day.', 'info');
  });
  document.getElementById('ps1260Dialog')?.addEventListener('input', refresh1260LiveCanvas);
  document.getElementById('ps1260Dialog')?.addEventListener('change', refresh1260LiveCanvas);
  document.getElementById('close1260Dialog')?.addEventListener('click', () => document.getElementById('ps1260Dialog').close());
  document.getElementById('cancel1260')?.addEventListener('click', () => document.getElementById('ps1260Dialog').close());
  document.getElementById('save1260Pdf')?.addEventListener('click', () => export1260Pdf('download'));
  document.getElementById('share1260Pdf')?.addEventListener('click', () => export1260Pdf('share'));

  document.getElementById('cancelEditLeave')?.addEventListener('click', () => {
    resetLeaveEditMode();
    document.getElementById('leaveNote').value = '';
    setLeaveDurationMode('full');
    leavePreviewBuilt = false;
    document.getElementById('leavePreview').innerHTML = '';
    showToast('Edit canceled.', 'info');
  });

  document.getElementById('cancelEditCase')?.addEventListener('click', () => {
    resetCaseEditMode();
    for (const id of ['caseName', 'caseExpiry', 'caseReference', 'caseDetails']) document.getElementById(id).value = '';
    document.getElementById('caseReminder').value = 30;
    showToast('Edit canceled.', 'info');
  });

  document.getElementById('cancelEditHoliday')?.addEventListener('click', () => {
    resetHolidayEditMode();
    for (const id of ['holidayActual', 'holidayObserved', 'holidayName', 'holidayVolunteeredAt', 'holidaySchedulePostedAt', 'holidayNotifiedAt', 'holidayAssignmentNotes', 'holidayPaidOffHours']) {
      const el = document.getElementById(id);
      if (el) el.value = '';
    }
    document.getElementById('holidayAssignmentStatus').value = 'not-reviewed';
    showToast('Edit canceled.', 'info');
  });

  document.getElementById('addCase').addEventListener('click', () => {
    const name = document.getElementById('caseName').value.trim();
    const expiry = document.getElementById('caseExpiry').value;
    if (!name || !expiry) return showToast('Enter a case label and expiration date.', 'warn');
    const payload = {
      name,
      type: document.getElementById('caseType').value,
      expiry,
      reminder: Number(document.getElementById('caseReminder').value || 30),
      reference: document.getElementById('caseReference').value.trim(),
      details: document.getElementById('caseDetails').value.trim()
    };
    const existing = editingCaseId ? state.fmlaCases.find(x => x.id === editingCaseId) : null;
    if (existing) {
      Object.assign(existing, payload);
    } else {
      state.fmlaCases.push({ id: uid(), ...payload });
    }
    resetCaseEditMode();
    for (const id of ['caseName', 'caseExpiry', 'caseReference', 'caseDetails']) document.getElementById(id).value = '';
    document.getElementById('caseReminder').value = 30;
    queueSave(); renderLeave(); renderCalendar(); renderAlerts();
    showToast(existing ? 'FMLA case updated.' : 'FMLA case saved.', 'good');
  });

  document.getElementById('holidayActual').addEventListener('change', e => {
    const val = e.target.value;
    if (!val) return;
    document.getElementById('holidayObserved').value = designatedDateForHoliday(val);
    const nameEl = document.getElementById('holidayName');
    if (nameEl && !nameEl.value.trim()) {
      const yr = parseDate(val).getFullYear();
      const builtIn = uspsHolidays(yr).find(h => h.actual === val);
      if (builtIn) nameEl.value = builtIn.name;
    }
  });
  document.getElementById('holidayExchange')?.addEventListener('change', e => {
    if (e.target.value === 'yes') {
      document.getElementById('holidayWorked').value = 'yes';
    }
  });
  document.getElementById('addHoliday').addEventListener('click', () => {
    const actual = document.getElementById('holidayActual').value;
    const observed = document.getElementById('holidayObserved').value;
    const name = document.getElementById('holidayName').value.trim();
    if (!actual || !observed || !name) return showToast('Enter holiday name, actual date, and designated date.', 'warn');
    const exchange = document.getElementById('holidayExchange').value === 'yes';
    const worked = exchange || document.getElementById('holidayWorked').value === 'yes';
    const paidOffRaw = document.getElementById('holidayPaidOffHours')?.value;
    const holidayLeaveHours = paidOffRaw != null && String(paidOffRaw).trim() !== '' ? Math.max(0, Number(paidOffRaw)) : null;

    const existing = (editingHolidayId && state.holidays.find(h => h.id === editingHolidayId)) || state.holidays.find(h => h.actual === actual);
    const payload = {
      actual, observed, name,
      worked,
      exchange,
      credit: Number(document.getElementById('holidayCredit').value || 0),
      holidayLeaveHours,
      code: document.getElementById('holidayCode').value.trim() || (state.settings?.holidayPolicy?.defaultExchangeCode || '28'),
      assignmentStatus: document.getElementById('holidayAssignmentStatus').value,
      volunteeredAt: document.getElementById('holidayVolunteeredAt').value,
      schedulePostedAt: document.getElementById('holidaySchedulePostedAt').value,
      notifiedAt: document.getElementById('holidayNotifiedAt').value,
      assignmentNotes: document.getElementById('holidayAssignmentNotes').value.trim()
    };
    if (existing) {
      Object.assign(existing, payload);
    } else {
      state.holidays.push({ id: uid(), ...payload });
    }
    resetHolidayEditMode();
    if (!exchange) {
      state.leaves = state.leaves.filter(l => !(l.date === observed && leaveCharge(l) === 'holiday'));
    }
    for (const id of ['holidayVolunteeredAt', 'holidaySchedulePostedAt', 'holidayNotifiedAt', 'holidayAssignmentNotes', 'holidayPaidOffHours']) {
      const el = document.getElementById(id);
      if (el) el.value = '';
    }
    document.getElementById('holidayAssignmentStatus').value = 'not-reviewed';
    queueSave(); renderLeave(); renderCalendar(); renderToday();
    showToast(existing ? 'Holiday record updated.' : 'Holiday record saved.', 'good');
  });

  document.getElementById('leave').addEventListener('click', e => {
    if (e.target.closest('#toggleEpayrollSyncBtn') || e.target.closest('[data-open-epayroll-sync]')) {
      const drawer = document.getElementById('epayrollSyncDrawer');
      if (drawer?.classList.contains('hidden')) openEpayrollSyncDrawer();
      else drawer?.classList.add('hidden');
      return;
    }
    if (e.target.closest('#closeEpayrollSyncBtn')) {
      document.getElementById('epayrollSyncDrawer')?.classList.add('hidden');
      return;
    }
    const syncDateChip = e.target.closest('[data-sync-date-preset]');
    if (syncDateChip) {
      const p = syncDateChip.dataset.syncDatePreset;
      const curPp = payPeriodFor(todayIso());
      const dt = p === 'this-pp' ? curPp.periodEnd : p === 'today' ? todayIso() : defaultLastEndedPpFriday();
      document.getElementById('syncEpayrollDate').value = dt;
      return;
    }
    if (e.target.closest('#runEpayrollCheckBtn')) {
      runEpayrollDiscrepancyCheck();
      return;
    }
    if (e.target.closest('#quickApplyEpayrollSyncBtn') || e.target.closest('[data-sync-confirm-fresh]')) {
      commitEpayrollSyncFromDrawer('Synced & anchored to ePayroll stub');
      return;
    }
    if (e.target.closest('[data-sync-flag-dispute]')) {
      flagEpayrollDisputeToTimeline();
      return;
    }
    const fillSuspect = e.target.closest('[data-fill-suspect-date]');
    if (fillSuspect) {
      const dt = fillSuspect.dataset.fillSuspectDate;
      const hrs = Number(fillSuspect.dataset.fillSuspectHours || 8);
      document.getElementById('epayrollSyncDrawer')?.classList.add('hidden');
      switchLeaveTab('request');
      setLeaveDurationMode('full');
      document.getElementById('leaveStart').value = dt;
      document.getElementById('leaveEnd').value = dt;
      document.getElementById('leaveDailyHours').value = hrs;
      buildLeavePreview();
      document.getElementById('leaveStart')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      showToast(`Loaded ${dt} into Leave Request — choose leave type & tap Save.`, 'info');
      return;
    }
    const confirmRoll = e.target.closest('[data-confirm-ly-rollover]');
    if (confirmRoll) {
      const yr = Number(confirmRoll.dataset.confirmLyRollover);
      state.settings.leavePolicy = { ...(state.settings.leavePolicy || LEAVE_POLICY_DEFAULTS), confirmedRolloverYear: yr };
      const cur = computeLeaveSummary(todayIso());
      applyEpayrollCheckpoint({
        asOfDate: cur.leaveYear.start,
        availableAl: cur.alAvailable,
        currentSl: cur.slBalance,
        availableWwl: cur.wwlAvailable,
        lwopYtd: 0,
        note: `Confirmed ${yr} USPS Leave Year automatic rollover`
      });
      queueSave();
      renderLeave();
      renderSettings();
      showToast(`Confirmed ${yr} USPS Leave Year rollover balances.`, 'good');
      return;
    }
    const openHol = e.target.closest('[data-open-holiday-date]');
    if (openHol) {
      setActiveDate(openHol.dataset.openHolidayDate, 'today');
      return;
    }
    const gen3971Hol = e.target.closest('[data-3971-holiday]');
    if (gen3971Hol) {
      openOrCreateHolidayExchange3971(gen3971Hol.getAttribute('data-3971-holiday'));
      return;
    }
    const ec = e.target.closest('[data-edit-case]');
    if (ec) {
      loadCaseForEdit(ec.dataset.editCase);
      return;
    }
    const el = e.target.closest('[data-edit-leave]');
    if (el) {
      loadLeaveForEdit(el.dataset.editLeave);
      return;
    }
    const eh = e.target.closest('[data-edit-holiday]');
    if (eh) {
      loadHolidayForEdit(eh.dataset.editHoliday);
      return;
    }
    const dc = e.target.closest('[data-del-case]');
    if (dc && confirm('Delete this FMLA case?')) {
      if (editingCaseId === dc.dataset.delCase) resetCaseEditMode();
      state.fmlaCases = state.fmlaCases.filter(x => x.id !== dc.dataset.delCase);
      queueSave(); renderLeave(); renderCalendar(); renderAlerts();
    }
    const dl = e.target.closest('[data-del-leave]');
    if (dl && confirm('Delete this leave entry?')) {
      if (editingLeaveId === dl.dataset.delLeave) resetLeaveEditMode();
      const target = state.leaves.find(x => x.id === dl.dataset.delLeave);
      state.leaves = state.leaves.filter(x => x.id !== dl.dataset.delLeave);
      if (target && leaveCharge(target) === 'holiday') {
        const hol = state.holidays.find(h => h.observed === target.date && h.exchange);
        if (hol) hol.exchange = false;
      }
      queueSave(); renderLeave(); renderCalendar(); renderToday();
    }
    const dh = e.target.closest('[data-del-holiday]');
    if (dh && confirm('Delete this holiday record?')) {
      if (editingHolidayId === dh.dataset.delHoliday) resetHolidayEditMode();
      const target = state.holidays.find(x => x.id === dh.dataset.delHoliday);
      state.holidays = state.holidays.filter(x => x.id !== dh.dataset.delHoliday);
      if (target?.observed) {
        state.leaves = state.leaves.filter(l => !(l.date === target.observed && leaveCharge(l) === 'holiday'));
      }
      queueSave(); renderLeave(); renderCalendar(); renderToday();
    }
  });

  // Reports & OCR
  document.getElementById('reportPrivacy').addEventListener('change', e => {
    state.settings.reportPrivacy = e.target.value;
    queueSave();
    renderReportProfile();
  });
  document.getElementById('buildReport').addEventListener('click', () => buildReport(true));
  document.getElementById('exportPdfBtn').addEventListener('click', () => handleReportPdf('download'));
  document.getElementById('sharePdfBtn').addEventListener('click', () => handleReportPdf('share'));
  document.getElementById('printReport').addEventListener('click', () => { buildReport(false); window.print(); });
  document.getElementById('exportCsv').addEventListener('click', exportCsv);

  document.getElementById('ocrImageInput').addEventListener('change', e => loadOcrImage(e.target.files?.[0]));
  for (const id of ['ocrCropLeft', 'ocrCropTop', 'ocrCropRight', 'ocrCropBottom']) {
    document.getElementById(id).addEventListener('input', renderOcrCanvas);
  }
  document.getElementById('ocrRotateLeft').addEventListener('click', () => { ocrRotation -= 90; renderOcrCanvas(); });
  document.getElementById('ocrRotateRight').addEventListener('click', () => { ocrRotation += 90; renderOcrCanvas(); });
  document.getElementById('runOcr').addEventListener('click', runBrowserOcr);
  document.getElementById('parseOcrText').addEventListener('click', parseOcrReviewedText);
  document.getElementById('compareOcr').addEventListener('click', compareOcrValues);
  document.getElementById('saveOcrComparison').addEventListener('click', saveReviewedComparison);
  document.getElementById('sendOcrToLeaveSyncBtn')?.addEventListener('click', () => {
    if (typeof ocrLastEpayrollBalances === 'object' && ocrLastEpayrollBalances) {
      switchView('leave');
      openEpayrollSyncDrawer(ocrLastEpayrollBalances);
    }
  });
  document.getElementById('ocrComparisonHistory').addEventListener('click', e => {
    const open = e.target.closest('[data-open-comparison]');
    if (open) openSavedComparison(open.dataset.openComparison);
    const del = e.target.closest('[data-delete-comparison]');
    if (del && confirm('Delete this saved comparison?')) {
      state.comparisons = state.comparisons.filter(c => c.id !== del.dataset.deleteComparison);
      queueSave(); renderComparisonHistory();
    }
  });

  // Settings
  document.getElementById('saveEmployeeProfile').addEventListener('click', () => {
    const p = {};
    for (const key of Object.keys(PROFILE_DEFAULTS)) {
      if (key === 'levelStep') continue;
      const id = 'profile' + key[0].toUpperCase() + key.slice(1);
      p[key] = String(document.getElementById(id)?.value || '').trim();
    }
    p.levelStep = formatProfileLevelStep(p);
    state.settings.profile = p;
    queueSave(); renderSettings(); renderReportProfile(); renderToday(); renderCalendar();
    showToast('Employee profile saved.', 'good');
  });

  document.getElementById('saveRetirementSettings')?.addEventListener('click', () => {
    const enabled = document.getElementById('setRetirementEnabled').checked;
    const targetDate = document.getElementById('setRetirementDate').value;
    if (enabled && !targetDate) {
      return showToast('Choose a target retirement or eligibility date first.', 'warn');
    }
    const rawTime = document.getElementById('setRetirementTime').value.trim();
    state.settings.retirement = {
      enabled,
      targetDate,
      targetTime: rawTime ? (parseClockText(rawTime) || '') : '',
      position: document.getElementById('setRetirementPosition').value === 'top' ? 'top' : 'bottom',
      label: document.getElementById('setRetirementLabel').value.trim() || 'Countdown to Retirement'
    };
    _retWorkdaysCache = { key: '', count: 0 };
    queueSave();
    renderSettings();
    renderRetirementCountdown(true);
    showToast(enabled ? 'Retirement countdown updated on Today.' : 'Retirement countdown hidden.', 'good');
  });

  document.getElementById('todayHolidayBanner')?.addEventListener('click', e => {
    const jump = e.target.closest('[data-hol-jump]');
    if (jump) {
      setActiveDate(jump.getAttribute('data-hol-jump'), 'today');
      return;
    }
    const electAl = e.target.closest('[data-hol-elect-al]');
    if (electAl) {
      const dt = electAl.getAttribute('data-hol-elect-al');
      setHolidayExchangeForDate(dt, true);
      showToast('Annual Leave Exchange (+AL credit) enabled for this holiday.', 'good');
      return;
    }
    const setPay = e.target.closest('[data-hol-set-pay]');
    if (setPay) {
      const dt = setPay.getAttribute('data-hol-set-pay');
      setHolidayExchangeForDate(dt, false);
      showToast('Standard Holiday Leave Pay (Code 58) selected.', 'info');
      return;
    }
    const open3971 = e.target.closest('[data-hol-open-3971]');
    if (open3971) {
      openOrCreateHolidayExchange3971(open3971.getAttribute('data-hol-open-3971'));
      return;
    }
    const editRec = e.target.closest('[data-hol-edit-record]');
    if (editRec) {
      openHolidayRecordFormForDate(editRec.getAttribute('data-hol-edit-record'));
    }
  });
  document.getElementById('todayHolidayBanner')?.addEventListener('change', e => {
    const sel = e.target.closest('[data-hol-off-hours]');
    if (!sel) return;
    const dt = sel.getAttribute('data-hol-off-hours');
    const val = sel.value === 'auto' ? null : Number(sel.value);
    setHolidayOffHoursForDate(dt, val);
    showToast('Updated Paid Holiday Leave (Code 58) hours for this holiday.', 'good');
  });

  document.getElementById('saveHolidayPolicy')?.addEventListener('click', () => {
    state.settings.holidayPolicy = {
      holidayLeaveMode: document.getElementById('setHolidayLeaveMode').value || 'auto',
      defaultHolidayHours: Math.max(0, Math.min(24, Number(document.getElementById('setDefaultHolidayHours').value || 8))),
      noncareerOfficeSize: document.getElementById('setNoncareerOfficeSize')?.value || 'medium',
      defaultExchangeCode: document.getElementById('setDefaultExchangeCode').value || '28',
      scheduleAwareDesignated: document.getElementById('setScheduleAwareDesignated').checked
    };
    queueSave();
    renderSettings();
    renderToday();
    renderCalendar();
    renderLeave();
    showToast('Holiday & designated holiday rules saved.', 'good');
  });

  document.getElementById('autoServiceDayToggle')?.addEventListener('change', e => {
    state.settings.autoServiceDay = e.target.checked;
    queueSave();
    renderToday();
  });
  document.getElementById('saveSchedule').addEventListener('click', () => {
    try {
      saveScheduleEditor('weekly');
      const autoSd = document.getElementById('autoServiceDayToggle');
      if (autoSd) state.settings.autoServiceDay = autoSd.checked;
      state.settings.setupComplete = true;
      queueSave(); renderSettings(); renderToday(); renderCalendar();
      showToast('Weekly schedule saved.', 'good');
    } catch (err) {
      showToast(err.message, 'bad');
    }
  });
  document.getElementById('copyMondayWeekdays').addEventListener('click', () => {
    const s = readScheduleEditorDay('weekly', 1);
    for (const i of [2, 3, 4, 5]) writeScheduleEditorDay('weekly', i, s);
    renderNsDayPills('weekly');
    showToast('Copied Monday to Tue–Fri.', 'info');
  });
  document.getElementById('copyFirstWorkdayAll').addEventListener('click', () => {
    let source = null;
    for (const i of [6, 0, 1, 2, 3, 4, 5]) {
      const s = readScheduleEditorDay('weekly', i);
      if (!s.isNonScheduled) { source = s; break; }
    }
    if (!source) return showToast('Mark at least one workday first.', 'warn');
    for (let i = 0; i < 7; i++) writeScheduleEditorDay('weekly', i, source);
    renderNsDayPills('weekly');
    showToast('Copied first workday to all 7 days.', 'info');
  });
  document.getElementById('resetWeeklySchedule').addEventListener('click', () => {
    for (let i = 0; i < 7; i++) writeScheduleEditorDay('weekly', i, defaultScheduleByWeekday[i]);
    renderNsDayPills('weekly');
    showToast('Reset editor to defaults (tap Save to apply).', 'info');
  });

  document.getElementById('setAccrualMode')?.addEventListener('change', syncAccrualSettingsVisibility);
  document.getElementById('setWwlEnabled')?.addEventListener('change', syncAccrualSettingsVisibility);
  document.getElementById('setAlCategory')?.addEventListener('change', e => {
    const cat = e.target.value;
    if (cat === '4') {
      document.getElementById('setAlRate').value = 4;
      document.getElementById('setAlBonus').value = 0;
      document.getElementById('setAdvancedAl').value = 104;
    } else if (cat === '6') {
      document.getElementById('setAlRate').value = 6;
      document.getElementById('setAlBonus').value = 4;
      document.getElementById('setAdvancedAl').value = 160;
    } else if (cat === '8') {
      document.getElementById('setAlRate').value = 8;
      document.getElementById('setAlBonus').value = 0;
      document.getElementById('setAdvancedAl').value = 208;
    }
  });

  document.getElementById('saveAccrual').addEventListener('click', () => {
    const mode = document.getElementById('setAccrualMode').value || 'career-ft';
    const cat = document.getElementById('setAlCategory').value || '6';
    if (mode !== 'noncareer') {
      if (cat === '4') { document.getElementById('setAlRate').value = 4; document.getElementById('setAlBonus').value = 0; document.getElementById('setAdvancedAl').value = mode === 'career-ft' ? 104 : 0; }
      else if (cat === '6') { document.getElementById('setAlRate').value = 6; document.getElementById('setAlBonus').value = 4; document.getElementById('setAdvancedAl').value = mode === 'career-ft' ? 160 : 0; }
      else if (cat === '8') { document.getElementById('setAlRate').value = 8; document.getElementById('setAlBonus').value = 0; document.getElementById('setAdvancedAl').value = mode === 'career-ft' ? 208 : 0; }
    } else {
      document.getElementById('setSlRate').value = 0;
    }
    for (const [k, id] of [
      ['alRate', 'setAlRate'], ['slRate', 'setSlRate'], ['alBonus', 'setAlBonus'],
      ['advancedAl', 'setAdvancedAl'], ['openingAl', 'setOpeningAl'], ['openingSl', 'setOpeningSl'],
      ['baselineAlUsed', 'setBaselineAlUsed'], ['baselineSlUsed', 'setBaselineSlUsed']
    ]) {
      state.settings[k] = Number(document.getElementById(id).value || 0);
    }
    state.settings.leavePolicy = {
      ...(state.settings.leavePolicy || LEAVE_POLICY_DEFAULTS),
      accrualMode: mode,
      alCategory: cat,
      carryoverCap: Math.max(0, Number(document.getElementById('setCarryoverCap').value || 520)),
      lcdDate: document.getElementById('setLcdDate').value || '',
      lwopBaselineYtd: Math.max(0, Number(document.getElementById('setLwopBaselineYtd').value || 0)),
      noncareerBreakDate: document.getElementById('setNoncareerBreakDate').value || '',
      noncareerReappointAdvance: Math.max(0, Number(document.getElementById('setNoncareerAdvance').value ?? 40)),
      wwlEnabled: document.getElementById('setWwlEnabled').checked,
      wwlAnnualAllotment: Math.max(0, Number(document.getElementById('setWwlAllotment').value || 104)),
      wwlBaselineUsed: Math.max(0, Number(document.getElementById('setWwlBaselineUsed').value || 0))
    };
    state.settings.balanceDate = document.getElementById('setBalanceDate').value;
    state.settings.leaveYearStart = document.getElementById('setLeaveYearStart').value;
    state.settings.leaveYearEnd = document.getElementById('setLeaveYearEnd').value;
    queueSave(); renderLeave(); renderSettings();
    showToast('Leave accrual, rollover & Wounded Warrior rules saved.', 'good');
  });

  document.getElementById('save3971Defaults').addEventListener('click', () => {
    state.settings.ps3971 = {
      payLocation: document.getElementById('ps3971PayLocation').value.trim(),
      daCode: document.getElementById('ps3971DaCode').value.trim(),
      contact: document.getElementById('ps3971Contact').value.trim(),
      doNotCall: document.getElementById('ps3971DoNotCall').checked
    };
    queueSave();
    showToast('PS Form 3971 defaults saved.', 'good');
  });

  document.getElementById('savePremiumSettings').addEventListener('click', () => {
    const start = document.getElementById('penaltyExclusionStart').value;
    const end = document.getElementById('penaltyExclusionEnd').value;
    if ((start && !end) || (!start && end) || start > end) {
      return showToast('Enter both exclusion dates in order, or leave both blank.', 'bad');
    }
    state.settings.penaltyExclusionStart = start;
    state.settings.penaltyExclusionEnd = end;
    queueSave(); renderToday(); renderSettings();
    showToast('Premium settings saved.', 'good');
  });

  document.getElementById('addAnchor').addEventListener('click', () => {
    const a = {
      year: Number(document.getElementById('anchorYear').value),
      pp: Number(document.getElementById('anchorPp').value),
      start: document.getElementById('anchorDate').value,
      count: Number(document.getElementById('anchorCount').value)
    };
    if (!a.year || !a.pp || !a.start) return showToast('Complete all pay-period anchor fields.', 'warn');
    state.settings.payAnchors = state.settings.payAnchors.filter(x => !(x.year === a.year && x.pp === a.pp));
    state.settings.payAnchors.push(a);
    queueSave(); renderSettings(); renderToday(); renderCalendar();
    showToast('Pay-period anchor saved.', 'good');
  });
  document.getElementById('anchorList').addEventListener('click', e => {
    const del = e.target.closest('[data-del-anchor]');
    if (!del) return;
    if (state.settings.payAnchors.length <= 1) return showToast('At least one pay-period anchor is required.', 'warn');
    const [yr, pp] = del.dataset.delAnchor.split(':').map(Number);
    state.settings.payAnchors = state.settings.payAnchors.filter(x => !(x.year === yr && x.pp === pp));
    queueSave(); renderSettings(); renderToday(); renderCalendar();
  });

  document.getElementById('setBackupIncludeAudio')?.addEventListener('change', e => {
    state.settings.backupIncludeAudio = e.target.checked;
    queueSave();
  });
  document.getElementById('exportBackup').addEventListener('click', () => exportBackupJson('download'));
  document.getElementById('shareBackupBtn').addEventListener('click', () => exportBackupJson('share'));
  document.getElementById('importBackup').addEventListener('change', async e => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const incoming = JSON.parse(await f.text());
      if (!incoming.settings) throw new Error('Invalid backup JSON');
      state = incoming;
      mergeDefaults();
      await saveState();
      renderAll();
      showToast('Backup imported successfully!', 'good');
      openTermsGateIfNeeded();
    } catch (err) {
      showToast('Could not import that backup file.', 'bad');
    } finally {
      e.target.value = '';
    }
  });
  document.getElementById('rerunSetup').addEventListener('click', () => openSetupWizard(true));
  document.getElementById('clearData').addEventListener('click', async () => {
    if (confirm('Erase every TourClicks record and attachment from this browser?')) {
      state = structuredClone(DEFAULT_STATE);
      await saveState();
      renderAll();
      openSetupWizard(true);
      showToast('All local data erased.', 'warn');
    }
  });

  // Craft / Carrier Profile, Quick-Logs & Flexible Guard Events
  document.getElementById('setupCraftRole')?.addEventListener('change', e => {
    syncSetupCarrierFields();
    if (isCarrierRole(e.target.value)) {
      applyTourSchedulePreset('setup', 'carrier');
    }
  });
  document.getElementById('setCraftRole')?.addEventListener('change', () => {
    syncCraftRoleSettingsUi();
    saveCraftProfileFromSettings(true);
  });
  for (const id of ['setScheduleMode', 'setSdoAnchorDate', 'setSdoColor', 'setCcaStartDate', 'setLimitIncludeLunch', 'setAutoLunchCarrier']) {
    document.getElementById(id)?.addEventListener('change', () => {
      syncCraftRoleSettingsUi();
      saveCraftProfileFromSettings(false);
    });
  }
  document.getElementById('saveCraftRoleBtn')?.addEventListener('click', () => saveCraftProfileFromSettings(true));

  const openCraftSettingsPanel = () => {
    switchView('settings');
    switchSettingsTab('setup');
    const panel = document.getElementById('craftRoleSettingsPanel');
    if (panel) {
      panel.open = true;
      panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  document.getElementById('carrierTodayHub')?.addEventListener('click', e => {
    const openLog = e.target.closest('[data-open-carrier-log]');
    if (openLog) {
      openCarrierLogModal(openLog.getAttribute('data-open-carrier-log'));
      return;
    }
    const viewPhoto = e.target.closest('[data-view-clog-photo]');
    if (viewPhoto) {
      openCarrierLogPhotoViewer(viewPhoto.getAttribute('data-view-clog-photo'));
      return;
    }
    const editLog = e.target.closest('[data-edit-carrier-log]');
    if (editLog) {
      openCarrierLogModal('form_3996', editLog.getAttribute('data-edit-carrier-log'));
      return;
    }
    const delLog = e.target.closest('[data-del-carrier-log]');
    if (delLog) {
      const id = delLog.getAttribute('data-del-carrier-log');
      state.carrierLogs = (state.carrierLogs || []).filter(x => x.id !== id);
      queueSave();
      renderToday();
      renderCalendar();
      showToast('Carrier log removed.', 'info');
      return;
    }
    if (e.target.closest('[data-carrier-toggle-route-edit]')) {
      carrierRouteEditorOpen = !carrierRouteEditorOpen;
      renderCarrierTodayHub(activeDate(), getDay(activeDate()));
      document.querySelector('#inlineRouteOverrideInput')?.focus();
      return;
    }
    if (e.target.closest('[data-carrier-cancel-route]')) {
      carrierRouteEditorOpen = false;
      renderCarrierTodayHub(activeDate(), getDay(activeDate()));
      return;
    }
    const quickPick = e.target.closest('[data-quick-route-pick]');
    if (quickPick) {
      setManualRouteOverrideForDate(activeDate(), quickPick.getAttribute('data-quick-route-pick'));
      showToast(`Route overridden for ${activeDate()}.`, 'good');
      return;
    }
    if (e.target.closest('[data-carrier-save-route]')) {
      const val = document.querySelector('#inlineRouteOverrideInput')?.value || '';
      setManualRouteOverrideForDate(activeDate(), val);
      showToast(val.trim() ? `Assigned Route ${val.trim()} for ${activeDate()}.` : 'Cleared route override.', 'good');
      return;
    }
    if (e.target.closest('[data-carrier-clear-route]')) {
      setManualRouteOverrideForDate(activeDate(), '');
      showToast('Reset to default assigned route.', 'info');
      return;
    }
    if (e.target.closest('[data-toggle-no-lunch-093]')) {
      const d = getDay(activeDate());
      d.noLunch093 = !d.noLunch093;
      queueSave();
      renderToday();
      renderCalendar();
      showToast(
        d.noLunch093
          ? 'Code 093 No-Lunch enabled — 30m auto-lunch deduction disabled for this day.'
          : 'Auto-30m lunch (ELM 432.33) restored for this day.',
        'info'
      );
      return;
    }
    if (e.target.closest('[data-open-craft-settings]')) {
      openCraftSettingsPanel();
    }
  });

  document.getElementById('flexCarrierGuardCard')?.addEventListener('click', e => {
    if (e.target.closest('[data-open-schedule-proof]')) {
      openScheduleProofModal(activeDate());
      return;
    }
    const viewImg = e.target.closest('[data-view-proof-img]');
    if (viewImg) {
      openScheduleProofViewer(viewImg.getAttribute('data-view-proof-img'));
      return;
    }
    const delProof = e.target.closest('[data-del-proof]');
    if (delProof) {
      const id = delProof.getAttribute('data-del-proof');
      state.scheduleProofs = (state.scheduleProofs || []).filter(p => p.id !== id);
      queueSave();
      renderToday();
      renderCalendar();
      showToast('Schedule proof deleted.', 'info');
      return;
    }
    const advTerm = e.target.closest('[data-advance-cca-term]');
    if (advTerm) {
      const nextDate = advTerm.getAttribute('data-advance-cca-term');
      applyCraftProfileSideEffects({
        ...(state.settings.userProfile || USER_PROFILE_DEFAULTS),
        ccaStartDate: nextDate
      });
      queueSave();
      renderAll();
      showToast(`Updated CCA 360-day start date to ${nextDate}.`, 'good');
      return;
    }
    if (e.target.closest('[data-toggle-no-lunch-093]')) {
      const d = getDay(activeDate());
      d.noLunch093 = !d.noLunch093;
      queueSave();
      renderToday();
      renderCalendar();
      showToast(
        d.noLunch093
          ? 'Code 093 No-Lunch enabled — 30m auto-lunch deduction disabled for this day.'
          : 'Auto-30m lunch (ELM 432.33) restored for this day.',
        'info'
      );
      return;
    }
    if (e.target.closest('[data-open-craft-settings]')) {
      openCraftSettingsPanel();
    }
  });

  document.getElementById('carrierLogDialog')?.addEventListener('click', e => {
    if (e.target === e.currentTarget) e.currentTarget.close();
    const minBtn = e.target.closest('[data-min-val]');
    if (minBtn) {
      const bar = minBtn.closest('[data-clog-min-target]');
      const targetId = bar?.getAttribute('data-clog-min-target');
      const inp = targetId ? document.getElementById(targetId) : null;
      if (inp) inp.value = minBtn.getAttribute('data-min-val');
    }
  });
  document.getElementById('closeCarrierLogDialog')?.addEventListener('click', () => document.getElementById('carrierLogDialog').close());
  document.getElementById('cancelCarrierLogBtn')?.addEventListener('click', () => document.getElementById('carrierLogDialog').close());
  document.getElementById('saveCarrierLogBtn')?.addEventListener('click', saveCarrierLogFromModal);
  document.getElementById('clogPhotoInput')?.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      pendingCarrierLogPhoto = await compressImage(file);
      document.getElementById('clogPhotoLabel').textContent = `Attached: ${file.name}`;
      const prev = document.getElementById('clogPhotoPreview');
      if (prev) { prev.src = pendingCarrierLogPhoto.data; prev.classList.remove('hidden'); }
      document.getElementById('clogPhotoClearBtn')?.classList.remove('hidden');
    } catch (err) {
      showToast(err.message || 'Could not process form photo.', 'bad');
    }
  });
  document.getElementById('clogPhotoClearBtn')?.addEventListener('click', () => {
    pendingCarrierLogPhoto = null;
    const inp = document.getElementById('clogPhotoInput');
    if (inp) inp.value = '';
    const prev = document.getElementById('clogPhotoPreview');
    if (prev) { prev.src = ''; prev.classList.add('hidden'); }
    document.getElementById('clogPhotoLabel').textContent = '+ Attach photo of signed 3996 / 1571';
    document.getElementById('clogPhotoClearBtn')?.classList.add('hidden');
  });

  document.getElementById('scheduleProofDialog')?.addEventListener('click', e => {
    if (e.target === e.currentTarget) e.currentTarget.close();
  });
  document.getElementById('closeScheduleProofDialog')?.addEventListener('click', () => document.getElementById('scheduleProofDialog').close());
  document.getElementById('cancelScheduleProofBtn')?.addEventListener('click', () => document.getElementById('scheduleProofDialog').close());
  document.getElementById('saveScheduleProofBtn')?.addEventListener('click', saveScheduleProofFromModal);
  document.getElementById('proofImageInput')?.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      pendingScheduleProofImage = await compressImage(file);
      document.getElementById('proofImageLabel').textContent = `Selected: ${file.name}`;
      const prev = document.getElementById('proofImagePreview');
      if (prev) {
        prev.src = pendingScheduleProofImage.data;
        prev.classList.remove('hidden');
      }
    } catch (err) {
      showToast(err.message || 'Could not process schedule photo.', 'bad');
    }
  });

  // Returning-User Mandatory Terms Consent Modal
  document.getElementById('returningTermsAgree')?.addEventListener('change', syncReturningTermsGate);
  document.getElementById('termsConsentDialog')?.addEventListener('cancel', e => {
    const chk = document.getElementById('returningTermsAgree');
    if (!chk || !chk.checked) {
      e.preventDefault();
      document.getElementById('returningTermsError')?.classList.remove('hidden');
      document.getElementById('returningTermsBox')?.classList.add('needs-agree');
      showToast('Please read and check the Terms of Use & Privacy Notice to continue.', 'warn');
    }
  });
  document.getElementById('returningTermsAccept')?.addEventListener('click', async () => {
    const chk = document.getElementById('returningTermsAgree');
    if (!chk || !chk.checked) {
      document.getElementById('returningTermsError')?.classList.remove('hidden');
      document.getElementById('returningTermsBox')?.classList.add('needs-agree');
      return;
    }
    state.settings.termsAccepted = true;
    state.settings.termsAcceptedAt = new Date().toISOString();
    state.settings.termsVersion = TERMS_VERSION;
    await saveState();
    document.getElementById('termsConsentDialog')?.close();
    showToast('Terms of Use & Privacy Notice accepted.', 'good');
  });

  // Setup Wizard
  document.getElementById('setupTermsAgree')?.addEventListener('change', syncSetupTermsGate);
  document.getElementById('setupDialog')?.addEventListener('cancel', e => {
    if (!isSetupTermsAccepted()) {
      e.preventDefault();
      enforceSetupTermsGate();
    }
  });
  document.getElementById('setupBack').addEventListener('click', () => renderSetupStep(setupStep - 1));
  document.getElementById('setupNext').addEventListener('click', () => {
    if (!enforceSetupTermsGate()) return;
    if (setupStep < 2) renderSetupStep(setupStep + 1);
    else finishSetupWizard();
  });
  document.getElementById('setupSkip').addEventListener('click', async () => {
    if (!enforceSetupTermsGate()) return;
    state.settings.termsAccepted = true;
    state.settings.termsAcceptedAt = state.settings.termsAcceptedAt || new Date().toISOString();
    state.settings.termsVersion = TERMS_VERSION;
    state.settings.setupComplete = true;
    await saveState();
    document.getElementById('setupDialog').close();
    renderAll();
  });
  document.getElementById('setupCopyMonday').addEventListener('click', () => {
    const s = readScheduleEditorDay('setup', 1);
    for (const i of [2, 3, 4, 5]) writeScheduleEditorDay('setup', i, s);
    renderNsDayPills('setup');
    updateSetupScheduleSummary('setup');
  });
  document.getElementById('setupResetSchedule').addEventListener('click', () => {
    for (let i = 0; i < 7; i++) writeScheduleEditorDay('setup', i, defaultScheduleByWeekday[i]);
    renderNsDayPills('setup');
    updateSetupScheduleSummary('setup');
  });

  // Support Dialog
  document.getElementById('supportButton').addEventListener('click', () => {
    const hdrMenu = document.getElementById('headerQuickMenu');
    if (hdrMenu?.open) hdrMenu.open = false;
    document.getElementById('supportDialog').showModal();
  });
  document.getElementById('closeSupportDialog').addEventListener('click', () => document.getElementById('supportDialog').close());
  document.getElementById('supportDialog').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  document.getElementById('emailSupport').addEventListener('click', openBugReportEmail);
}

(async function initTourClicksPwa() {
  applyTheme(getTheme());
  await loadState();
  applyUiMode(state.settings.uiMode || getUiMode());
  applySimpleTimeFormat(state.settings.simpleTimeFormat || getSimpleTimeFormat());
  bindEvents();
  initPwaBanner();
  renderAll();

  // Support manifest shortcut ?view=calculator etc.
  const urlView = new URLSearchParams(window.location.search).get('view');
  if (urlView && document.getElementById(urlView)) {
    switchView(urlView);
  }

  setTimeout(() => {
    openSetupWizard(false);
    openTermsGateIfNeeded();
  }, 120);
  setInterval(() => {
    renderTimers();
    if (document.querySelector('.view.active')?.id === 'today') {
      renderRetirementCountdown(false);
      if (isFlexibleCarrierRole()) {
        const dt = activeDate();
        const d = state.days?.[dt];
        if (d?.beginTour && !d?.endTour) renderFlexCarrierGuard(dt, d);
      }
    }
    if (document.querySelector('.view.active')?.id === 'timelineView') {
      refreshLiveEntryTime(false);
    }
  }, 1000);
  setInterval(() => {
    const calNow = todayIso();
    if (calNow !== lastObservedCalendarToday) {
      const prevCal = lastObservedCalendarToday;
      lastObservedCalendarToday = calNow;
      const smart = resolveSmartActiveDate();
      if (smart.reason === 'open-tour') {
        if (activeDate() !== smart.date) setActiveDate(smart.date);
        else { renderToday(); renderCalendar(); renderTimeline(activeDate()); }
      } else if (activeDate() === prevCal) {
        setActiveDate(smart.date);
      } else {
        renderCalendar();
        renderTimeline(activeDate());
      }
    }
    if (document.querySelector('.view.active')?.id === 'today') {
      renderChronologicalGlance();
    }
  }, 15000);

  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(err => console.warn('SW registration skipped:', err));
  }
})();
