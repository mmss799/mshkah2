// ==========================================================================
// Minimal hash router. Kept intentionally simple (no dependency) — routes
// map 1:1 to the 5 bottom-nav tabs plus category/book context routes.
// Phase 2 adds the Reader route (#/entry/<id>) on top of the same
// mechanism, without replacing it, per Phase 1's note that this was
// designed to be extended, not rewritten.
// ==========================================================================

const listeners = new Set();

const ROUTES = {
  home: '#/home',
  books: '#/books',
  search: '#/search',
  favorites: '#/favorites',
  tasks: '#/tasks',
};

export function navigate(route, params = null) {
  const hash = ROUTES[route] || route;
  const full = params ? `${hash}?${new URLSearchParams(params).toString()}` : hash;
  if (location.hash === full) {
    emit();
  } else {
    location.hash = full;
  }
}

// Reader route: #/entry/<id>[?jump=<charOffset>]
export function navigateToEntry(entryId, { jump } = {}) {
  const hash = `#/entry/${entryId}${jump != null ? `?jump=${jump}` : ''}`;
  if (location.hash === hash) {
    emit();
  } else {
    location.hash = hash;
  }
}

export function currentTab() {
  const hash = location.hash || ROUTES.home;
  if (hash.startsWith('#/entry/')) return 'reader';
  const withoutQuery = hash.split('?')[0];
  const entry = Object.entries(ROUTES).find(([, v]) => withoutQuery === v);
  return entry ? entry[0] : 'home';
}

/** For the reader route, parse out the entryId and optional jump offset. */
export function parseReaderRoute() {
  const hash = location.hash || '';
  const match = hash.match(/^#\/entry\/([^?]+)(?:\?(.*))?$/);
  if (!match) return null;
  const entryId = decodeURIComponent(match[1]);
  const params = new URLSearchParams(match[2] || '');
  const jump = params.has('jump') ? Number(params.get('jump')) : null;
  return { entryId, jump };
}

export function currentQueryParams() {
  const hash = location.hash || '';
  const [, query] = hash.split('?');
  return new URLSearchParams(query || '');
}

export function onRouteChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  const tab = currentTab();
  listeners.forEach((fn) => fn(tab));
}

window.addEventListener('hashchange', emit);

export function initRouter() {
  if (!location.hash) {
    location.hash = ROUTES.home;
  } else {
    emit();
  }
}
