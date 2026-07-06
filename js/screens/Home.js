import { iconMarkup } from '../utils/icons.js';
import { getCategories, getCategoryById, getEntriesByCategory, getEntryByStableKey, getSpecialOccasionEntries } from '../data/content.js';
import { hasTaskMetadata } from '../data/tasks.js';
import { getRefreshBannerItem } from '../data/refreshBanner.js';
import { enterCategory } from '../state/context.js';
import { getAllReadingProgress, resetReadingProgress } from '../state/storage.js';
import { getTodayHijri, formatHijri, loadHijriOffset } from '../state/hijri.js';
import { progressRingMarkup } from '../components/ProgressRing.js';
import { navigate, navigateToEntry } from '../router.js';

// Category tile icon mapping (Lucide-style, per data-section). Chosen for
// legibility at a glance, not meant to be doctrinally significant.
const CATEGORY_ICONS = {
  dua: 'sparkle',
  ziyara: 'compass',
  salat: 'moonStar',
  aamal: 'listChecks',
  munajat: 'moon',
  taaqib: 'bookmark',
  uncategorized: 'layers',
};

function renderCategoriesGrid(container) {
  const categories = getCategories();
  container.innerHTML = categories.map((c) => `
    <div class="portal category-portal" data-section="${c.id}" data-cat="${c.id}">
      <div class="portal-bg"></div>
      <div class="portal-orb"></div>
      <div class="cat-icon">${iconMarkup(CATEGORY_ICONS[c.id] || 'sparkle')}</div>
      <div class="cat-name ui-label">${c.name}</div>
      <div class="cat-count ui-label">${c.count}</div>
    </div>
  `).join('');

  container.querySelectorAll('[data-cat]').forEach((tile) => {
    tile.addEventListener('click', () => {
      enterCategory(tile.dataset.cat);
      navigate('home');
    });
  });
}

// ---------------------------------------------------------------------
// Category Context view: once enterCategory(categoryId) has been called,
// the Home tab (still the same route) shows this category's own entries
// instead of the Categories Grid + widgets. Mirrors Books.js's
// createBookContextScreen exactly — same pattern, same reason (context
// change doesn't touch the URL hash, so main.js's subscribeContext swap
// is what actually shows something different on screen; before this fix
// enterCategory() only re-themed the app and left the grid visible,
// which read as "nothing happened" to the user).
// ---------------------------------------------------------------------
export function createCategoryContextScreen(categoryId) {
  const el = document.createElement('div');
  el.className = 'screen page-enter content-area category-context-screen';

  const category = getCategoryById(categoryId);
  const entries = getEntriesByCategory(categoryId);

  el.innerHTML = `
    <div class="section-sub ui-label" style="margin-bottom:14px;">${entries.length} مدخلة في هذا القسم</div>
    <div class="book-entry-list">
      ${entries.map((e) => `
        <div class="card book-entry-item" data-entry="${e.id}">
          <div class="item-bar" data-section="${categoryId}"></div>
          <div class="bei-title ar-text" style="font-size:14.5px;line-height:1.5;">${e.canonicalTitle}</div>
          ${e.sourceCount > 1 ? `<span class="ac-chip">${e.sourceCount} مصادر</span>` : ''}
        </div>
      `).join('')}
    </div>
    ${entries.length === 0 ? `
      <div class="empty-state">
        <div class="empty-icon">${iconMarkup(CATEGORY_ICONS[categoryId] || 'sparkle')}</div>
        <div class="ui-label">لا توجد مدخلات بهذا القسم بعد.</div>
      </div>
    ` : ''}
  `;

  el.querySelectorAll('[data-entry]').forEach((card) => {
    card.addEventListener('click', () => navigateToEntry(card.dataset.entry));
  });

  return el;
}

async function renderRefreshBanner(container) {
  const item = await getRefreshBannerItem();
  if (!item) {
    container.style.display = 'none';
    return;
  }
  container.style.display = 'flex';
  container.dataset.section = item.categoryId;
  container.innerHTML = `
    <div class="ico ac" style="flex-shrink:0;">${iconMarkup('heart')}</div>
    <div class="rb-body">
      <div class="ui-label" style="color:var(--t3);font-size:11px;">${item.label}</div>
      <div class="ar-text" style="font-size:13.5px;color:var(--t1);">${item.title}</div>
    </div>
    <button class="ico rb-close" aria-label="إغلاق">${iconMarkup('x')}</button>
  `;
  container.querySelector('.rb-close').addEventListener('click', (evt) => {
    evt.stopPropagation();
    container.style.display = 'none';
  });
  container.addEventListener('click', () => navigateToEntry(item.entryId));
}

function renderOccasions(container) {
  const occasionEntries = getSpecialOccasionEntries().slice(0, 12);
  if (occasionEntries.length === 0) {
    container.parentElement.style.display = 'none';
    return;
  }
  container.innerHTML = occasionEntries.map((e) => `
    <div class="card occasion-card" data-section="${e.categoryId}" data-entry="${e.id}">
      <div class="oc-label ui-label">مناسبة</div>
      <div class="oc-title ar-text" style="font-size:14px;line-height:1.5;">${e.canonicalTitle}</div>
      <div class="oc-cat ui-label">${e.categoryId}</div>
    </div>
  `).join('');

  container.querySelectorAll('[data-entry]').forEach((card) => {
    card.addEventListener('click', () => {
      navigateToEntry(card.dataset.entry);
    });
  });
}

async function renderResume(container, emptyEl) {
  const progressRows = await getAllReadingProgress();
  if (!progressRows.length) {
    container.style.display = 'none';
    emptyEl.style.display = 'flex';
    return;
  }
  container.style.display = 'flex';
  emptyEl.style.display = 'none';

  const rows = progressRows
    .sort((a, b) => b.lastReadAt - a.lastReadAt)
    .slice(0, 5)
    .map((row) => ({ row, entry: getEntryByStableKey(row.stableKey) }))
    .filter((x) => x.entry);

  container.innerHTML = rows.map(({ row, entry }) => `
    <div class="card resume-item" data-section="${entry.categoryId}" data-stable-key="${entry.stableKey}">
      <div class="item-bar"></div>
      <div class="ri-body">
        <div class="ri-title ui-label">${entry.canonicalTitle}</div>
        <div class="ri-meta ui-label">${Math.round(row.percent)}% مكتمل</div>
      </div>
      ${progressRingMarkup(row.percent)}
      <button class="ico ri-reset" data-reset="${row.stableKey}" aria-label="تصفير التقدم">${iconMarkup('rotateCcw')}</button>
    </div>
  `).join('');

  container.querySelectorAll('[data-stable-key]').forEach((card) => {
    card.addEventListener('click', () => {
      // Phase 2: resume items now open directly into the Reader, picking
      // up right where reading progress left off (Reader.js restores
      // scrollY from the same readingProgress row this card is built
      // from). This was a dead click in Phase 1 since the Reader didn't
      // exist; only the reset button worked.
      navigateToEntry(getEntryByStableKey(card.dataset.stableKey).id);
    });
  });
  container.querySelectorAll('[data-reset]').forEach((btn) => {
    btn.addEventListener('click', async (evt) => {
      evt.stopPropagation();
      const key = btn.dataset.reset;
      // eslint-disable-next-line no-alert
      const confirmed = window.confirm('هل تريد تصفير نسبة التقدم في القراءة لهذه المدخلة؟');
      if (!confirmed) return;
      await resetReadingProgress(key);
      renderResume(container, emptyEl);
    });
  });
}

export function createHomeScreen() {
  const el = document.createElement('div');
  el.className = 'screen page-enter home-scroll content-area';

  el.innerHTML = `
    <div class="summary-widget" data-action="open-tasks">
      <div>
        <div class="sw-date ui-label" id="swDate">…</div>
        <div class="sw-main ui-label" id="swMain">أعمال اليوم</div>
      </div>
      <div class="sw-chevron">${iconMarkup('chevronLeft')}</div>
    </div>

    <div class="card refresh-banner" id="refreshBanner" style="display:none;cursor:pointer;"></div>

    <div class="section-title ui-label">${iconMarkup('layers')} الأقسام</div>
    <div class="categories-grid" id="categoriesGrid"></div>

    <div id="occasionsWrap">
      <div class="section-title ui-label">${iconMarkup('sparkle')} المناسبات الخاصة</div>
      <div class="section-sub ui-label">أعمال وأدعية مرتبطة بأوقات ومناسبات محددة — يمكنك تصفحها في أي وقت.</div>
      <div class="occasions-strip" id="occasionsStrip"></div>
    </div>

    <div class="section-title ui-label">${iconMarkup('bookmark')} متابعة القراءة</div>
    <div class="resume-list" id="resumeList"></div>
    <div class="empty-state" id="resumeEmpty" style="display:none;">
      <div class="empty-icon">${iconMarkup('bookmark')}</div>
      <div class="ui-label">لم تبدأ بقراءة أي شيء بعد. عندما تفتح مدخلة وتبدأ القراءة، ستظهر هنا لتكمل من حيث توقفت.</div>
    </div>
  `;

  el.querySelector('[data-action="open-tasks"]').addEventListener('click', () => navigate('tasks'));

  renderCategoriesGrid(el.querySelector('#categoriesGrid'));
  renderRefreshBanner(el.querySelector('#refreshBanner'));
  renderOccasions(el.querySelector('#occasionsStrip'));
  renderResume(el.querySelector('#resumeList'), el.querySelector('#resumeEmpty'));

  (async () => {
    await loadHijriOffset();
    const h = getTodayHijri();
    el.querySelector('#swDate').textContent = formatHijri(h);
    // Never claims a task count that doesn't exist — see js/data/tasks.js
    // header for why no taskMetadata is available yet.
    el.querySelector('#swMain').textContent = hasTaskMetadata()
      ? 'أعمال اليوم'
      : 'التقويم الهجري — اضغط لعرض التفاصيل';
  })();

  return el;
}
