// ==========================================================================
// Advanced Search (البحث) — per 03-books-and-search.md "Advanced Search".
//
// - Defaults to the CURRENT context (global/category/book) per the
//   Contextual Scoping mechanism, with an explicit override control to
//   broaden to "everywhere" or manually pin a different category/book.
// - Two match modes: Exact (contiguous) / Proximity (any order, same entry).
// - Target: titles only / body only / both.
// - Result navigation: title-match opens reader at top; body-match opens
//   reader jumped to the exact matched location (charOffset via router).
// - Fully offline: see js/search/searchIndex.js.
// ==========================================================================

import { iconMarkup } from '../utils/icons.js';
import { search } from '../search/searchIndex.js';
import { getCategories, getBooks, getCategoryById, getBookById } from '../data/content.js';
import { getContext, subscribe as subscribeContext } from '../state/context.js';
import { getSetting, setSetting } from '../state/storage.js';
import { navigateToEntry } from '../router.js';

function scopeLabel(scope) {
  if (!scope || scope.kind === 'global') return 'كل المحتوى';
  if (scope.kind === 'category') {
    const c = getCategoryById(scope.id);
    return c ? c.name : scope.id;
  }
  if (scope.kind === 'book') {
    const b = getBookById(scope.id);
    return b ? b.title : scope.id;
  }
  return 'كل المحتوى';
}

function highlightSnippet(text, matchStart, matchLen, radius = 60) {
  const start = Math.max(0, matchStart - radius);
  const end = Math.min(text.length, matchStart + matchLen + radius);
  const before = (start > 0 ? '… ' : '') + text.slice(start, matchStart);
  const match = text.slice(matchStart, matchStart + matchLen);
  const after = text.slice(matchStart + matchLen, end) + (end < text.length ? ' …' : '');
  return `${escapeHtml(before)}<mark>${escapeHtml(match)}</mark>${escapeHtml(after)}`;
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function createSearchScreen() {
  const el = document.createElement('div');
  el.className = 'screen page-enter content-area search-screen';

  // Local UI state (mode/target persist across searches in-session;
  // scope override persists via storage.js so it survives navigation).
  let uiState = {
    mode: 'proximity',
    target: 'both',
    scopeOverride: null, // null = follow current context
  };

  el.innerHTML = `
    <div class="search-bar">
      <div class="ico" style="cursor:default;">${iconMarkup('search')}</div>
      <input type="text" id="searchInput" class="search-input ar-text" style="font-size:16px;" placeholder="ابحث في النصوص…" />
      <button class="ico" id="clearBtn" aria-label="مسح" style="display:none;">${iconMarkup('x')}</button>
    </div>

    <div class="search-controls">
      <button class="ac-chip search-scope-btn" id="scopeBtn" data-action="scope">
        ${iconMarkup('filter', 'chip-icon')} <span id="scopeLabel"></span>
      </button>
      <button class="ico" id="optionsBtn" aria-label="خيارات البحث">${iconMarkup('slidersHorizontal')}</button>
    </div>

    <div class="search-options-sheet" id="optionsPanel" style="display:none;">
      <div class="so-group">
        <div class="so-label ui-label">نمط المطابقة</div>
        <div class="so-row">
          <button class="so-btn ui-label" data-mode="proximity">تقارب (أي ترتيب)</button>
          <button class="so-btn ui-label" data-mode="exact">مطابقة تامة</button>
        </div>
      </div>
      <div class="so-group">
        <div class="so-label ui-label">نطاق البحث في النص</div>
        <div class="so-row">
          <button class="so-btn ui-label" data-target="title">العناوين فقط</button>
          <button class="so-btn ui-label" data-target="body">النص فقط</button>
          <button class="so-btn ui-label" data-target="both">كلاهما</button>
        </div>
      </div>
    </div>

    <div class="search-scope-sheet" id="scopePanel" style="display:none;">
      <div class="so-label ui-label">تخصيص نطاق البحث</div>
      <div class="scope-list" id="scopeList"></div>
    </div>

    <div class="search-status ui-label" id="searchStatus"></div>
    <div class="search-results" id="searchResults"></div>
    <div class="empty-state" id="searchEmpty" style="display:none;">
      <div class="empty-icon">${iconMarkup('search')}</div>
      <div class="ui-label">اكتب كلمة أو أكثر للبحث في كل النصوص المتاحة بدون اتصال بالإنترنت.</div>
    </div>
  `;

  const input = el.querySelector('#searchInput');
  const clearBtn = el.querySelector('#clearBtn');
  const optionsBtn = el.querySelector('#optionsBtn');
  const optionsPanel = el.querySelector('#optionsPanel');
  const scopeBtn = el.querySelector('#scopeBtn');
  const scopePanel = el.querySelector('#scopePanel');
  const scopeLabelEl = el.querySelector('#scopeLabel');
  const scopeListEl = el.querySelector('#scopeList');
  const resultsEl = el.querySelector('#searchResults');
  const statusEl = el.querySelector('#searchStatus');
  const emptyEl = el.querySelector('#searchEmpty');

  function effectiveScope() {
    return uiState.scopeOverride || getContext();
  }

  function renderModeTargetButtons() {
    optionsPanel.querySelectorAll('[data-mode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === uiState.mode);
    });
    optionsPanel.querySelectorAll('[data-target]').forEach((b) => {
      b.classList.toggle('active', b.dataset.target === uiState.target);
    });
  }

  function renderScopeList() {
    const categories = getCategories().filter((c) => c.id !== 'uncategorized');
    const books = getBooks();
    scopeListEl.innerHTML = `
      <button class="drawer-item" data-scope-kind="global">
        <span class="di-label ui-label">كل المحتوى (بدون تخصيص)</span>
      </button>
      <div class="so-label ui-label" style="margin-top:8px;">الأقسام</div>
      ${categories.map((c) => `
        <button class="drawer-item" data-scope-kind="category" data-scope-id="${c.id}">
          <span class="di-dot" data-section="${c.id}" style="background:var(--ac);"></span>
          <span class="di-label ui-label">${c.name}</span>
        </button>
      `).join('')}
      <div class="so-label ui-label" style="margin-top:8px;">الكتب</div>
      ${books.map((b) => `
        <button class="drawer-item" data-scope-kind="book" data-scope-id="${b.id}">
          <span class="di-label ui-label">${b.title}</span>
        </button>
      `).join('')}
    `;
    scopeListEl.querySelectorAll('[data-scope-kind]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const kind = btn.dataset.scopeKind;
        uiState.scopeOverride = kind === 'global' ? { kind: 'global' } : { kind, id: btn.dataset.scopeId };
        await setSetting('searchScopeOverride', uiState.scopeOverride);
        scopePanel.style.display = 'none';
        updateScopeLabel();
        runSearch();
      });
    });
  }

  function updateScopeLabel() {
    scopeLabelEl.textContent = scopeLabel(effectiveScope());
  }

  function runSearch() {
    const q = input.value.trim();
    clearBtn.style.display = q ? 'flex' : 'none';
    if (!q) {
      resultsEl.innerHTML = '';
      statusEl.textContent = '';
      emptyEl.style.display = 'flex';
      return;
    }
    emptyEl.style.display = 'none';

    const results = search(q, { mode: uiState.mode, target: uiState.target, scope: effectiveScope() });
    statusEl.textContent = results.length
      ? `${results.length} نتيجة`
      : 'لا نتائج مطابقة';

    resultsEl.innerHTML = results.slice(0, 200).map((r, i) => {
      if (r.matchedOn === 'title') {
        return `
          <div class="card search-result-item" data-result-index="${i}" data-entry="${r.entry.id}">
            <div class="item-bar" data-section="${r.entry.categoryId}"></div>
            <div class="sri-body">
              <div class="sri-badge ui-label">تطابق في العنوان</div>
              <div class="sri-title ar-text" style="font-size:14.5px;line-height:1.5;">${escapeHtml(r.entry.canonicalTitle)}</div>
            </div>
          </div>
        `;
      }
      const snippet = highlightSnippet(r.entry.canonicalBodyText, r.charOffset ?? 0, 0);
      return `
        <div class="card search-result-item" data-result-index="${i}" data-entry="${r.entry.id}" data-jump="${r.charOffset ?? ''}">
          <div class="item-bar" data-section="${r.entry.categoryId}"></div>
          <div class="sri-body">
            <div class="sri-badge ui-label">تطابق في النص — ${escapeHtml(r.entry.canonicalTitle)}</div>
            <div class="sri-snippet ar-text" style="font-size:14px;line-height:1.7;">${snippet}</div>
          </div>
        </div>
      `;
    }).join('');

    resultsEl.querySelectorAll('[data-entry]').forEach((card) => {
      card.addEventListener('click', () => {
        const jump = card.dataset.jump;
        navigateToEntry(card.dataset.entry, jump ? { jump } : {});
      });
    });
  }

  input.addEventListener('input', () => runSearch());
  clearBtn.addEventListener('click', () => { input.value = ''; input.focus(); runSearch(); });

  optionsBtn.addEventListener('click', () => {
    scopePanel.style.display = 'none';
    optionsPanel.style.display = optionsPanel.style.display === 'none' ? 'block' : 'none';
  });
  scopeBtn.addEventListener('click', () => {
    optionsPanel.style.display = 'none';
    if (scopePanel.style.display === 'none') renderScopeList();
    scopePanel.style.display = scopePanel.style.display === 'none' ? 'block' : 'none';
  });

  el.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.mode = btn.dataset.mode;
      renderModeTargetButtons();
      runSearch();
    });
  });
  el.querySelectorAll('[data-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.target = btn.dataset.target;
      renderModeTargetButtons();
      runSearch();
    });
  });

  // Re-label (and re-run) if the app's context changes while Search is open
  // and no explicit override is set — keeps "defaults to current context"
  // live, per spec, without a page reload.
  const unsubscribe = subscribeContext(() => {
    if (!uiState.scopeOverride) {
      updateScopeLabel();
      runSearch();
    }
  });
  // Clean up the subscription when this screen's element is removed from
  // the DOM (main.js replaces screenHost.innerHTML on every navigation).
  const observer = new MutationObserver(() => {
    if (!document.body.contains(el)) {
      unsubscribe();
      observer.disconnect();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  (async () => {
    uiState.scopeOverride = await getSetting('searchScopeOverride', null);
    renderModeTargetButtons();
    updateScopeLabel();
    emptyEl.style.display = 'flex';
  })();

  return el;
}
