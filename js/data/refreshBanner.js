// ==========================================================================
// Smart Refresh Banner — per 02-navigation-and-home.md:
// "occasional (not every app open) Home banner surfacing a random saved
// Favorite... roughly every 3-4 app opens... lightweight and skippable...
// never blocking. Tapping it navigates to that saved item in context."
//
// Cadence approach: count app opens (persisted via the existing generic
// settings store, same mechanism Books.js already uses for bookOrder/
// bookSort — no new storage primitive). "App open" = a fresh boot of
// main.js, counted once per session in Home.js's mount, not once per
// Home-tab visit (switching tabs back and forth shouldn't inflate the
// count). Show the banner when count % 3 === 0 (i.e. every 3rd open),
// which satisfies "roughly every 3-4" without needing a random roll that
// could show it on two consecutive opens back-to-back.
//
// Dismissal: a per-open dismiss only (closing it hides it for the rest of
// this session/open, not permanently) — reappearing on a future qualifying
// open is the intended "occasional nudge" behavior per spec, not a
// one-time onboarding tip.
// ==========================================================================

import { getSetting, setSetting, getAllBookmarks, getAllNotes, getAllHighlights } from '../state/storage.js';
import { getEntryByStableKey } from './content.js';

const OPEN_COUNT_KEY = 'appOpenCount';

/** Bumps the persisted app-open counter once per boot. Call once from
 * main.js's boot(), not from Home.js's render (which can run multiple
 * times per session as the user switches tabs). */
export async function recordAppOpen() {
  const count = ((await getSetting(OPEN_COUNT_KEY)) || 0) + 1;
  await setSetting(OPEN_COUNT_KEY, count);
  return count;
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Decides whether to show the banner this Home render, and if so, returns
 * a small descriptor of which saved item to surface. Returns null when
 * the banner shouldn't show (wrong cadence, or no favorites saved yet —
 * never fabricate a favorite to fill the banner).
 */
export async function getRefreshBannerItem() {
  const count = (await getSetting(OPEN_COUNT_KEY)) || 0;
  // Every 3rd open (3, 6, 9...) — skip open #1 so a brand-new user with an
  // empty Favorites list never sees it on their very first launch.
  if (count === 0 || count % 3 !== 0) return null;

  const [bookmarks, notes, highlights] = await Promise.all([
    getAllBookmarks(), getAllNotes(), getAllHighlights(),
  ]);
  const pool = [
    ...bookmarks.map((r) => ({ kind: 'bookmark', row: r })),
    ...notes.map((r) => ({ kind: 'note', row: r })),
    ...highlights.map((r) => ({ kind: 'highlight', row: r })),
  ];
  if (!pool.length) return null;

  const picked = pickRandom(pool);
  const entry = getEntryByStableKey(picked.row.stableKey);
  if (!entry) return null;

  const KIND_LABEL = { bookmark: 'محفوظ لديك', note: 'من ملاحظاتك', highlight: 'من تضليلاتك' };
  return {
    kind: picked.kind,
    label: KIND_LABEL[picked.kind],
    entryId: entry.id,
    title: entry.canonicalTitle,
    categoryId: entry.categoryId,
  };
}
