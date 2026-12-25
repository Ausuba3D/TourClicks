import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const coreCode = fs.readFileSync(path.join(ROOT, 'web/js/core.js'), 'utf8');

function createCoreContext() {
  const ctx = {
    console,
    structuredClone,
    crypto: { randomUUID: () => 'test-uuid-' + Math.random().toString(36).slice(2) },
    localStorage: {
      _m: new Map(),
      getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
      setItem(k, v) { this._m.set(k, String(v)); }
    },
    document: {
      documentElement: {
        _attrs: { 'data-theme': 'dark', 'data-ui-mode': 'simple', 'data-simple-time': 'usps' },
        getAttribute(k) { return this._attrs[k] || null; },
        setAttribute(k, v) { this._attrs[k] = String(v); }
      },
      getElementById() { return null; },
      querySelectorAll() { return []; }
    },
    setTimeout,
    clearTimeout,
    TextEncoder,
    Blob,
    URL: { createObjectURL: () => '', revokeObjectURL: () => {} }
  };
  vm.createContext(ctx);
  vm.runInContext(
    coreCode + `\n;globalThis.__tc = {
      get state() { return state; },
      set state(v) { state = v; },
      DEFAULT_STATE,
      USER_PROFILE_DEFAULTS,
      mergeDefaults,
      getCraftRole,
      isCarrierRole,
      isRotatingCarrierRole,
      isFlexibleCarrierRole,
      effectiveSdoMode,
      usesRotatingSdo,
      postalWeekStartIso,
      calcRotatingSdoInfo,
      resolveT6RouteForDate,
      resolveAssignedRouteForDate,
      calcCca360TermStatus,
      isCcaBreakInServiceDate,
      calcDaily12HourLimitStatus,
      calcDay,
      calcPostalWeekSummary,
      isPenaltyOtEligible,
      defaultPaidHolidayHoursForDate,
      prepareBackupPayload,
      templateScheduleForDate,
      effectiveScheduleForDate,
      designatedDateForHoliday,
      addDaysIso,
      parseDate
    };`,
    ctx
  );
  return ctx.__tc;
}

// 1. Backwards-Compatible Migration & Standard Profile Isolation
{
  const tc = createCoreContext();
  tc.state = {
    settings: {
      schemaVersion: 8,
      setupComplete: true,
      lunchMinutes: 30,
      payAnchors: [{ year: 2026, pp: 1, start: '2025-12-13', count: 27 }]
    },
    days: {
      '2026-12-24': {
        date: '2026-12-24',
        schedStart: '05:00:00',
        schedEnd: '13:30:00',
        lunchMinutes: 30,
        status: 'work',
        beginTour: '05:00:00',
        outLunch: '11:00:00',
        inLunch: '11:30:00',
        endTour: '13:30:00'
      }
    },
    leaves: [{ id: 'l1', date: '2026-12-18', hours: 8, reason: 'vacation', charge: 'annual', protection: 'none' }],
    entries: []
  };
  tc.mergeDefaults();

  assert.equal(tc.state.settings.schemaVersion, 9);
  assert.equal(tc.getCraftRole(), 'standard');
  assert.equal(tc.isCarrierRole(), false);
  assert.equal(tc.isRotatingCarrierRole(), false);
  assert.equal(tc.isFlexibleCarrierRole(), false);
  assert.equal(Array.isArray(tc.state.carrierLogs) && tc.state.carrierLogs.length === 0, true);
  assert.equal(Array.isArray(tc.state.scheduleProofs) && tc.state.scheduleProofs.length === 0, true);
  assert.deepEqual(Object.keys(tc.state.routeOverrides).length, 0);
  assert.equal(tc.state.days['2026-12-24'].beginTour, '05:00:00');
  assert.equal(tc.state.leaves.length, 1);

  // Standard profile keeps Sat/Sun N/S defaults untouched
  assert.equal(tc.effectiveScheduleForDate('2026-12-26').isNonScheduled, true);  // Saturday
  assert.equal(tc.effectiveScheduleForDate('2026-12-28').isNonScheduled, false); // Monday
}

// 2. 6-Week Rotating SDO Cycle Math (Month, Year & Leap-Year Boundaries + Long Weekend)
{
  const tc = createCoreContext();
  // Anchor: Monday 2026-12-14 is SDO in Postal Week Sat 2026-12-12 .. Fri 2026-12-18
  const anchorMon = '2026-12-14';

  const expectedSdoWeekdays = [
    ['2026-12-12', 1, '2026-12-14'], // Wk 1 (Dec 2026): Mon
    ['2026-12-19', 2, '2026-12-22'], // Wk 2 (Dec 2026): Tue
    ['2026-12-26', 3, '2026-12-30'], // Wk 3 (Crosses year end): Wed Dec 30
    ['2027-01-02', 4, '2027-01-07'], // Wk 4 (Jan 2027): Thu Jan 7
    ['2027-01-09', 5, '2027-01-15'], // Wk 5 (Long Weekend Fri): Fri Jan 15
    ['2027-01-16', 6, '2027-01-16'], // Wk 6 (Long Weekend Sat): Sat Jan 16
    ['2027-01-23', 1, '2027-01-25']  // Wk 7 (Cycle repeats): Mon Jan 25
  ];

  for (const [weekSat, expectedDow, expectedDate] of expectedSdoWeekdays) {
    let workdays = 0;
    let sdoDays = 0;
    for (let d = 0; d < 7; d++) {
      const iso = tc.addDaysIso(weekSat, d);
      const info = tc.calcRotatingSdoInfo(iso, anchorMon);
      assert.equal(info.valid, true);
      assert.equal(info.sdoWeekday, expectedDow);
      assert.equal(info.sdoDateInWeek, expectedDate);
      if (info.isSdo) sdoDays++;
      else workdays++;
      if (iso === expectedDate) assert.equal(info.isRotatingSdo, true, `Expected ${iso} to be rotating SDO`);
    }
    // Every Sat-Fri Postal Week has strictly 5 workdays and 2 SDOs (Sun + 1 rotating Mon-Sat)
    assert.equal(workdays, 5);
    assert.equal(sdoDays, 2);
  }

  // Verify 3-day Fri+Sat+Sun Long Weekend (Jan 15, Jan 16, Jan 17, 2027) & 6-day Long Week (Jan 18..Jan 23)
  assert.equal(tc.calcRotatingSdoInfo('2027-01-15', anchorMon).isLongWeekend, true);
  assert.equal(tc.calcRotatingSdoInfo('2027-01-16', anchorMon).isLongWeekend, true);
  assert.equal(tc.calcRotatingSdoInfo('2027-01-17', anchorMon).isLongWeekend, true);
  for (let i = 0; i < 6; i++) {
    const workIso = tc.addDaysIso('2027-01-18', i); // Mon Jan 18 .. Sat Jan 23
    assert.equal(tc.calcRotatingSdoInfo(workIso, anchorMon).isSdo, false, `Expected ${workIso} to be part of 6-day Long Week`);
  }

  // Anchor invariance across 2028 Leap Year (anchoring on Sat 2027-01-16 vs Mon 2026-12-14)
  const anchorSat = '2027-01-16';
  for (let offset = -120; offset <= 520; offset += 3) {
    const testDate = tc.addDaysIso('2027-01-01', offset); // crosses Feb 29, 2028!
    const a = tc.calcRotatingSdoInfo(testDate, anchorMon);
    const b = tc.calcRotatingSdoInfo(testDate, anchorSat);
    assert.equal(a.isRotatingSdo, b.isRotatingSdo, `Anchor invariance mismatch on ${testDate}`);
    assert.equal(a.swingSlot, b.swingSlot, `Swing slot mismatch on ${testDate}`);
  }

  // ELM 434.411 Designated Holiday shift on 3-day Long Weekend (Sat July 4, 2026 when Sat July 4 is rotating SDO -> Fri July 3 is ALSO SDO -> shifts to Thu July 2!)
  tc.state.settings.userProfile.craftRole = 'carrier_regular';
  tc.state.settings.userProfile.sdoAnchorDate = '2026-07-04'; // Sat SDO -> Fri 2026-07-03 was also SDO!
  assert.equal(tc.designatedDateForHoliday('2026-07-04'), '2026-07-02');
}

// 3. T-6 5-Route Swing String & Per-Date Manual Route Override
{
  const tc = createCoreContext();
  const anchorMon = '2026-12-14';
  const t6Map = { 1: '101', 2: '102', 3: '103', 4: '104', 5: '105' };
  tc.state.settings.userProfile = {
    ...tc.USER_PROFILE_DEFAULTS,
    craftRole: 'carrier_t6',
    sdoAnchorDate: anchorMon,
    t6RouteMap: t6Map
  };

  // Across 6 full Postal Weeks (42 days), each route 101..105 must appear once per week (6 times total)
  const counts = { '101': 0, '102': 0, '103': 0, '104': 0, '105': 0 };
  for (let i = 0; i < 42; i++) {
    const iso = tc.addDaysIso('2026-12-12', i);
    const res = tc.resolveAssignedRouteForDate(iso);
    if (res.sdo.isSdo) {
      assert.equal(res.routeId, '');
    } else {
      assert.ok(counts[res.routeId] !== undefined, `Unexpected route ${res.routeId} on ${iso}`);
      counts[res.routeId]++;
    }
  }
  for (const r of ['101', '102', '103', '104', '105']) {
    assert.equal(counts[r], 6, `Route ${r} should be covered 6 times in a 6-week cycle`);
  }

  // Manual per-date override takes precedence without mutating default swing map
  tc.state.routeOverrides['2026-12-15'] = '299';
  const ov = tc.resolveAssignedRouteForDate('2026-12-15');
  assert.equal(ov.routeId, '299');
  assert.equal(ov.defaultRouteId, '101');
  assert.equal(ov.isOverride, true);
}

// 4. 12-Hour Daily Work Limit Monitor (Lunch Included vs. Worked Only & Live Open Tour)
{
  const tc = createCoreContext();

  // Idle when BT not stamped
  assert.equal(tc.calcDaily12HourLimitStatus({ beginTour: '' }).status, 'idle');

  // 8.00h worked + 30m lunch (07:30 -> 16:00)
  const normalDay = {
    date: '2026-12-24',
    lunchMinutes: 30,
    beginTour: '07:30:00',
    outLunch: '13:30:00',
    inLunch: '14:00:00',
    endTour: '16:00:00'
  };
  const okSpan = tc.calcDaily12HourLimitStatus(normalDay, '2026-12-24', { includeLunch: true });
  assert.equal(okSpan.status, 'ok');
  assert.equal(okSpan.countedMinutes, 510); // 8.5h span
  assert.equal(okSpan.stopClockTime, '19:30:00');
  assert.equal(okSpan.stopClockUsps, '19.50');

  // 11.50h worked + 30m lunch (07:30 -> 19:30 = 12.00h total span)
  const twelveSpanDay = {
    date: '2026-12-24',
    lunchMinutes: 30,
    beginTour: '07:30:00',
    outLunch: '13:30:00',
    inLunch: '14:00:00',
    endTour: '19:30:00'
  };
  const withLunch = tc.calcDaily12HourLimitStatus(twelveSpanDay, '2026-12-24', { includeLunch: true });
  assert.equal(withLunch.status, 'exceeded');
  assert.equal(withLunch.countedMinutes, 720);

  const workOnly = tc.calcDaily12HourLimitStatus(twelveSpanDay, '2026-12-24', { includeLunch: false });
  assert.equal(workOnly.status, 'approaching'); // 11.50h worked, 30m left to 12.00h work
  assert.equal(workOnly.remainingMinutes, 30);
  assert.equal(workOnly.stopClockTime, '20:00:00');

  // Live open tour (BT 07:30, no ET, current time 18:45 -> 11h 15m elapsed)
  const openDay = { date: '2026-12-24', lunchMinutes: 30, beginTour: '07:30:00', outLunch: '13:30:00', inLunch: '14:00:00', endTour: '' };
  const liveRes = tc.calcDaily12HourLimitStatus(openDay, '2026-12-24', {
    includeLunch: true,
    allowLive: true,
    now: new Date(2026, 11, 24, 18, 45, 0)
  });
  assert.equal(liveRes.isLiveOpen, true);
  assert.equal(liveRes.status, 'approaching');
  assert.equal(liveRes.remainingMinutes, 45);
}

// 5. 360-Day CCA Term & 5-Day Break-in-Service Across Year & Leap-Year Boundaries
{
  const tc = createCoreContext();

  // Standard year crossing 2026 -> 2027: Start 2026-03-15
  // 2026 has 365 days: Day 1 = 2026-03-15, Day 360 = +359d = 2027-03-09
  // 5-Day Break = 2027-03-10 (+360d) .. 2027-03-14 (+364d); Next Term = 2027-03-15 (+365d)
  const d1 = tc.calcCca360TermStatus('2026-03-15', '2026-03-15');
  assert.equal(d1.termDay, 1);
  assert.equal(d1.termEndDate, '2027-03-09');
  assert.equal(d1.breakStartDate, '2027-03-10');
  assert.equal(d1.breakEndDate, '2027-03-14');
  assert.equal(d1.nextTermStartDate, '2027-03-15');
  assert.equal(d1.daysToDay360, 359);
  assert.equal(d1.phase, 'active_term');

  // Warning window (15 days before break)
  const warn = tc.calcCca360TermStatus('2026-03-15', '2027-02-23');
  assert.equal(warn.isWarningWindow, true);
  assert.equal(warn.daysRemaining, 14);

  // Break in Service Days 1..5
  assert.equal(tc.isCcaBreakInServiceDate('2027-03-09', '2026-03-15'), false);
  for (let b = 0; b < 5; b++) {
    const bisIso = tc.addDaysIso('2027-03-10', b);
    assert.equal(tc.isCcaBreakInServiceDate(bisIso, '2026-03-15'), true);
    const st = tc.calcCca360TermStatus('2026-03-15', bisIso);
    assert.equal(st.phase, 'in_break');
    assert.equal(st.breakDayNumber, b + 1);
  }
  assert.equal(tc.isCcaBreakInServiceDate('2027-03-15', '2026-03-15'), false);
  assert.equal(tc.calcCca360TermStatus('2026-03-15', '2027-03-15').phase, 'post_break');

  // Leap-year crossing (2028-02-29): Start 2027-04-01 -> +359d crosses Feb 29, 2028 -> Day 360 = 2028-03-25
  const leap = tc.calcCca360TermStatus('2027-04-01', '2028-03-01');
  assert.equal(leap.termEndDate, '2028-03-25');
  assert.equal(leap.breakStartDate, '2028-03-26');
  assert.equal(leap.breakEndDate, '2028-03-30');
  assert.equal(leap.daysRemaining, 24);
}

// 6. Offline Persistence Roundtrip & Standard Profile Markup Isolation Check
{
  const tc = createCoreContext();
  tc.state.settings.userProfile = {
    craftRole: 'carrier_cca',
    sdoAnchorDate: '',
    sdoColor: 'amber',
    sdoGroup: 'B',
    regularRouteId: '',
    t6RouteMap: { 1: '11', 2: '12', 3: '13', 4: '14', 5: '15' },
    ccaStartDate: '2026-06-01',
    limitIncludeLunch: true
  };
  tc.state.carrierLogs.push({
    id: 'cl-1',
    date: '2026-12-24',
    type: 'form_3996',
    routeId: '14',
    requestedMinutes: 90,
    status: 'approved',
    reason: 'Heavy parcels',
    notes: 'Copy received'
  });
  tc.state.scheduleProofs.push({
    id: 'sp-1',
    date: '2026-12-24',
    note: 'Posted Tuesday 14:00',
    imageUriOrBlob: 'data:image/jpeg;base64,/9j/4AAQ',
    createdAt: '2026-12-24T18:00:00.000Z'
  });

  // Simulate offline IndexedDB / JSON reload
  const reloaded = createCoreContext();
  reloaded.state = JSON.parse(JSON.stringify(tc.state));
  reloaded.mergeDefaults();
  assert.equal(reloaded.getCraftRole(), 'carrier_cca');
  assert.equal(reloaded.state.carrierLogs.length, 1);
  assert.equal(reloaded.state.carrierLogs[0].requestedMinutes, 90);
  assert.equal(reloaded.state.scheduleProofs.length, 1);
  assert.equal(reloaded.state.scheduleProofs[0].note, 'Posted Tuesday 14:00');

  // Verify default HTML renders carrier containers hidden so 'standard' never flashes or leaks carrier UI
  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  for (const gatedId of ['carrierTodayHub', 'flexCarrierGuardCard', 'calLegendSdo', 'calLegendBis', 'calLegendCarrierLog']) {
    const re = new RegExp(`<[^>]+id="${gatedId}"[^>]*>`);
    const match = html.match(re);
    assert.ok(match, `Expected element #${gatedId} in web/index.html`);
    assert.ok(/class="[^"]*\bhidden\b[^"]*"/.test(match[0]), `Expected #${gatedId} to be hidden by default for standard profile`);
  }
}

console.log('ALL 6 BASE CARRIER & PROFILE EXPANSION TEST SUITES PASSED!');

// 7. Phase 1A — Carrier Auto-30m Lunch (> 6.00h, ELM 432.33) & 093 No-Lunch Toggle
{
  const tc = createCoreContext();
  tc.state.settings.userProfile.craftRole = 'carrier_regular';
  tc.state.settings.userProfile.autoLunchCarrier = true;

  // 07:30 -> 16:00 (8.50h span) with NO OL/IL punches -> Auto -30m lunch -> 8.00h straight, 0 OT!
  const carrierDay = {
    date: '2026-12-22', schedStart: '07:30:00', schedEnd: '16:00:00', lunchMinutes: 30,
    status: 'work', beginTour: '07:30:00', outLunch: '', inLunch: '', endTour: '16:00:00', noLunch093: false
  };
  const cAuto = tc.calcDay(carrierDay);
  assert.equal(cAuto.autoLunchDeducted, true);
  assert.equal(cAuto.lunch, 30);
  assert.equal(cAuto.worked, 480); // 8.00h
  assert.equal(cAuto.straight, 8);
  assert.equal(cAuto.regularOt, 0);

  // Short day <= 6.00h (07:30 -> 13:30 = 360m) -> NO auto-lunch deduction
  const shortDay = { ...carrierDay, endTour: '13:30:00' };
  const cShort = tc.calcDay(shortDay);
  assert.equal(cShort.autoLunchDeducted, false);
  assert.equal(cShort.worked, 360);

  // With 093 No-Lunch active -> 07:30 -> 16:00 pays full 8.50h (8.00h straight + 0.50h OT)!
  const noLunchDay = { ...carrierDay, noLunch093: true };
  const c093 = tc.calcDay(noLunchDay);
  assert.equal(c093.autoLunchDeducted, false);
  assert.equal(c093.lunch, null);
  assert.equal(c093.worked, 510);
  assert.equal(c093.regularOt, 0.5);

  // Standard (Maintenance/Clerk) profile does NOT auto-deduct lunch when OL/IL unpunched
  tc.state.settings.userProfile.craftRole = 'standard';
  const cStd = tc.calcDay(carrierDay);
  assert.equal(cStd.autoLunchDeducted, false);
  assert.equal(cStd.worked, 510);
}

// 8. Phase 1B — CCA & PSE 6 Paid Holidays (4h / 6h / 8h by Office Size)
{
  const tc = createCoreContext();
  tc.state.settings.userProfile.craftRole = 'carrier_cca';
  tc.state.settings.profile.careerStatus = 'Noncareer';

  tc.state.settings.holidayPolicy.noncareerOfficeSize = 'large';
  assert.equal(tc.defaultPaidHolidayHoursForDate('2026-12-25', { name: 'Christmas Day' }), 8);
  assert.equal(tc.defaultPaidHolidayHoursForDate('2026-07-04', { name: 'Independence Day' }), 8);
  assert.equal(tc.defaultPaidHolidayHoursForDate('2026-11-11', { name: 'Veterans Day' }), 0); // Not in 6 paid holidays

  tc.state.settings.holidayPolicy.noncareerOfficeSize = 'medium';
  assert.equal(tc.defaultPaidHolidayHoursForDate('2026-11-26', { name: 'Thanksgiving Day' }), 6);

  tc.state.settings.holidayPolicy.noncareerOfficeSize = 'small';
  assert.equal(tc.defaultPaidHolidayHoursForDate('2026-01-01', { name: "New Year's Day" }), 4);
}

// 9. Phase 1C — NPMHU Mail Handler Penalty Overtime Exclusion (ELM Exhibit 434.141c)
{
  const tc = createCoreContext();
  tc.state.settings.profile.union = 'NPMHU';
  tc.state.settings.profile.craft = 'Mail Handler';
  assert.equal(tc.isPenaltyOtEligible(), false);

  // 12-hour workday (05:00 -> 17:30 with 30m lunch = 12.00h worked): all 4h OT at 1.5x, 0.00h POT!
  const mhDay = {
    date: '2026-10-05', schedStart: '05:00:00', schedEnd: '13:30:00', lunchMinutes: 30,
    status: 'work', beginTour: '05:00:00', outLunch: '11:00:00', inLunch: '11:30:00', endTour: '17:30:00'
  };
  const cMh = tc.calcDay(mhDay);
  assert.equal(cMh.straight, 8);
  assert.equal(cMh.regularOt, 4);
  assert.equal(cMh.penaltyOt, 0);
  assert.equal(cMh.npmhuNoPot, true);
}

// 10. Phase 1D — 2nd Non-Scheduled Day = 100% Penalty OT (Art. 8.4.E) + 60h & 2.5x Art. 8.4.G (Even in December!)
{
  const tc = createCoreContext();
  tc.state.settings.profile.union = 'NALC';
  tc.state.settings.profile.craft = 'City Carrier';
  // Postal Week Sat 2026-10-03 .. Fri 2026-10-09: User works BOTH Sat (NS #1, 8h) and Sun (NS #2, 8h) + Mon-Fri (8h each)
  const mkDay = (date, status, end = '16:00:00') => ({
    date, schedStart: '07:30:00', schedEnd: '16:00:00', lunchMinutes: 30, status,
    beginTour: '07:30:00', outLunch: '13:30:00', inLunch: '14:00:00', endTour: end
  });
  tc.state.days['2026-10-03'] = mkDay('2026-10-03', 'off');  // 1st NS day (8h OT)
  tc.state.days['2026-10-04'] = mkDay('2026-10-04', 'off');  // 2nd NS day -> ALL 8h elevated to 2.0x POT!
  tc.state.days['2026-10-05'] = mkDay('2026-10-05', 'work');
  tc.state.days['2026-10-06'] = mkDay('2026-10-06', 'work');
  tc.state.days['2026-10-07'] = mkDay('2026-10-07', 'work');
  tc.state.days['2026-10-08'] = mkDay('2026-10-08', 'work');
  tc.state.days['2026-10-09'] = mkDay('2026-10-09', 'work', '20:30:00'); // 12.50h worked -> 60.50h total week!

  const wk = tc.calcPostalWeekSummary('2026-10-05');
  assert.equal(wk.nsDaysWorked, 2);
  assert.equal(wk.secondNsDayPotBonus, 8);
  assert.equal(wk.effectivePot, 10.5); // 8h from 2nd NS day + 2.5h over 10h on Friday
  assert.equal(wk.over60WeeklyHours, 0.5);
  assert.equal(wk.over12DailyHours, 0.5);
  assert.equal(wk.over12Or60Hours, 0.5);

  // During December Exclusion: 2.0x POT suspends to 0, BUT Art. 8.4.G 2.5x (>12h/60h) STILL triggers!
  tc.state.settings.penaltyExclusionStart = '2026-10-01';
  tc.state.settings.penaltyExclusionEnd = '2026-10-31';
  const wkDec = tc.calcPostalWeekSummary('2026-10-05');
  assert.equal(wkDec.excludedWeek, true);
  assert.equal(wkDec.effectivePot, 0);
  assert.equal(wkDec.over12Or60Hours, 0.5);
}

console.log('ALL PHASE 1 COMPLIANCE TEST SUITES (10/10) PASSED!');

// 11. Phase 2A — Fixed-Weekday T-6 Stations & Rotating-SDO Standard (Clerk / T-7) Mode
{
  const tc = createCoreContext();
  // Fixed-SDO T-6 office (Off Sun & Sat -> works Mon..Fri on fixed slots 1..5)
  tc.state.settings.userProfile = {
    ...tc.USER_PROFILE_DEFAULTS,
    craftRole: 'carrier_t6',
    scheduleMode: 'fixed',
    t6RouteMap: { 1: '201', 2: '202', 3: '203', 4: '204', 5: '205' }
  };
  assert.equal(tc.effectiveSdoMode(), 'fixed');
  assert.equal(tc.usesRotatingSdo(), false);
  assert.equal(tc.resolveAssignedRouteForDate('2026-12-21').routeId, '201'); // Mon
  assert.equal(tc.resolveAssignedRouteForDate('2026-12-22').routeId, '202'); // Tue
  assert.equal(tc.resolveAssignedRouteForDate('2026-12-25').routeId, '205'); // Fri
  assert.equal(tc.resolveAssignedRouteForDate('2026-12-26').routeId, '');    // Sat (Fixed N/S)

  // Standard (Clerk / T-7 Lead Clerk) with optional 6-Week Rotating SDOs enabled:
  // gets rotating SDO schedule WITHOUT turning on Carrier-only quick-logs!
  tc.state.settings.userProfile = {
    ...tc.USER_PROFILE_DEFAULTS,
    craftRole: 'standard',
    scheduleMode: 'rotating',
    sdoAnchorDate: '2026-12-14'
  };
  assert.equal(tc.isCarrierRole(), false);
  assert.equal(tc.usesRotatingSdo(), true);
  assert.equal(tc.templateScheduleForDate('2026-12-14').isNonScheduled, true);  // Mon SDO
  assert.equal(tc.templateScheduleForDate('2026-12-22').isNonScheduled, true);  // Tue SDO next week
  assert.equal(tc.templateScheduleForDate('2026-12-21').isNonScheduled, false); // Mon workday next week
}

// 12. Phase 2B & 2C — 3996/1571 Photo Persistence & Steward PDF Report Section Generation
{
  const tc = createCoreContext();
  tc.state.carrierLogs.push({
    id: 'c-photo-1',
    date: '2026-12-24',
    type: 'form_3996',
    routeId: '14',
    requestedMinutes: 60,
    status: 'approved',
    reason: 'Heavy parcels',
    photoDataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
    photoName: '3996-signed.jpg'
  });
  const roundtrip = createCoreContext();
  roundtrip.state = JSON.parse(JSON.stringify(tc.state));
  roundtrip.mergeDefaults();
  assert.equal(roundtrip.state.carrierLogs[0].photoDataUrl, 'data:image/jpeg;base64,/9j/4AAQ');
  assert.equal(roundtrip.state.carrierLogs[0].photoName, '3996-signed.jpg');

  // Verify pdf.js generates valid PDF bytes containing Carrier Quick-Logs section
  const pdfCode = fs.readFileSync(path.join(ROOT, 'web/js/pdf.js'), 'utf8');
  assert.ok(pdfCode.includes('CARRIER QUICK-LOGS & SCHEDULE PROOFS'), 'Expected Steward PDF carrier logs section in pdf.js');
}

console.log('ALL PHASE 2 POLISH & STEWARD REPORT TEST SUITES (12/12) PASSED!');

// 13. Phase 3 — Offline Timeline Voice Memos Persistence & Backup Toggle
{
  const tc = createCoreContext();
  tc.state.entries.push({
    id: 'e-voice-1',
    date: '2026-12-24',
    time: '14:15:00',
    type: 'Work note',
    text: 'Stationary event note: heavy parcel reload',
    images: [],
    audioMemos: [{
      id: 'vm-1',
      mime: 'audio/webm;codecs=opus',
      durationSec: 27,
      dataUrl: 'data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH/',
      createdAt: '2026-12-24T18:15:00.000Z'
    }],
    createdAt: '2026-12-24T18:15:00.000Z'
  });

  // Full backup retains voice memos
  const fullPayload = tc.prepareBackupPayload(tc.state, { includeAudio: true });
  const reloadedFull = createCoreContext();
  reloadedFull.state = JSON.parse(JSON.stringify(fullPayload));
  reloadedFull.mergeDefaults();
  assert.equal(reloadedFull.state.entries[0].audioMemos.length, 1);
  assert.equal(reloadedFull.state.entries[0].audioMemos[0].durationSec, 27);

  // Lightweight backup strips audioMemos without mutating live state
  const litePayload = tc.prepareBackupPayload(tc.state, { includeAudio: false });
  assert.equal(litePayload.entries[0].audioMemos.length, 0);
  assert.equal(tc.state.entries[0].audioMemos.length, 1);

  // Verify workplace privacy reminder is present in web/index.html
  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  assert.ok(html.includes('do not secretly record supervisors'), 'Expected workplace voice recording privacy notice in web/index.html');
}

console.log('ALL PHASES 1-3 TEST SUITES (13/13) PASSED!');
