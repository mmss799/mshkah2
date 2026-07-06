import { iconMarkup } from '../utils/icons.js';

// books/search were removed from here in Phase 2 (real screens: Books.js,
// Search.js); favorites/tasks were removed in Phase 3 (real screens:
// Favorites.js, Tasks.js) — all 5 tabs now route to real screens in
// main.js. This file is kept only as a generic fallback for any future
// route that doesn't have a screen yet.
const STUB_CONFIG = {};

export function createStubScreen(tabId) {
  const cfg = STUB_CONFIG[tabId] || { icon: 'construction', title: '', phase: 'مرحلة قادمة' };
  const el = document.createElement('div');
  el.className = 'screen page-enter content-area';
  el.innerHTML = `
    <div class="stub-screen">
      <div class="stub-icon">${iconMarkup(cfg.icon)}</div>
      <div class="stub-title ui-label">${cfg.title}</div>
      <div class="stub-sub ui-label">قيد التطوير — سيتم بناء هذا القسم بالكامل في ${cfg.phase}.</div>
    </div>
  `;
  return el;
}
