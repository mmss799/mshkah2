// ==========================================================================
// Contextual Scoping — the app's architectural backbone.
// Per MISHKAH_SPEC.md 00-overview.md Section 4.
//
// At any time the app is in EXACTLY one context:
//   { kind: 'global' }
//   { kind: 'category', id: '<categoryId>' }
//   { kind: 'book', id: '<bookId>' }
//
// This is the ONLY place context lives. Every component that needs to know
// "what context am I in" reads from here (via getContext()/subscribe()),
// never from a prop drilled through several components, and never from a
// second, duplicate piece of state. Changing context here is the single
// action that atomically:
//   1. Updates document.documentElement's [data-section] attribute so the
//      whole app re-themes (CSS handles the actual color transition).
//   2. Notifies subscribers so Search/Favorites screens (Phase 2/3) can
//      re-scope their data queries.
//   3. Updates the Exit Context button's enabled state in the drawer.
// ==========================================================================

const listeners = new Set();

let state = {
  kind: 'global', // 'global' | 'category' | 'book'
  id: null,
};

/** Map a context to the data-section token used by tokens.css */
function sectionForContext(ctx, categoriesById) {
  if (ctx.kind === 'category') {
    return ctx.id; // categoryId IS the data-section token (dua/ziyara/...)
  }
  if (ctx.kind === 'book') {
    return 'books'; // unified neutral "books" theme, not a category accent
  }
  return 'dua'; // global/default: falls back to the first accent, but Home
                // screen itself does not rely on this — individual portals
                // set their own accent via inline data-section wrappers.
}

function applyToDocument() {
  const root = document.documentElement;
  if (state.kind === 'global') {
    // Global/Home screen has no single accent; category tiles/resume items
    // each carry their own [data-section] wrapper locally. We still clear
    // any leftover section on <html> so nothing "leaks" a stale accent.
    root.removeAttribute('data-section');
  } else if (state.kind === 'category') {
    root.setAttribute('data-section', state.id);
  } else if (state.kind === 'book') {
    root.setAttribute('data-section', 'books');
  }
}

export function getContext() {
  return { ...state };
}

export function isInContext() {
  return state.kind !== 'global';
}

export function enterCategory(categoryId) {
  state = { kind: 'category', id: categoryId };
  applyToDocument();
  emit();
}

export function enterBook(bookId) {
  state = { kind: 'book', id: bookId };
  applyToDocument();
  emit();
}

export function exitContext() {
  state = { kind: 'global', id: null };
  applyToDocument();
  emit();
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  for (const fn of listeners) fn(getContext());
}

// Apply once at boot (idempotent — starts at 'global')
applyToDocument();
