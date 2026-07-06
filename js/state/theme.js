// Theme (dark/light) toggle. Dark is the default/primary per design system.
// Persisted to localStorage (small UI preference — not user content data,
// so it does not need the stable-key / IndexedDB treatment that
// favorites/progress require; see storage.js for that).

const KEY = 'mishkah.theme';
const listeners = new Set();

function readInitial() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch (e) { /* localStorage unavailable — fall back silently */ }
  return 'dark';
}

let current = readInitial();

function apply() {
  if (current === 'light') {
    document.documentElement.setAttribute('data-theme', 'light');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

export function getTheme() {
  return current;
}

export function toggleTheme() {
  current = current === 'dark' ? 'light' : 'dark';
  apply();
  try { localStorage.setItem(KEY, current); } catch (e) {}
  listeners.forEach((fn) => fn(current));
}

export function subscribeTheme(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

apply();
