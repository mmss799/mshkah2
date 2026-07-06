// ==========================================================================
// Books tab (الكتب) — per 03-books-and-search.md "Books Tab".
//
// - Grid of all books, UNIFIED NEUTRAL THEME (not per-book accent colors,
//   per spec's explicit rationale — 16 distinct colors would be chaotic).
//   This screen never sets [data-section] to anything but 'books'/nothing;
//   individual tiles do not carry per-book accents.
// - Drag-and-drop reordering, persisted via storage.js settings.bookOrder
//   (extends Phase 1's existing settings blob — no parallel mechanism).
// - Secondary sort modes: custom (drag order), alphabetical, recently
//   opened (from readingProgress), by category composition.
// - Tapping a book calls enterBook(bookId) (already implemented in
//   context.js since Phase 1) then navigates to a book-scoped view of its
//   entries grouped by category.
// ==========================================================================

import { iconMarkup } from '../utils/icons.js';
import { getBooks, getCategories, getEntriesByBook } from '../data/content.js';
import { enterBook, enterCategory, getContext, subscribe as subscribeContext } from '../state/context.js';
import { getSetting, setSetting, getAllReadingProgress } from '../state/storage.js';
import { navigate, navigateToEntry } from '../router.js';

const SORT_LABELS = {
  custom: 'ترتيبي الخاص',
  alpha: 'أبجديًا',
  recent: 'الأحدث فتحًا',
  category: 'حسب التصنيف',
};

async function loadBookOrderState() {
  const bookOrder = (await getSetting('bookOrder')) || [];
  const bookSort = (await getSetting('bookSort')) || 'custom';
  return { bookOrder, bookSort };
}

function applySort(books, sort, bookOrder, recencyMap) {
  const list = [...books];
  if (sort === 'alpha') {
    // Arabic-aware sort via localeCompare with the 'ar' locale.
    list.sort((a, b) => a.title.localeCompare(b.title, 'ar'));
  } else if (sort === 'recent') {
    list.sort((a, b) => (recencyMap.get(b.id) || 0) - (recencyMap.get(a.id) || 0));
  } else if (sort === 'category') {
    // Sort by each book's dominant category (largest share), then by name,
    // so books with a similar "flavor" cluster together.
    const dominant = (b) => {
      const bd = b.categoryBreakdown || {};
      const entries = Object.entries(bd);
      if (!entries.length) return 'zzz';
      entries.sort((x, y) => y[1] - x[1]);
      return entries[0][0];
    };
    list.sort((a, b) => dominant(a).localeCompare(dominant(b)) || a.title.localeCompare(b.title, 'ar'));
  } else {
    // 'custom': respect bookOrder array, unknown/new books appended at end
    // in their natural (data) order.
    const orderIndex = new Map(bookOrder.map((id, i) => [id, i]));
    list.sort((a, b) => {
      const ai = orderIndex.has(a.id) ? orderIndex.get(a.id) : Infinity;
      const bi = orderIndex.has(b.id) ? orderIndex.get(b.id) : Infinity;
      if (ai !== bi) return ai - bi;
      return 0;
    });
  }
  return list;
}

function categoryChipsMarkup(book, categories) {
  const bd = book.categoryBreakdown || {};
  const byId = new Map(categories.map((c) => [c.id, c]));
  const entries = Object.entries(bd).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return entries.map(([catId, count]) => {
    const cat = byId.get(catId);
    const name = cat ? cat.name : catId;
    return `<span class="ac-chip book-cat-chip" data-chip-cat="${catId}">${name} · ${count}</span>`;
  }).join('');
}

export function createBooksScreen() {
  const el = document.createElement('div');
  el.className = 'screen page-enter content-area books-screen';
  el.innerHTML = `
    <div class="books-toolbar">
      <button class="ico" data-action="toggle-sort" aria-label="خيارات الترتيب">${iconMarkup('arrowUpDown')}</button>
      <div class="books-sort-label ui-label" data-el="sortLabel"></div>
    </div>
    <div class="sort-options" id="sortOptions" style="display:none;">
      ${Object.entries(SORT_LABELS).map(([key, label]) => `
        <button class="sort-option ui-label" data-sort="${key}">${label}</button>
      `).join('')}
    </div>
    <div class="books-grid" id="booksGrid"></div>
    <div class="section-sub ui-label" id="dragHint" style="margin-top:6px;">
      نصيحة: في وضع «ترتيبي الخاص» يمكنك سحب أي كتاب لإعادة ترتيبه.
    </div>
  `;

  const grid = el.querySelector('#booksGrid');
  const sortOptionsEl = el.querySelector('#sortOptions');
  const sortLabelEl = el.querySelector('[data-el="sortLabel"]');
  const dragHint = el.querySelector('#dragHint');

  let state = { bookOrder: [], bookSort: 'custom' };
  let dragSrcId = null;

  async function render() {
    const books = getBooks();
    const categories = getCategories();
    const progressRows = await getAllReadingProgress();
    const recencyMap = new Map();
    // We only have stableKey on progress rows, not bookId directly; use
    // the entry's sources to attribute recency to whichever book(s)
    // contain that entry (an entry can appear in >1 book).
    if (progressRows.length) {
      const { getEntryByStableKey } = await import('../data/content.js');
      for (const row of progressRows) {
        const entry = getEntryByStableKey(row.stableKey);
        if (!entry) continue;
        for (const src of entry.sources || []) {
          const prev = recencyMap.get(src.bookId) || 0;
          if (row.lastReadAt > prev) recencyMap.set(src.bookId, row.lastReadAt);
        }
      }
    }

    const sorted = applySort(books, state.bookSort, state.bookOrder, recencyMap);
    sortLabelEl.textContent = SORT_LABELS[state.bookSort];
    dragHint.style.display = state.bookSort === 'custom' ? 'block' : 'none';

    grid.innerHTML = sorted.map((book) => `
      <div class="card book-tile" data-book="${book.id}" draggable="${state.bookSort === 'custom'}">
        ${state.bookSort === 'custom' ? `<span class="book-drag-handle">${iconMarkup('gripVertical')}</span>` : ''}
        <div class="book-tile-icon">${iconMarkup('bookOpen')}</div>
        <div class="book-tile-title ar-text" style="font-size:15px;line-height:1.5;">${book.title}</div>
        <div class="book-tile-count ui-label">${book.entryCount} مدخلة</div>
        <div class="book-tile-chips">${categoryChipsMarkup(book, categories)}</div>
      </div>
    `).join('');

    grid.querySelectorAll('[data-book]').forEach((tile) => {
      tile.addEventListener('click', (evt) => {
        if (evt.target.closest('.book-drag-handle')) return;
        enterBook(tile.dataset.book);
        navigate('books');
      });
    });

    if (state.bookSort === 'custom') {
      wireDragAndDrop(sorted);
    }
  }

  function wireDragAndDrop(currentList) {
    const tiles = Array.from(grid.querySelectorAll('[data-book]'));
    tiles.forEach((tile) => {
      tile.addEventListener('dragstart', () => {
        dragSrcId = tile.dataset.book;
        tile.classList.add('dragging');
      });
      tile.addEventListener('dragend', () => {
        tile.classList.remove('dragging');
        dragSrcId = null;
      });
      tile.addEventListener('dragover', (e) => {
        e.preventDefault();
      });
      tile.addEventListener('drop', async (e) => {
        e.preventDefault();
        const targetId = tile.dataset.book;
        if (!dragSrcId || dragSrcId === targetId) return;
        const ids = currentList.map((b) => b.id);
        const from = ids.indexOf(dragSrcId);
        const to = ids.indexOf(targetId);
        ids.splice(to, 0, ids.splice(from, 1)[0]);
        state.bookOrder = ids;
        await setSetting('bookOrder', ids);
        render();
      });
    });
  }

  el.querySelector('[data-action="toggle-sort"]').addEventListener('click', () => {
    sortOptionsEl.style.display = sortOptionsEl.style.display === 'none' ? 'flex' : 'none';
  });

  el.querySelectorAll('[data-sort]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.bookSort = btn.dataset.sort;
      await setSetting('bookSort', state.bookSort);
      // Seed bookOrder the first time the user switches to 'custom' so
      // dragging starts from the currently-visible order rather than the
      // raw data order.
      if (state.bookSort === 'custom' && state.bookOrder.length === 0) {
        state.bookOrder = getBooks().map((b) => b.id);
        await setSetting('bookOrder', state.bookOrder);
      }
      sortOptionsEl.style.display = 'none';
      render();
    });
  });

  (async () => {
    state = await loadBookOrderState();
    render();
  })();

  return el;
}

// ---------------------------------------------------------------------
// Book Context view: once enterBook(bookId) has been called, the Books
// tab (still the same route) shows this book's own entries grouped by
// category, instead of the books grid. AppHeader already shows the book
// title as a persistent header (Phase 1's context.js + AppHeader.js).
// ---------------------------------------------------------------------
export function createBookContextScreen(bookId) {
  const el = document.createElement('div');
  el.className = 'screen page-enter content-area book-context-screen';

  const entries = getEntriesByBook(bookId);
  const categories = getCategories();
  const byCategory = new Map();
  for (const e of entries) {
    if (!byCategory.has(e.categoryId)) byCategory.set(e.categoryId, []);
    byCategory.get(e.categoryId).push(e);
  }

  const sections = categories
    .filter((c) => byCategory.has(c.id))
    .map((c) => ({ cat: c, list: byCategory.get(c.id) }));

  el.innerHTML = `
    <div class="section-sub ui-label" style="margin-bottom:14px;">${entries.length} مدخلة في هذا الكتاب</div>
    ${sections.map(({ cat, list }) => `
      <div class="section-title ui-label book-ctx-section-title">
        <span class="book-ctx-dot"></span> ${cat.name}
        <span class="ui-label" style="color:var(--t3);font-weight:400;">(${list.length})</span>
      </div>
      <div class="book-entry-list">
        ${list.map((e) => `
          <div class="card book-entry-item" data-entry="${e.id}">
            <div class="item-bar"></div>
            <div class="bei-title ar-text" style="font-size:14.5px;line-height:1.5;">${e.canonicalTitle}</div>
            ${e.sourceCount > 1 ? `<span class="ac-chip">${e.sourceCount} مصادر</span>` : ''}
          </div>
        `).join('')}
      </div>
    `).join('')}
    ${sections.length === 0 ? `
      <div class="empty-state">
        <div class="empty-icon">${iconMarkup('bookOpen')}</div>
        <div class="ui-label">لا توجد مدخلات لهذا الكتاب بعد.</div>
      </div>
    ` : ''}
  `;

  el.querySelectorAll('[data-entry]').forEach((card) => {
    card.addEventListener('click', () => navigateToEntry(card.dataset.entry));
  });

  return el;
}
