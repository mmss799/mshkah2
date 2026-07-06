// ==========================================================================
// Offline search index — per 03-books-and-search.md "Advanced Search".
// Built once in memory from data/entries.json (already loaded via
// js/data/content.js) at first use; no network call, no persisted index
// file needed given the dataset size (749 entries) — an in-memory scan
// with light indexing is fast enough (see 06-data-model.md Search Index
// note: "precomputed at build time... or built on first run").
//
// Two independent match modes (both work over the SAME normalized text):
//   - Exact match:   the query's words must appear ADJACENT/CONTIGUOUS.
//   - Proximity:     the query's words must all appear somewhere in the
//                     same entry, in any order, any distance apart.
// Both modes are diacritic-insensitive: the query is normalized with the
// exact same normalizeArabic() used to produce `bodyText` at build time
// (see scripts/build-data.py normalize_diacritics), so a query typed
// without tashkeel still matches text that (before stripping) had it.
// ==========================================================================

import { getEntries } from '../data/content.js';

// Mirrors scripts/build-data.py's normalize_diacritics() exactly, so a
// query normalized here lines up 1:1 with the pre-normalized `bodyText`
// field shipped in data/entries.json. Titles are NOT pre-normalized in the
// data, so we run this on canonicalTitle at query time too.
export function normalizeArabic(text) {
  if (!text) return '';
  return text
    .replace(/[\u0617-\u061A\u064B-\u0652\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(normalizedText) {
  return normalizedText.split(' ').filter(Boolean);
}

let _index = null; // built lazily, cached for the session

/**
 * Build (once) a lightweight per-entry token index:
 *   { entry, titleNorm, titleTokens, bodyNorm, bodyTokens }
 * Kept in memory only — rebuilt on full page reload, which is cheap enough
 * at 749 entries (well under the "acceptable search performance on the
 * full 16-book dataset" bar from 07-phasing-plan.md Phase 4, and this is
 * only 12 of 16 books so far).
 */
function buildIndex() {
  if (_index) return _index;
  _index = getEntries().map((entry) => {
    const titleNorm = normalizeArabic(entry.canonicalTitle || '');
    const bodyNorm = entry.bodyText || ''; // already normalized at build time
    return {
      entry,
      titleNorm,
      titleTokens: tokenize(titleNorm),
      bodyNorm,
      bodyTokens: tokenize(bodyNorm),
    };
  });
  return _index;
}

/** Call if entries could have changed (not expected mid-session, but keeps
 * the module safe to import before content.js has finished loading). */
export function invalidateSearchIndex() {
  _index = null;
}

function findContiguous(tokens, queryTokens) {
  // Returns the starting token-index of the first contiguous match, or -1.
  if (queryTokens.length === 0 || tokens.length < queryTokens.length) return -1;
  outer:
  for (let i = 0; i <= tokens.length - queryTokens.length; i++) {
    for (let j = 0; j < queryTokens.length; j++) {
      if (tokens[i + j] !== queryTokens[j]) continue outer;
    }
    return i;
  }
  return -1;
}

function findProximity(tokens, queryTokens) {
  // "All terms appear somewhere in the entry, not necessarily adjacent."
  // Returns the earliest token-index among the query tokens' first
  // occurrences (used to jump the reader to the first relevant word), or
  // -1 if any query token is entirely absent.
  const positions = [];
  for (const qt of queryTokens) {
    const idx = tokens.indexOf(qt);
    if (idx === -1) return -1;
    positions.push(idx);
  }
  return Math.min(...positions);
}

/**
 * Filter entries down to a specific scope before searching, mirroring the
 * app's Contextual Scoping (00-overview.md Section 4): a category context
 * matches entry.categoryId, a book context matches any of entry.sources[].
 */
function withinScope(entry, scope) {
  if (!scope || scope.kind === 'global') return true;
  if (scope.kind === 'category') return entry.categoryId === scope.id;
  if (scope.kind === 'book') return (entry.sources || []).some((s) => s.bookId === scope.id);
  return true;
}

/**
 * Run a search.
 * @param {string} query raw user input (may contain diacritics/whitespace)
 * @param {object} opts
 *   mode: 'exact' | 'proximity'
 *   target: 'title' | 'body' | 'both'
 *   scope: { kind: 'global' } | { kind: 'category', id } | { kind: 'book', id }
 * @returns {Array<{entry, matchedOn: 'title'|'body', tokenIndex: number, charOffset: number|null}>}
 */
export function search(query, { mode = 'proximity', target = 'both', scope = null } = {}) {
  const qNorm = normalizeArabic(query);
  const queryTokens = tokenize(qNorm);
  if (queryTokens.length === 0) return [];

  const idx = buildIndex();
  const results = [];

  for (const row of idx) {
    if (!withinScope(row.entry, scope)) continue;

    let titleHit = null;
    let bodyHit = null;

    if (target === 'title' || target === 'both') {
      const pos = mode === 'exact'
        ? findContiguous(row.titleTokens, queryTokens)
        : findProximity(row.titleTokens, queryTokens);
      if (pos !== -1) titleHit = pos;
    }
    if (target === 'body' || target === 'both') {
      const pos = mode === 'exact'
        ? findContiguous(row.bodyTokens, queryTokens)
        : findProximity(row.bodyTokens, queryTokens);
      if (pos !== -1) bodyHit = pos;
    }

    if (titleHit !== null) {
      results.push({ entry: row.entry, matchedOn: 'title', tokenIndex: titleHit });
    } else if (bodyHit !== null) {
      // Body-match needs a character offset (not just a token index) so
      // the Reader can scroll/jump to the exact spot per spec ("opens the
      // reader and scrolls/jumps directly to the exact matched word/phrase
      // location"). Compute it against canonicalBodyText, which is what
      // the Reader actually renders (bodyText is search-only/normalized).
      const charOffset = tokenIndexToCharOffset(row.entry.canonicalBodyText, row.bodyTokens, bodyHit);
      results.push({ entry: row.entry, matchedOn: 'body', tokenIndex: bodyHit, charOffset });
    }
  }

  return results;
}

// Maps a token index in the NORMALIZED body back to an approximate
// character offset in canonicalBodyText (which still has diacritics/
// original spacing). Since normalization only strips diacritic marks and
// collapses whitespace, word boundaries/order are preserved 1:1 — we can
// walk canonicalBodyText word-by-word (splitting on whitespace) and count
// up to the same word index. This is approximate for a small number of
// edge cases (e.g. a diacritic mark that happened to sit alone between
// spaces) but is correct for the overwhelming majority of real text and
// never worse than "jump to a very nearby word" in the rare miss case.
function tokenIndexToCharOffset(canonicalText, bodyTokens, tokenIndex) {
  if (!canonicalText) return null;
  const rawWords = canonicalText.split(/(\s+)/); // keep separators so offsets stay accurate
  let wordCount = 0;
  let offset = 0;
  for (const chunk of rawWords) {
    if (chunk.trim() === '') { offset += chunk.length; continue; }
    if (wordCount === tokenIndex) return offset;
    wordCount += 1;
    offset += chunk.length;
  }
  return 0;
}
