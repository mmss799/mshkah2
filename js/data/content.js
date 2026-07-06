// ==========================================================================
// Content loading — bundled offline data, never fetched from a remote
// server at runtime (per Constraint 1). entries.json / categories.json /
// books.json are produced at build time (see /scripts/build-data.py) from
// Phase 0.5's canonical_entries.json and shipped inside the app bundle, so
// first run works with zero network activity. The service worker also
// precaches these files as a defense-in-depth (see sw.js).
// ==========================================================================

let _entries = null;
let _categories = null;
let _books = null;

async function fetchJSON(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Failed to load ${path}: ${res.status}`);
  return res.json();
}

export async function loadContent() {
  if (_entries && _categories && _books) {
    return { entries: _entries, categories: _categories, books: _books };
  }
  const [entries, categories, books] = await Promise.all([
    fetchJSON('./data/entries.json'),
    fetchJSON('./data/categories.json'),
    fetchJSON('./data/books.json'),
  ]);
  _entries = entries;
  _categories = categories;
  _books = books;
  return { entries, categories, books };
}

export function getEntries() { return _entries || []; }
export function getCategories() { return _categories || []; }
export function getBooks() { return _books || []; }

export function getEntryById(id) {
  return (_entries || []).find((e) => e.id === id);
}

export function getEntryByStableKey(stableKey) {
  return (_entries || []).find((e) => e.stableKey === stableKey);
}

export function getCategoryById(id) {
  return (_categories || []).find((c) => c.id === id);
}

export function getEntriesByCategory(categoryId) {
  return (_entries || []).filter((e) => e.categoryId === categoryId);
}

export function getBookById(bookId) {
  return (_books || []).find((b) => b.id === bookId);
}

// Entries that have at least one source in the given book. Used by Book
// Context (03-books-and-search.md): "Search and Favorites are now scoped
// to show only content from this specific book."
export function getEntriesByBook(bookId) {
  return (_entries || []).filter((e) => (e.sources || []).some((s) => s.bookId === bookId));
}

// --------------------------------------------------------------------------
// Special-occasions lookup (Home screen Section 2.1, "المناسبات الخاصة").
//
// PHASE 3 UPDATE: Phase 1 shipped a title-keyword heuristic here as an
// explicitly-flagged placeholder ("Phase 3, which owns the real Hijri
// calendar + task pipeline, should replace this heuristic with a real
// taskMetadata.isSpecialOccasion lookup once that data exists" — Phase 1
// ARCHITECTURE.md). That data still does not exist: canonical_entries.json
// has no taskMetadata field anywhere (verified across all 749 entries this
// session). Per spec's Home Screen Section 2.1: "a placeholder/heuristic
// version... is acceptable only as a temporary visual stand-in, NEVER
// shipped as final" — so rather than continuing to ship the heuristic,
// this now does the real lookup (which correctly returns nothing until
// taskMetadata is populated by a future Phase 0.5 pass), and the
// Home/Tasks screens show an honest "no data source yet" state instead of
// a guessed list. See js/data/tasks.js header for the full rationale and
// the exact shape this will read once the data exists.
// --------------------------------------------------------------------------
export function getSpecialOccasionEntries() {
  return (_entries || []).filter((e) => e.taskMetadata && e.taskMetadata.isSpecialOccasion);
}

// --------------------------------------------------------------------------
// Standalone Tasbih detection (05-reader.md "Contextual Tasbih", second
// bullet: "some tasbih texts... are their own complete Entry... not from a
// 'tasbih' category tile, since none exists").
//
// FLAGGED IN ARCHITECTURE.md, same caveat as getSpecialOccasionEntries:
// canonical_entries.json has no explicit "this entry IS a tasbih" flag, so
// this is a conservative title heuristic (the title must clearly NAME a
// named tasbih, e.g. "تسبيح الزهراء", not just mention the word تسبيح in
// passing — entry_0396/entry_0707 mention تسبيح contextually but are not
// themselves tasbih texts, so a blanket substring match would misfire).
// Phase 3+ should replace this with a real Phase 0.5 flag if one is added.
// --------------------------------------------------------------------------
const STANDALONE_TASBIH_TITLE_RE = /تسبيح\s+(ال)?زهراء|تسبيح\s+فاطمة/;

export function isStandaloneTasbihEntry(entry) {
  if (!entry) return false;
  return STANDALONE_TASBIH_TITLE_RE.test(entry.canonicalTitle || '');
}
