import { iconMarkup } from '../utils/icons.js';
import { getCategories } from '../data/content.js';
import { getContext, isInContext, enterCategory, exitContext, subscribe as subscribeContext } from '../state/context.js';
import { getPinnedShortcuts } from '../state/storage.js';
import { navigate } from '../router.js';

// Side drawer, opens from the RIGHT edge (RTL) per motion spec
// (translateX 110% -> 0, --ts). Three sections top to bottom:
//   1. Quick-jump shortcuts (dynamic, from real categories)
//   2. User-defined shortcuts (stub/empty-state for Phase 1)
//   3. Exit Context button (always visible, enabled only inside a context)

export function createDrawer() {
  const scrim = document.createElement('div');
  scrim.className = 'drawer-scrim';

  const el = document.createElement('aside');
  el.className = 'drawer';

  let pinned = [];

  async function loadPinned() {
    pinned = await getPinnedShortcuts();
    render();
  }

  function close() {
    el.classList.remove('on');
    scrim.classList.remove('on');
  }

  function open() {
    render();
    el.classList.add('on');
    scrim.classList.add('on');
  }

  function render() {
    const categories = getCategories().filter((c) => c.id !== 'uncategorized');
    const ctx = getContext();
    const exitEnabled = isInContext();

    el.innerHTML = `
      <div class="drawer-header">
        <div class="dh-title ui-label">مشكاة</div>
        <button class="ico" data-action="close" aria-label="إغلاق">${iconMarkup('x')}</button>
      </div>
      <div class="drawer-body">
        <div class="drawer-section">
          <div class="drawer-section-label ui-label">التنقل السريع</div>
          ${categories.map((c) => `
            <button class="drawer-item" data-nav-category="${c.id}">
              <span class="di-dot" data-section-dot="${c.id}"></span>
              <span class="di-label ui-label">${c.name}</span>
              <span class="di-count ui-label">${c.count}</span>
            </button>
          `).join('')}
          <button class="drawer-item" data-nav-category="uncategorized">
            <span class="di-dot" style="background:var(--t3)"></span>
            <span class="di-label ui-label">غير مصنف</span>
          </button>
        </div>
        <div class="drawer-section">
          <div class="drawer-section-label ui-label">اختصاراتي</div>
          ${pinned.length === 0
            ? `<div class="drawer-empty ui-label">لا توجد اختصارات محفوظة بعد. يمكنك تثبيت قسم أو كتاب أو مدخلة هنا لاحقًا.</div>`
            : pinned.map((p) => `
                <button class="drawer-item" data-pinned-id="${p.id}">
                  <span class="di-icon">${iconMarkup('pin')}</span>
                  <span class="di-label ui-label">${p.label || p.refId}</span>
                </button>
              `).join('')}
        </div>
      </div>
      <div class="drawer-footer">
        <button class="exit-context-btn" data-action="exit" ${exitEnabled ? '' : 'disabled'}>
          ${iconMarkup('logOut')}
          <span class="ui-label">الخروج من السياق الحالي</span>
        </button>
      </div>
    `;

    // Color the quick-jump dots with each category's own accent, regardless
    // of current global [data-section] attribute on <html>.
    el.querySelectorAll('[data-section-dot]').forEach((dot) => {
      dot.style.background = `var(--ac)`;
      dot.setAttribute('data-section', dot.dataset.sectionDot);
      // Since CSS vars cascade from the nearest ancestor with [data-section],
      // set it directly on the dot so it picks up its own category's --ac.
    });

    el.querySelector('[data-action="close"]').addEventListener('click', close);
    const exitBtn = el.querySelector('[data-action="exit"]');
    if (exitBtn && exitEnabled) {
      exitBtn.addEventListener('click', () => {
        // Phase 2 fix: this used to force navigate('home') unconditionally,
        // which made sense in Phase 1 when Books/Search were stubs (there
        // was nowhere else meaningful to land), but now actively breaks
        // "exit a book context while staying on the Books tab" — exiting
        // context should return to the GLOBAL view of wherever the user
        // currently is, not yank them to a different tab entirely.
        exitContext();
        close();
      });
    }
    el.querySelectorAll('[data-nav-category]').forEach((btn) => {
      btn.addEventListener('click', () => {
        enterCategory(btn.dataset.navCategory);
        close();
        navigate('home');
      });
    });
  }

  scrim.addEventListener('click', close);
  subscribeContext(render);
  loadPinned();

  return { scrim, el, open, close };
}
