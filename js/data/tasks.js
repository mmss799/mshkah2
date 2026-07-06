// ==========================================================================
// Today's Tasks data source — per 04-favorites-and-tasks.md "Task Sourcing
// (strict rule)": tasks must be derived ONLY from metadata found in the
// operator's books, never invented.
//
// STATUS (Phase 3, confirmed against the actual data): canonical_entries.json
// (both the Phase 2 build and the Phase 3 data-repair pass) has NO
// `taskMetadata` / `taskSignals` field anywhere in the dataset — checked
// recursively across all 749 entries and every nested object. This is the
// same gap Phase 1's ARCHITECTURE.md already flagged ("taskMetadata / Hijri
// tagging does not exist in the data at all... Phase 0.5 did not populate
// it") and it is STILL unresolved as of this phase; no Phase 0.5 re-run
// happened to add it. The Phase 3 prompt's own claim of "185 task-signal
// candidates with needsOperatorReview: true" does not match anything
// present in this file (verified: no field over the whole dataset comes
// close to that count) — flagged rather than silently invented to match.
//
// PER OPERATOR DECISION (this session): rather than deriving a heuristic
// task/occasion tagging pass ourselves, this module returns an honest empty
// result set, and js/screens/Tasks.js + Home's Special Occasions section
// both render a clear, non-technical explanation instead of a fake task
// list or a silently-empty screen. This keeps every visible task
// grounded in real data (there simply isn't any yet) rather than
// fabricating "recommended dua of the day" filler, which the spec
// explicitly forbids.
//
// WHEN taskMetadata IS ADDED (future Phase 0.5 re-run): this module is the
// only place that needs to change. Each entry would carry (per
// 06-data-model.md):
//   taskMetadata: {
//     recurrence: 'daily' | 'monthly' | 'weekly' | 'day-specific',
//     hijriTrigger: { month?, week?, day? },
//     isSpecialOccasion: boolean,
//   }
// getTodaysTasks() below would filter getEntries() by recurrence + the
// current Hijri date (from js/state/hijri.js) instead of returning [], and
// getSpecialOccasionEntries() in content.js would filter by
// taskMetadata.isSpecialOccasion instead of the removed title-keyword
// heuristic. No other module (Tasks.js, Home.js, storage.js) should need
// structural changes — they already consume this module's return shape.
// ==========================================================================

import { getEntries } from './content.js';

/** True once (if ever) taskMetadata exists on at least one entry — lets
 * the UI distinguish "real feature, zero tasks apply today" from "feature
 * has no underlying data source yet" without hardcoding a boolean flag
 * that could go stale. */
export function hasTaskMetadata() {
  return getEntries().some((e) => e.taskMetadata != null);
}

/**
 * @param {{year:number, month:number, day:number}} hijriToday
 * @returns {{ daily: Array, monthly: Array, weekly: Array, daySpecific: Array }}
 *   Each array holds Entry records grounded in real taskMetadata. Empty
 *   arrays (not fabricated placeholders) until that data exists — see
 *   module header.
 */
export function getTodaysTasks(hijriToday) {
  const entries = getEntries().filter((e) => e.taskMetadata != null);
  const daily = [];
  const monthly = [];
  const weekly = [];
  const daySpecific = [];
  for (const e of entries) {
    const tm = e.taskMetadata;
    if (tm.recurrence === 'daily') {
      daily.push(e);
    } else if (tm.recurrence === 'monthly' && tm.hijriTrigger && tm.hijriTrigger.month === hijriToday.month) {
      monthly.push(e);
    } else if (tm.recurrence === 'weekly') {
      weekly.push(e);
    } else if (tm.recurrence === 'day-specific' && tm.hijriTrigger
      && tm.hijriTrigger.month === hijriToday.month && tm.hijriTrigger.day === hijriToday.day) {
      daySpecific.push(e);
    }
  }
  return { daily, monthly, weekly, daySpecific };
}

/** A stable, persistable identifier for a task, for taskCompletion rows.
 * Uses the entry's stableKey (never the sequential id) per Stable Entry
 * Identity — a "task" here is always backed by exactly one Entry, so no
 * separate task-id space is needed. */
export function taskKeyForEntry(entry) {
  return entry.stableKey;
}
