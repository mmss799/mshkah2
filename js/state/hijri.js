// ==========================================================================
// Offline Hijri calendar — per 00-overview.md Constraint 5 and
// 04-favorites-and-tasks.md "Calendar".
//
// Uses the Kuwaiti Algorithm, a standard tabular (arithmetic) Hijri
// conversion: a fixed 30-year leap-year cycle (11 leap years per cycle),
// computed entirely from the Gregorian date with no network call and no
// external "مجلس الاستهلال" API (none exists publicly — see spec). This is
// the same category of method Umm al-Qura-style calendars use for
// non-Saudi contexts; it's a *calculated* calendar, not a real moon
// sighting, which is exactly why the spec requires a manual +/-1 day
// adjustment (`hijriOffset`, persisted via storage.js) so the user can
// reconcile it with their local religious authority's actual announcement.
//
// This module is the SINGLE SOURCE OF TRUTH other Phase 3 features query:
// Today's Tasks and the Home Special Occasions section both derive "what
// Hijri date is it right now" from here, never compute their own.
//
// Verified against multiple independent sources for 2026-07-05 -> 19-20
// Muharram 1448 AH (tabular vs. moon-sighting sources differ by the
// expected ~1 day — this is normal and exactly what hijriOffset is for).
// ==========================================================================

import { getSetting, setSetting } from './storage.js';

export const HIJRI_MONTH_NAMES = [
  'محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة',
  'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة',
];

const listeners = new Set();
let cachedOffset = 0; // in-memory mirror of the persisted hijriOffset setting

function gregorianToJDN(y, m, d) {
  const a = Math.floor((14 - m) / 12);
  const y2 = y + 4800 - a;
  const m2 = m + 12 * a - 3;
  return d + Math.floor((153 * m2 + 2) / 5) + 365 * y2 + Math.floor(y2 / 4)
    - Math.floor(y2 / 100) + Math.floor(y2 / 400) - 32045;
}

/** Kuwaiti Algorithm: Julian Day Number -> tabular Hijri {year, month, day}.
 * month is 1-12, day is 1-30. */
function jdnToHijri(jdnInput) {
  const jdn = Math.floor(jdnInput);
  let l = jdn - 1948440 + 10632;
  const n = Math.floor((l - 1) / 10631);
  l = l - 10631 * n + 354;
  const j = Math.floor((10985 - l) / 5316) * Math.floor((50 * l) / 17719)
    + Math.floor(l / 5670) * Math.floor((43 * l) / 15238);
  l = l - Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50)
    - Math.floor(j / 16) * Math.floor((15238 * j) / 43) + 29;
  const month = Math.floor((24 * l) / 709);
  const day = l - Math.floor((709 * month) / 24);
  const year = 30 * n + j - 30;
  return { year, month, day };
}

/** Inverse of jdnToHijri — Hijri {year, month, day} -> Julian Day Number.
 * Needed so hijriDateToRange() can locate a target Hijri date's Gregorian
 * window without a linear day-by-day search. */
function hijriToJDN(year, month, day) {
  return day + Math.ceil(29.5 * (month - 1)) + (year - 1) * 354
    + Math.floor((3 + 11 * year) / 30) + 1948440 - 1;
}

function jdnToGregorian(jdnInput) {
  let jdn = Math.floor(jdnInput) + 0.5;
  const z = Math.floor(jdn);
  const a = Math.floor((z - 1867216.25) / 36524.25);
  const a2 = z + 1 + a - Math.floor(a / 4);
  const b = a2 + 1524;
  const c = Math.floor((b - 122.1) / 365.25);
  const d = Math.floor(365.25 * c);
  const e = Math.floor((b - d) / 30.6001);
  const day = b - d - Math.floor(30.6001 * e);
  const month = e < 14 ? e - 1 : e - 13;
  const year = month > 2 ? c - 4716 : c - 4715;
  return { year, month, day };
}

/** Today's Gregorian date as a JDN, applying the manual hijriOffset (in
 * whole days) BEFORE conversion — this is what lets the +1/-1 adjustment
 * shift which Hijri day we land on. */
function todayJDNWithOffset(offsetDays) {
  const now = new Date();
  const baseJDN = gregorianToJDN(now.getFullYear(), now.getMonth() + 1, now.getDate());
  return baseJDN + offsetDays;
}

/**
 * @returns {{ year:number, month:number, day:number, monthName:string,
 *   gregorianJDN:number }} today's Hijri date, offset already applied.
 */
export function getTodayHijri(offsetDays = cachedOffset) {
  const jdn = todayJDNWithOffset(offsetDays);
  const h = jdnToHijri(jdn);
  return { ...h, monthName: HIJRI_MONTH_NAMES[h.month - 1] || '', gregorianJDN: jdn };
}

/** Convert an arbitrary Gregorian Date object to Hijri (no offset applied
 * — offset only makes sense relative to "today", per spec's "reconcile
 * the calculated date with an actual moon-sighting announcement"; a
 * lookup for a past/future date is a pure calculation). */
export function gregorianDateToHijri(date) {
  const jdn = gregorianToJDN(date.getFullYear(), date.getMonth() + 1, date.getDate());
  const h = jdnToHijri(jdn);
  return { ...h, monthName: HIJRI_MONTH_NAMES[h.month - 1] || '' };
}

/** Convert a specific Hijri {year, month, day} back to a Gregorian Date —
 * used to compute "which Gregorian date does the 10th of Muharram fall on
 * this year" for day-specific task triggers. */
export function hijriToGregorianDate(year, month, day) {
  const jdn = hijriToJDN(year, month, day);
  const g = jdnToGregorian(jdn);
  return new Date(g.year, g.month - 1, g.day);
}

export function formatHijri(h) {
  return `${h.day} ${h.monthName} ${h.year}هـ`;
}

// --- Manual +1/-1 day adjustment (persisted via storage.js) -------------
export async function loadHijriOffset() {
  cachedOffset = await getSetting('hijriOffset', 0);
  return cachedOffset;
}

export function getHijriOffsetSync() {
  return cachedOffset;
}

export async function adjustHijriOffset(delta) {
  cachedOffset = (cachedOffset || 0) + delta;
  await setSetting('hijriOffset', cachedOffset);
  emit();
  return cachedOffset;
}

export function subscribeHijri(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  const h = getTodayHijri();
  listeners.forEach((fn) => fn(h));
}
