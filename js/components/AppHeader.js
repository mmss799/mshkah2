import { iconMarkup } from '../utils/icons.js';
import { getTheme, toggleTheme, subscribeTheme } from '../state/theme.js';
import { getContext, subscribe as subscribeContext, exitContext } from '../state/context.js';
import { getCategoryById, getBooks } from '../data/content.js';

// Renders the sticky top app header. Title reflects current context:
// global -> app name; category context -> category name + back-to-global;
// book context -> book title (per spec: "A book context additionally shows
// the book title as a persistent header").

export function createAppHeader({ onMenuClick }) {
  const el = document.createElement('header');
  el.className = 'app-header glass themed-transition';

  function render() {
    const ctx = getContext();
    let title = 'مشكاة';
    let showBack = false;

    if (ctx.kind === 'category') {
      const cat = getCategoryById(ctx.id);
      title = cat ? cat.name : 'مشكاة';
      showBack = true;
    } else if (ctx.kind === 'book') {
      const book = getBooks().find((b) => b.id === ctx.id);
      title = book ? book.title : 'مشكاة';
      showBack = true;
    }

    const themeIcon = getTheme() === 'dark' ? iconMarkup('sun') : iconMarkup('moon');

    el.innerHTML = `
      <div class="header-actions">
        <button class="ico" data-action="menu" aria-label="القائمة">${iconMarkup('menu')}</button>
      </div>
      <div class="app-title ui-label">${title}</div>
      <div class="header-actions">
        ${showBack ? `<button class="ico" data-action="back" aria-label="رجوع">${iconMarkup('chevronRight')}</button>` : `<button class="ico" data-action="theme" aria-label="تبديل المظهر">${themeIcon}</button>`}
      </div>
    `;

    el.querySelector('[data-action="menu"]').addEventListener('click', onMenuClick);
    const themeBtn = el.querySelector('[data-action="theme"]');
    if (themeBtn) themeBtn.addEventListener('click', toggleTheme);
    const backBtn = el.querySelector('[data-action="back"]');
    if (backBtn) backBtn.addEventListener('click', exitContext);
  }

  render();
  subscribeTheme(render);
  subscribeContext(render);

  return el;
}
