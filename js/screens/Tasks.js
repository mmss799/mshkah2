// ==========================================================================
// Today's Tasks (أعمال اليوم) — per 04-favorites-and-tasks.md.
//
// Calendar: real offline Hijri date from js/state/hijri.js (Kuwaiti
// tabular algorithm), with the manual +1/-1 adjustment control the spec
// requires for reconciling with a local moon-sighting announcement.
//
// Task list: per operator decision this session, sourced strictly from
// js/data/tasks.js, which is honest that canonical_entries.json has no
// taskMetadata field yet (verified — see that module's header). Rather
// than fabricate tasks, this screen shows the real Hijri date (a complete,
// correct feature on its own) plus a clear, non-technical explanation of
// why no task list appears yet — never a fake "3 of 7 completed" figure.
//
// Consistency Candle (شمعة الاستمرارية): tracks "active days" (the user
// opened this tab), NOT task completion, since there is no real per-day
// task list to complete against yet — see storage.js header comment for
// the full rationale. This keeps the streak meaningful and non-misleading
// (it never implies "you completed N days of tasks" when no task existed
// to complete), while still shipping the gamification UI real data can
// plug into once taskMetadata exists.
// ==========================================================================

import { iconMarkup } from '../utils/icons.js';
import {
  getTodayHijri, formatHijri, loadHijriOffset, adjustHijriOffset,
} from '../state/hijri.js';
import { hasTaskMetadata, getTodaysTasks } from '../data/tasks.js';
import { getStreakData, setStreakData } from '../state/storage.js';

function hijriDateKey(h) {
  const mm = String(h.month).padStart(2, '0');
  const dd = String(h.day).padStart(2, '0');
  return `${h.year}-${mm}-${dd}`;
}

/** True (unadjusted) is one exactly-one-day difference between two dateKeys. */
function isConsecutiveDay(lastKey, todayKey, yesterdayKey) {
  if (!lastKey) return false;
  if (lastKey === todayKey) return true; // already recorded today
  return lastKey === yesterdayKey;
}

// Streak tracking deliberately uses offset=0 (the raw tabular calculation),
// NEVER the user's display hijriOffset, as its own independent "which real
// day is it" clock. The +1/-1 control is purely a *display* reconciliation
// for showing the right Hijri date to match a local moon-sighting
// announcement — it must never cause the streak to think a day has
// passed just because the user nudged the display. Using
// getTodayHijri(0) here (rather than the offset-applied value passed into
// renderHijriDate) keeps these two concerns fully independent.
async function recordActiveDay() {
  const trueToday = getTodayHijri(0);
  const trueYesterday = getTodayHijri(-1);
  const todayKey = hijriDateKey(trueToday);
  const yesterdayKey = hijriDateKey(trueYesterday);

  const streak = await getStreakData();
  if (streak.lastActiveHijriDate === todayKey) {
    return streak; // already counted today, no change
  }
  const continuing = isConsecutiveDay(streak.lastActiveHijriDate, todayKey, yesterdayKey);
  const currentStreak = continuing ? (streak.currentStreak || 0) + 1 : 1;
  const longestStreak = Math.max(streak.longestStreak || 0, currentStreak);
  const updated = { currentStreak, longestStreak, lastActiveHijriDate: todayKey };
  await setStreakData(updated);
  return updated;
}

function candleMarkup(streak) {
  const n = streak.currentStreak || 0;
  // Warm, understated per spec — flame size has only 3 subtle steps, not a
  // numeric-obsessed arcade meter, and the copy avoids exclamation-heavy
  // gamification language.
  const sizeClass = n === 0 ? 'candle--out' : n < 3 ? 'candle--small' : n < 7 ? 'candle--medium' : 'candle--tall';
  return `
    <div class="candle-widget">
      <div class="candle-icon ${sizeClass}">${iconMarkup('candle')}</div>
      <div class="candle-body">
        <div class="candle-count ui-label">${n > 0 ? `${n} ${n === 1 ? 'يوم' : 'أيام'} متتالية` : 'ابدأ اليوم'}</div>
        <div class="candle-sub ui-label">${streak.longestStreak > n && streak.longestStreak > 0 ? `أطول سلسلة: ${streak.longestStreak} يوم` : 'شمعة الاستمرارية'}</div>
      </div>
    </div>
  `;
}

export function createTasksScreen() {
  const el = document.createElement('div');
  el.className = 'screen page-enter content-area tasks-screen';

  el.innerHTML = `
    <div class="hijri-card card">
      <div class="hijri-card-row">
        <button class="ico" data-action="hijri-minus" aria-label="تعديل اليوم إلى الخلف">${iconMarkup('minus')}</button>
        <div class="hijri-card-date">
          <div class="hijri-date-main ui-label" id="hijriDateMain"></div>
          <div class="hijri-date-sub ui-label" id="hijriDateSub"></div>
        </div>
        <button class="ico" data-action="hijri-plus" aria-label="تعديل اليوم إلى الأمام">${iconMarkup('plus')}</button>
      </div>
      <div class="hijri-adjust-hint ui-label">${iconMarkup('calendarDays', 'chip-icon')} استخدم + / − لمطابقة التاريخ مع إعلان رؤية الهلال في منطقتك</div>
    </div>

    <div id="candleWrap"></div>

    <div id="tasksBody"></div>
  `;

  const dateMainEl = el.querySelector('#hijriDateMain');
  const dateSubEl = el.querySelector('#hijriDateSub');
  const candleWrap = el.querySelector('#candleWrap');
  const bodyEl = el.querySelector('#tasksBody');

  function renderHijriDate() {
    const h = getTodayHijri();
    dateMainEl.textContent = formatHijri(h);
    const gToday = new Date();
    dateSubEl.textContent = new Intl.DateTimeFormat('ar-SA-u-ca-gregory', { day: 'numeric', month: 'long', year: 'numeric' }).format(gToday);
    return h;
  }

  function renderTaskSection(hijriToday) {
    if (!hasTaskMetadata()) {
      // Honest state per operator decision — see module header. This is
      // NOT a "قيد التطوير" stub (the Hijri calendar above is fully real
      // and working); it's specifically about the missing task-source data.
      bodyEl.innerHTML = `
        <div class="empty-state tasks-empty-state">
          <div class="empty-icon">${iconMarkup('checkSquare')}</div>
          <div class="ui-label" style="font-weight:600;color:var(--t1);">لا توجد بيانات أعمال بعد</div>
          <div class="ui-label" style="max-width:300px;">
            التقويم الهجري أعلاه يعمل بشكل كامل. لكن قائمة "أعمال اليوم" تحتاج
            بيانات عن أي الأدعية والأعمال مرتبطة بأوقات محددة (يومية، شهرية،
            أو بيوم معيّن) — وهذه البيانات غير متوفرة بعد في الملف المصدر.
            بمجرد إضافتها، ستظهر الأعمال هنا تلقائيًا.
          </div>
        </div>
      `;
      return;
    }

    const { daily, monthly, weekly, daySpecific } = getTodaysTasks(hijriToday);
    const total = daily.length + monthly.length + weekly.length + daySpecific.length;
    if (total === 0) {
      bodyEl.innerHTML = `<div class="empty-state"><div class="empty-icon">${iconMarkup('checkSquare')}</div><div class="ui-label">لا توجد أعمال مخصوصة بهذا اليوم.</div></div>`;
      return;
    }
    // Real task rendering (4-tier priority order) would go here once
    // taskMetadata exists — intentionally not built further than the
    // grounded data supports, per this session's scope decision.
    bodyEl.innerHTML = '';
  }

  el.querySelector('[data-action="hijri-minus"]').addEventListener('click', async () => {
    await adjustHijriOffset(-1);
    boot();
  });
  el.querySelector('[data-action="hijri-plus"]').addEventListener('click', async () => {
    await adjustHijriOffset(1);
    boot();
  });

  async function boot() {
    await loadHijriOffset();
    const hijriToday = renderHijriDate();
    const streak = await recordActiveDay();
    candleWrap.innerHTML = candleMarkup(streak);
    renderTaskSection(hijriToday);
  }

  boot();

  return el;
}
