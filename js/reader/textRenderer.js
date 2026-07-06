// ==========================================================================
// Reader text rendering — turns an Entry's canonicalBodyText into safe HTML
// with annotations merged together in one pass:
//   1. Narration Variant Markers (⚠) — 05-reader.md, from variantMarkers[].
//      Data gives positionInText as a WORD INDEX (confirmed against the
//      raw Phase 0.5 output), converted to a character offset here.
//   2. Repetition markers (تسبيح inline instruction) — from
//      repetitionMarkers[].
//
//      DATA-QUALITY NOTE (Phase 3 update — see ARCHITECTURE.md for full
//      history): Phase 2 found repetitionMarkers[].charOffset unreliable
//      dataset-wide and worked around it by re-scanning rendered text for
//      literal "[تكرار: N]" bracket tags at render time. A one-time
//      data-repair pass run between Phase 2 and 3 moved that placement
//      logic into the DATA itself: every marker now carries
//      `resolutionMethod` ("bracket_tag" | "unresolved") and
//      `needsManualPlacement` (true when charOffset is null). This
//      renderer trusts that pre-computed placement directly instead of
//      re-scanning text itself — but behavior is unchanged: only markers
//      with a confirmed charOffset are placed inline (the bracket tag they
//      point at is still consumed from the visible text), everything else
//      is returned as `unplacedRepetitionMarkers` for the Reader's
//      manual-tasbih affordance. 31.6% of markers resolve this way; 68.4%
//      have `needsManualPlacement: true` because the underlying count
//      instruction is missing from the source text, not just mislocated —
//      a known, accepted limitation, never guessed at a fabricated
//      position.
//   3. Difficult-word glossary terms — span lookups, if glossary data is
//      available (none attached this session — see ARCHITECTURE.md).
//
// Rendering strategy: collect all insertion points (zero-width markers or
// span start/end), sort them, and walk the text once emitting escaped
// chunks interleaved with marker HTML — never mutating the string via
// multiple offset-based inserts (which would invalidate later offsets).
// ==========================================================================

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Arabic diacritic marks (تشكيل/حركات) — same Unicode range build-data.py
// strips to produce bodyText (see normalize_diacritics), but here we KEEP
// them (this renders canonicalBodyText, which still has them) and instead
// wrap each run in <span class="diac"> so the Readability Controls sheet's
// "diacritic color" option (05-reader.md) has an actual DOM hook to color.
// Without this wrapping that control would silently do nothing.
const DIACRITIC_RUN_RE = /[\u0617-\u061A\u064B-\u0652\u0670\u06D6-\u06ED]+/g;

function escapeAndWrapDiacritics(s) {
  const escaped = escapeHtml(s);
  // Safe to run after escaping: none of the diacritic codepoints overlap
  // with the ASCII characters escapeHtml() rewrites (&<>"'), so the regex
  // still matches the same runs in the escaped string.
  return escaped.replace(DIACRITIC_RUN_RE, (m) => `<span class="diac">${m}</span>`);
}

/** Convert a variantMarker's word-index positionInText to a char offset,
 * using the same whitespace-preserving walk as the search index's
 * tokenIndexToCharOffset (kept as a local copy here to avoid a reader->
 * search module coupling for one small function). */
function wordIndexToCharOffset(text, wordIndex) {
  const parts = text.split(/(\s+)/);
  let wordCount = 0;
  let offset = 0;
  for (const chunk of parts) {
    if (chunk.trim() === '') { offset += chunk.length; continue; }
    if (wordCount === wordIndex) return offset;
    wordCount += 1;
    offset += chunk.length;
  }
  return text.length;
}

// The bracket tag a resolved marker's charOffset points at (e.g.
// "[تكرار: 7]") still needs matching at its exact position so we know how
// many characters to consume from the visible text when substituting the
// tappable chip. This is a targeted match AT a known offset (from the
// repaired data), not a text-wide scan — the difference vs. Phase 2.
const REPETITION_TAG_RE = /^\[تكرار:\s*(\d+)\]/;

/** Split repetitionMarkers into those the data-repair pass placed with a
 * confirmed charOffset (resolutionMethod: "bracket_tag") and those left
 * unresolved (needsManualPlacement: true, charOffset: null). For placed
 * markers, defensively confirm the bracket tag is still exactly where the
 * repaired data says (falls back to "unplaced" rather than guessing if
 * text and offset ever disagree) and compute how much text to consume.
 * Returns { placed: [{marker, tagStart, tagEnd}], unplaced: [marker] }. */
function locateRepetitionMarkers(text, markers) {
  const placed = [];
  const unplaced = [];
  for (const marker of markers) {
    if (marker.needsManualPlacement || marker.charOffset == null) {
      unplaced.push(marker);
      continue;
    }
    const tagMatch = REPETITION_TAG_RE.exec(text.slice(marker.charOffset));
    if (!tagMatch) {
      // Repaired offset doesn't land on a bracket tag in this shipped
      // text — treat as unplaced rather than guessing, consistent with
      // the "never fabricate" principle used throughout this file.
      unplaced.push(marker);
      continue;
    }
    placed.push({
      marker,
      tagStart: marker.charOffset,
      tagEnd: marker.charOffset + tagMatch[0].length,
    });
  }
  return { placed, unplaced };
}

/**
 * @param {object} entry the canonical Entry record
 * @param {Array} glossaryTerms optional [{ term, startOffset, endOffset, definition }]
 *   (Phase 2 has no real glossary dataset attached — see ARCHITECTURE.md;
 *   pass [] and the UI simply renders no tooltips.)
 * @returns {{ html: string, unplacedRepetitionMarkers: Array }}
 */
export function renderEntryBody(entry, glossaryTerms = []) {
  const text = entry.canonicalBodyText || '';
  const reliable = entry.wordLevelDiffReliable !== false; // null/undefined/true => full confidence

  const { placed: placedRepetitions, unplaced: unplacedRepetitionMarkers } =
    locateRepetitionMarkers(text, entry.repetitionMarkers || []);

  // Build a flat list of point/span events: { offset, endOffset?, type, order, data }
  const events = [];

  (entry.variantMarkers || []).forEach((m, i) => {
    const offset = wordIndexToCharOffset(text, m.positionInText);
    events.push({ offset, type: 'variant', order: 1, data: { ...m, index: i, reliable } });
  });

  placedRepetitions.forEach(({ marker, tagStart, tagEnd }, i) => {
    // Replace the bracket tag itself with the tappable chip (span event so
    // the original "[تكرار: N]" text is consumed, not just annotated).
    events.push({ offset: tagStart, endOffset: tagEnd, type: 'repetition', order: 2, data: { ...marker, index: i } });
  });

  glossaryTerms.forEach((g, i) => {
    events.push({ offset: g.startOffset, type: 'glossary-start', order: 0, data: { ...g, index: i } });
    events.push({ offset: g.endOffset, type: 'glossary-end', order: 3, data: { ...g, index: i } });
  });

  events.sort((a, b) => (a.offset - b.offset) || (a.order - b.order));

  let html = '';
  let cursor = 0;
  for (const ev of events) {
    if (ev.offset < cursor) continue; // overlapping event already consumed by a span — skip rather than corrupt output
    html += escapeAndWrapDiacritics(text.slice(cursor, ev.offset));
    cursor = ev.offset;

    if (ev.type === 'variant') {
      html += variantMarkerHtml(ev.data);
    } else if (ev.type === 'repetition') {
      html += repetitionMarkerHtml(ev.data);
      cursor = ev.endOffset; // consume the bracket-tag text itself
    } else if (ev.type === 'glossary-start') {
      html += `<span class="glossary-term" data-glossary-index="${ev.data.index}">`;
    } else if (ev.type === 'glossary-end') {
      html += `</span>`;
    }
  }
  html += escapeAndWrapDiacritics(text.slice(cursor));

  return { html, unplacedRepetitionMarkers };
}

function variantMarkerHtml(m) {
  // Distinct glyph from the glossary's (i)-style marker per spec: "pick
  // something visually distinct... so users don't confuse the two."
  const cls = m.reliable ? 'variant-marker' : 'variant-marker variant-marker--uncertain';
  return `<button type="button" class="${cls}" data-variant-index="${m.index}" aria-label="اختلاف بين المصادر">⚠</button>`;
}

function repetitionMarkerHtml(m) {
  // Rendered inline as a small tappable tasbih-count chip right where the
  // instruction occurs in the text (e.g. "قل هذا ٣ مرات"), per
  // "Contextual Tasbih" — this chip activates the counter widget rather
  // than counting by itself (see js/reader/tasbih.js).
  return `<button type="button" class="repetition-marker" data-repetition-index="${m.index}" data-count="${m.count}" aria-label="سبحة: ${m.count} مرات">${iconTasbihGlyph()} ×${m.count}</button>`;
}

function iconTasbihGlyph() {
  return '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><circle cx="5" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="19" r="2"/></svg>';
}
