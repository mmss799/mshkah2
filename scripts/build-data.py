#!/usr/bin/env python3
"""
build-data.py — Transforms Phase 0.5's canonical_entries.json into the
three JSON files the app actually loads at runtime (data/entries.json,
data/categories.json, data/books.json).

WHY THIS EXISTS (read before re-running):
  canonical_entries.json uses Phase 0.5's raw field names/shape. The app
  wants a slightly flattened, app-friendly shape, PLUS two things
  Phase 0.5 does not compute:
    1. A stable identity key (`stableKey`) per entry — see
       06-data-model.md "Stable Entry Identity". Derived from
       `mergedFromSectionIds` (falls back to a body-text hash if that's
       ever empty). This key is what all UserData (favorites, reading
       progress, notes, pinned shortcuts) is keyed against, NOT the
       sequential `entry_XXXX` id, because that id is reassigned whenever
       Phase 0.5 is re-run (e.g. once more source books are ingested).
    2. A mapping from the Arabic category NAME Phase 0.5 assigned
       (e.g. "دعاء") to the short category ID the design system's
       [data-section] CSS tokens expect (e.g. "dua"). See
       CATEGORY_ID_MAP below.

WHEN TO RE-RUN THIS:
  Whenever canonical_entries.json is regenerated (new source books added,
  Phase 0.5 dedup re-run, merge-review items resolved). Re-running is
  SAFE for existing user data because stableKey is derived from
  mergedFromSectionIds, which is stable across re-runs even when the
  sequential entry_XXXX id is not — that's the whole point of Constraint
  in 06-data-model.md. If Phase 0.5 ever starts reassigning
  mergedFromSectionIds too (it should not), stableKey would need a new
  derivation and this comment should be updated to say so loudly.

USAGE:
  python3 scripts/build-data.py [path/to/canonical_entries.json]
  (defaults to ../canonical_entries.json relative to this script if the
  operator drops an updated copy next to the project; otherwise pass the
  path explicitly.)
"""
import json
import hashlib
import re
import sys
import os

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)

DEFAULT_SRC = os.path.join(PROJECT_ROOT, 'canonical_entries.json')
SRC = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_SRC

OUT_ENTRIES = os.path.join(PROJECT_ROOT, 'data', 'entries.json')
OUT_BOOKS = os.path.join(PROJECT_ROOT, 'data', 'books.json')
OUT_CATS = os.path.join(PROJECT_ROOT, 'data', 'categories.json')

# Category name (Arabic, as Phase 0.5 wrote it) -> short id used by the
# design system's [data-section] CSS tokens (01-design-system.md).
#
# FLAGGED DISCREPANCY (see ARCHITECTURE.md "Open Questions"): the actual
# data uses the singular "تعقيب" (10 entries), while the spec's taxonomy
# list (00-overview.md Section 3) writes the plural "تعقيبات". Mapped to
# the same "taaqib" id either way; the UI displays the spec's plural form
# since that's the confirmed final taxonomy label.
CATEGORY_ID_MAP = {
    'دعاء': 'dua',
    'زيارة': 'ziyara',
    'صلاة': 'salat',
    'عمل': 'aamal',
    'مناجاة': 'munajat',
    'تعقيب': 'taaqib',
}
CATEGORY_LABEL_MAP = {
    'dua': 'دعاء',
    'ziyara': 'زيارة',
    'salat': 'صلاة',
    'aamal': 'عمل',
    'munajat': 'مناجاة',
    'taaqib': 'تعقيبات',
}
CATEGORY_ORDER = ['dua', 'ziyara', 'salat', 'aamal', 'munajat', 'taaqib']
UNCATEGORIZED_ID = 'uncategorized'


def normalize_diacritics(text):
    """Strip Arabic harakat/tatweel — used both for the search-index body
    text and as the fallback input to stable_key() when
    mergedFromSectionIds is unavailable."""
    if not text:
        return ''
    text = re.sub(r'[\u0617-\u061A\u064B-\u0652\u0670\u06D6-\u06ED\u0640]', '', text)
    text = re.sub(r'\s+', ' ', text).strip()
    return text


def stable_key(entry):
    sec_ids = entry.get('mergedFromSectionIds') or []
    if sec_ids:
        joined = '|'.join(sorted(sec_ids))
        return 'sk_' + hashlib.sha1(joined.encode('utf-8')).hexdigest()[:16]
    norm = normalize_diacritics(entry.get('canonicalBodyText') or '')
    return 'sk_' + hashlib.sha1(norm.encode('utf-8')).hexdigest()[:16]


def main():
    with open(SRC, 'r', encoding='utf-8') as f:
        raw = json.load(f)

    books = {}
    categories_count = {}
    out_entries = []

    for e in raw:
        cat_name = e.get('category')
        needs_review = bool(e.get('categoryNeedsReview')) or cat_name is None
        if needs_review:
            cat_id = UNCATEGORIZED_ID
        else:
            cat_id = CATEGORY_ID_MAP.get(cat_name, UNCATEGORIZED_ID)

        categories_count[cat_id] = categories_count.get(cat_id, 0) + 1
        sk = stable_key(e)

        for s in e.get('sources', []):
            bid = s['bookId']
            if bid not in books:
                books[bid] = {'id': bid, 'title': s.get('bookTitle', bid), 'entryCount': 0, 'categoryBreakdown': {}}
            books[bid]['entryCount'] += 1
            # categoryBreakdown powers Phase 2's Books tab "by category
            # composition" sort option (03-books-and-search.md) — not in
            # Phase 0.5's raw shape, so it's derived here at build time
            # rather than added as a second ad-hoc computation in the app.
            books[bid]['categoryBreakdown'][cat_id] = books[bid]['categoryBreakdown'].get(cat_id, 0) + 1

        out_entries.append({
            'id': e['id'],
            'stableKey': sk,
            'canonicalTitle': e.get('canonicalTitle') or '(بدون عنوان)',
            'titleSource': e.get('titleSource'),
            'categoryId': cat_id,
            'categoryNeedsReview': needs_review,
            'categoryRaw': cat_name,
            'bodyText': normalize_diacritics(e.get('canonicalBodyText') or ''),
            'canonicalBodyText': e.get('canonicalBodyText') or '',
            'sources': [
                {'bookId': s['bookId'], 'bookTitle': s.get('bookTitle'), 'originalTitle': s.get('originalTitle')}
                for s in e.get('sources', [])
            ],
            'sourceCount': len(e.get('sources') or []),
            'isMerged': bool(e.get('isMerged')),
            'variantMarkers': e.get('variantMarkers') or [],
            # Phase 3: repetitionMarkers[] now carry the data-repair pass's
            # resolutionMethod/needsManualPlacement/placementConfidence
            # fields (see ARCHITECTURE.md). Passed through as-is; the Reader
            # consumes charOffset+resolutionMethod directly instead of
            # re-scanning text for "[تكرار: N]" tags at render time.
            'repetitionMarkers': e.get('repetitionMarkers') or [],
            # Phase 2 fix: these two fields exist in canonical_entries.json
            # (Phase 0.5's raw output) but were previously dropped here by
            # mistake. The Reader needs wordLevelDiffReliable to know when
            # to de-emphasize variantMarkers (8 of the 17 marked entries
            # have unreliable word-level diffs, per Phase 0.5's own
            # caveat) — see 05-reader.md "Narration Variant Markers".
            'wordLevelDiffReliable': e.get('wordLevelDiffReliable') if 'wordLevelDiffReliable' in e else None,
            'wordLevelDiffCaveat': e.get('wordLevelDiffCaveat'),
        })

    os.makedirs(os.path.dirname(OUT_ENTRIES), exist_ok=True)

    with open(OUT_ENTRIES, 'w', encoding='utf-8') as f:
        json.dump(out_entries, f, ensure_ascii=False)

    books_list = sorted(books.values(), key=lambda b: -b['entryCount'])
    with open(OUT_BOOKS, 'w', encoding='utf-8') as f:
        json.dump(books_list, f, ensure_ascii=False, indent=2)

    cats_out = [
        {'id': cid, 'name': CATEGORY_LABEL_MAP[cid], 'count': categories_count.get(cid, 0)}
        for cid in CATEGORY_ORDER
    ]
    cats_out.append({'id': UNCATEGORIZED_ID, 'name': 'غير مصنف', 'count': categories_count.get(UNCATEGORIZED_ID, 0)})
    with open(OUT_CATS, 'w', encoding='utf-8') as f:
        json.dump(cats_out, f, ensure_ascii=False, indent=2)

    print(f'Entries written: {len(out_entries)}')
    print(f'Categories: {cats_out}')
    print(f'Books: {len(books_list)}')


if __name__ == '__main__':
    main()
