// ==========================================================================
// Favorites (المفضلة) — per 04-favorites-and-tasks.md.
//
// Three sub-views (النجمة / الملاحظات / التضليل) read the EXISTING
// bookmarks/notes/highlights IndexedDB stores that Phase 2's Reader
// (js/reader/textActions.js) already writes to — no new storage mechanism
// for these three, per the Phase 3 prompt's explicit instruction. Custom
// folders are new this phase (js/state/storage.js customFolders/
// folderMembers stores).
//
// Contextual scoping mirrors Search.js exactly: defaults to the app's
// current context (global/category/book), with an explicit override
// picker, persisted the same way (settings.favoritesScopeOverride).
//
// Share/export: per spec, "design of the share card itself is a
// later-phase detail — flag as a distinct sub-task, don't block core
// favorites functionality on it." This ships a plain formatted-text share
// (native share sheet / clipboard fallback, same pattern as
// textActions.js's existing Share action) — a styled/branded image export
// is explicitly deferred, flagged in ARCHITECTURE.md.
// ==========================================================================

import { iconMarkup } from '../utils/icons.js';
import { getEntryByStableKey, getCategoryById, getBookById, getCategories, getBooks } from '../data/content.js';
import { getContext, subscribe as subscribeContext } from '../state/context.js';
import {
  getAllBookmarks, removeBookmark,
  getAllNotes, removeNote,
  getAllHighlights, removeHighlight,
  getSetting, setSetting,
  getCustomFolders, addCustomFolder, deleteCustomFolder,
  getAllFolderMembers, addFolderMember, removeFolderMember,
} from '../state/storage.js';
import { navigateToEntry } from '../router.js';

const HIGHLIGHT_COLOR_HEX = { amber: '#c4a03a', rose: '#a05a5a', teal: '#3a8b7a', violet: '#8a6fc0' };

function escapeHtml(s) {
  return (s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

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

function matchesScope(row, scope) {
  if (!scope || scope.kind === 'global') return true;
  if (scope.kind === 'category') return row.categoryId === scope.id;
  if (scope.kind === 'book') return row.bookIdHint === scope.id;
  return true;
}

function timeAgo(ts) {
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'الآن';
  if (min < 60) return `منذ ${min} د`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `منذ ${hr} س`;
  const day = Math.floor(hr / 24);
  return `منذ ${day} ي`;
}

async function shareText(text, onToast) {
  try {
    if (navigator.share) {
      await navigator.share({ text });
    } else {
      await navigator.clipboard.writeText(text);
      onToast && onToast('تم نسخ النص للمشاركة');
    }
  } catch (e) {
    // User cancelled native share sheet — not an error.
  }
}

function showToast(host, message) {
  const t = document.createElement('div');
  t.className = 'toast on';
  t.textContent = message;
  host.appendChild(t);
  setTimeout(() => t.classList.remove('on'), 1800);
  setTimeout(() => t.remove(), 2200);
}

export function createFavoritesScreen() {
  const el = document.createElement('div');
  el.className = 'screen page-enter content-area favorites-screen';

  let uiState = {
    tab: 'bookmarks', // 'bookmarks' | 'notes' | 'highlights' | 'folders'
    scopeOverride: null,
    activeFolderId: null, // when set, filters the current tab's list to just this folder's members
  };

  let folders = [];
  let folderMembers = [];

  el.innerHTML = `
    <div class="fav-tabs" id="favTabs">
      <button class="fav-tab ui-label" data-tab="bookmarks">${iconMarkup('starFilled', 'fav-tab-icon')} النجمة</button>
      <button class="fav-tab ui-label" data-tab="notes">${iconMarkup('stickyNote', 'fav-tab-icon')} الملاحظات</button>
      <button class="fav-tab ui-label" data-tab="highlights">${iconMarkup('highlighter', 'fav-tab-icon')} التضليل</button>
      <button class="fav-tab ui-label" data-tab="folders">${iconMarkup('folderHeart', 'fav-tab-icon')} القوائم</button>
    </div>

    <div class="search-controls" style="padding:0 14px;">
      <button class="ac-chip search-scope-btn" id="favScopeBtn" data-action="scope">
        ${iconMarkup('filter', 'chip-icon')} <span id="favScopeLabel"></span>
      </button>
      <div class="fav-active-folder-chip ui-label" id="favActiveFolderChip" style="display:none;"></div>
    </div>

    <div class="search-scope-sheet" id="favScopePanel" style="display:none; margin-inline:14px;">
      <div class="so-label ui-label">تخصيص النطاق</div>
      <div class="scope-list" id="favScopeList"></div>
    </div>

    <div class="fav-list-wrap" id="favListWrap"></div>
  `;

  const tabsEl = el.querySelector('#favTabs');
  const listWrap = el.querySelector('#favListWrap');
  const scopeBtn = el.querySelector('#favScopeBtn');
  const scopeLabelEl = el.querySelector('#favScopeLabel');
  const scopePanel = el.querySelector('#favScopePanel');
  const scopeListEl = el.querySelector('#favScopeList');
  const activeFolderChip = el.querySelector('#favActiveFolderChip');

  function effectiveScope() {
    return uiState.scopeOverride || getContext();
  }

  function updateScopeLabel() {
    scopeLabelEl.textContent = scopeLabel(effectiveScope());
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
        await setSetting('favoritesScopeOverride', uiState.scopeOverride);
        scopePanel.style.display = 'none';
        updateScopeLabel();
        renderActiveTab();
      });
    });
  }

  scopeBtn.addEventListener('click', () => {
    if (scopePanel.style.display === 'none') renderScopeList();
    scopePanel.style.display = scopePanel.style.display === 'none' ? 'block' : 'none';
  });

  tabsEl.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.tab = btn.dataset.tab;
      // Deliberately NOT clearing activeFolderId here: a folder groups
      // items across all three types (bookmarks/notes/highlights) per
      // spec, so switching sub-tabs while a folder filter is active should
      // keep showing "this folder's bookmarks" / "this folder's notes" /
      // etc — only the explicit clear-filter button on the chip, or
      // picking a *different* folder, should drop the filter. The
      // "folders" management tab itself has no filterable list, so
      // there's nothing to filter there anyway.
      renderTabsActive();
      renderActiveTab();
    });
  });

  function renderTabsActive() {
    tabsEl.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.classList.toggle('fav-tab--active', btn.dataset.tab === uiState.tab);
    });
  }

  function refreshActiveFolderChip() {
    if (!uiState.activeFolderId) {
      activeFolderChip.style.display = 'none';
      return;
    }
    const folder = folders.find((f) => f.id === uiState.activeFolderId);
    if (!folder) {
      // Folder was deleted while filtering by it — drop the stale filter
      // rather than showing a chip for a folder that no longer exists.
      uiState.activeFolderId = null;
      activeFolderChip.style.display = 'none';
      return;
    }
    activeFolderChip.style.display = 'flex';
    activeFolderChip.innerHTML = `${iconMarkup('folderHeart', 'chip-icon')} ${escapeHtml(folder.name)} <button class="ico" id="clearFolderFilter" aria-label="إلغاء التصفية" style="width:20px;height:20px;">${iconMarkup('x')}</button>`;
    activeFolderChip.querySelector('#clearFolderFilter').addEventListener('click', (evt) => {
      evt.stopPropagation();
      uiState.activeFolderId = null;
      activeFolderChip.style.display = 'none';
      renderActiveTab();
    });
  }

  function folderMembersFor(kind) {
    if (!uiState.activeFolderId) return null;
    const ids = new Set(
      folderMembers
        .filter((m) => m.folderId === uiState.activeFolderId && m.kind === kind)
        .map((m) => m.refId)
    );
    return ids;
  }

  function renderFolderMemberControls(container, kind, refId) {
    // Small "add to folder" affordance per favorited row, per spec's
    // "user can create named folders/lists to organize favorites beyond
    // the three built-in type-based views."
    const btn = document.createElement('button');
    btn.className = 'ico fav-item-folder-btn';
    btn.setAttribute('aria-label', 'إضافة إلى قائمة');
    btn.innerHTML = iconMarkup('folderHeart');
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openFolderPicker(kind, refId);
    });
    container.appendChild(btn);
  }

  // Appended to document.body (not `el`) — `el` carries the page-enter
  // fade animation's `transform`, which creates a new CSS stacking context
  // that would trap this sheet's z-index inside it, letting the bottom nav
  // (a sibling stacking context) paint on top regardless of z-index value.
  // Matches the existing convention in js/reader/textActions.js.
  const folderPickerSheet = document.createElement('div');
  folderPickerSheet.className = 'sheet folder-picker-sheet';
  const folderPickerScrim = document.createElement('div');
  folderPickerScrim.className = 'drawer-scrim';
  document.body.appendChild(folderPickerSheet);
  document.body.appendChild(folderPickerScrim);

  function closeFolderPicker() {
    folderPickerSheet.classList.remove('on');
    folderPickerScrim.classList.remove('on');
  }
  folderPickerScrim.addEventListener('click', closeFolderPicker);

  function openFolderPicker(kind, refId) {
    const memberFolderIds = new Set(
      folderMembers.filter((m) => m.kind === kind && m.refId === refId).map((m) => m.folderId)
    );
    folderPickerSheet.innerHTML = `
      <div class="sheet-handle"></div>
      <div class="sheet-header">
        <div class="sheet-title ui-label">${iconMarkup('folderHeart')} إضافة إلى قائمة</div>
        <button class="ico" data-action="close">${iconMarkup('x')}</button>
      </div>
      <div class="folder-picker-list">
        ${folders.length === 0
          ? `<div class="ui-label" style="color:var(--t2);font-size:13px;padding:6px 0 14px 0;">لا توجد قوائم بعد. أنشئ واحدة من تبويب "القوائم".</div>`
          : folders.map((f) => `
            <label class="folder-picker-row ui-label">
              <input type="checkbox" data-folder-id="${f.id}" ${memberFolderIds.has(f.id) ? 'checked' : ''} />
              <span>${escapeHtml(f.name)}</span>
            </label>
          `).join('')}
      </div>
    `;
    folderPickerSheet.querySelector('[data-action="close"]').addEventListener('click', closeFolderPicker);
    folderPickerSheet.querySelectorAll('[data-folder-id]').forEach((cb) => {
      cb.addEventListener('change', async () => {
        const folderId = Number(cb.dataset.folderId);
        if (cb.checked) {
          const added = await addFolderMember(folderId, kind, refId);
          folderMembers.push({ id: added, folderId, kind, refId });
        } else {
          const existing = folderMembers.find((m) => m.folderId === folderId && m.kind === kind && m.refId === refId);
          if (existing) {
            await removeFolderMember(existing.id);
            folderMembers = folderMembers.filter((m) => m !== existing);
          }
        }
      });
    });
    folderPickerSheet.classList.add('on');
    folderPickerScrim.classList.add('on');
  }

  // --- النجمة (Bookmarks) ---
  async function renderBookmarks() {
    let rows = await getAllBookmarks();
    rows = rows.filter((r) => matchesScope(r, effectiveScope()));
    const memberIds = folderMembersFor('bookmark');
    if (memberIds) rows = rows.filter((r) => memberIds.has(r.id));
    rows.sort((a, b) => b.createdAt - a.createdAt);

    if (rows.length === 0) {
      listWrap.innerHTML = emptyStateHtml('starFilled', 'لا توجد عناصر محفوظة بالنجمة بعد في هذا النطاق. افتح أي نص واستخدم زر "حفظ" لإضافته هنا.');
      return;
    }

    listWrap.innerHTML = `<div class="fav-list" id="favListInner"></div>`;
    const inner = listWrap.querySelector('#favListInner');
    for (const row of rows) {
      const entry = getEntryByStableKey(row.stableKey);
      if (!entry) continue;
      const card = document.createElement('div');
      card.className = 'card fav-item';
      card.innerHTML = `
        <div class="item-bar" data-section="${entry.categoryId}"></div>
        <div class="fav-item-body">
          <div class="fav-item-title ar-text" style="font-size:14px;line-height:1.5;">${escapeHtml(entry.canonicalTitle)}</div>
          <div class="fav-item-meta ui-label">${timeAgo(row.createdAt)}</div>
        </div>
        <div class="fav-item-actions"></div>
      `;
      const actions = card.querySelector('.fav-item-actions');
      renderFolderMemberControls(actions, 'bookmark', row.id);
      const shareBtn = document.createElement('button');
      shareBtn.className = 'ico';
      shareBtn.setAttribute('aria-label', 'مشاركة');
      shareBtn.innerHTML = iconMarkup('share');
      shareBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        shareText(`${entry.canonicalTitle}\n\n— مشكاة`, (m) => showToast(el, m));
      });
      actions.appendChild(shareBtn);
      const delBtn = document.createElement('button');
      delBtn.className = 'ico';
      delBtn.setAttribute('aria-label', 'إزالة');
      delBtn.innerHTML = iconMarkup('x');
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await removeBookmark(row.id);
        renderBookmarks();
      });
      actions.appendChild(delBtn);
      card.addEventListener('click', () => navigateToEntry(entry.id));
      inner.appendChild(card);
    }
  }

  // --- الملاحظات (Notes) ---
  async function renderNotes() {
    let rows = await getAllNotes();
    rows = rows.filter((r) => matchesScope(r, effectiveScope()));
    const memberIds = folderMembersFor('note');
    if (memberIds) rows = rows.filter((r) => memberIds.has(r.id));
    rows.sort((a, b) => b.createdAt - a.createdAt);

    if (rows.length === 0) {
      listWrap.innerHTML = emptyStateHtml('stickyNote', 'لا توجد ملاحظات بعد في هذا النطاق. حدد أي نص أثناء القراءة واختر "إضافة ملاحظة".');
      return;
    }

    listWrap.innerHTML = `<div class="fav-list" id="favListInner"></div>`;
    const inner = listWrap.querySelector('#favListInner');
    for (const row of rows) {
      const entry = getEntryByStableKey(row.stableKey);
      if (!entry) continue;
      const card = document.createElement('div');
      card.className = 'card fav-item fav-item--note';
      card.innerHTML = `
        <div class="item-bar" data-section="${entry.categoryId}"></div>
        <div class="fav-item-body">
          <div class="fav-item-title ui-label" style="font-size:11.5px;color:var(--ac);font-weight:700;">${escapeHtml(entry.canonicalTitle)}</div>
          <div class="fav-note-quote ar-text" style="font-size:13px;line-height:1.6;">${escapeHtml(row.selectedText)}</div>
          <div class="fav-note-text ui-label">${escapeHtml(row.noteText)}</div>
          <div class="fav-item-meta ui-label">${timeAgo(row.createdAt)}</div>
        </div>
        <div class="fav-item-actions"></div>
      `;
      const actions = card.querySelector('.fav-item-actions');
      renderFolderMemberControls(actions, 'note', row.id);
      const shareBtn = document.createElement('button');
      shareBtn.className = 'ico';
      shareBtn.setAttribute('aria-label', 'مشاركة');
      shareBtn.innerHTML = iconMarkup('share');
      shareBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        shareText(`${row.selectedText}\n\n${row.noteText}\n\n— ${entry.canonicalTitle} · مشكاة`, (m) => showToast(el, m));
      });
      actions.appendChild(shareBtn);
      const delBtn = document.createElement('button');
      delBtn.className = 'ico';
      delBtn.setAttribute('aria-label', 'إزالة');
      delBtn.innerHTML = iconMarkup('x');
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await removeNote(row.id);
        renderNotes();
      });
      actions.appendChild(delBtn);
      card.addEventListener('click', () => navigateToEntry(entry.id));
      inner.appendChild(card);
    }
  }

  // --- التضليل (Highlights) — multi-color ---
  async function renderHighlights() {
    let rows = await getAllHighlights();
    rows = rows.filter((r) => matchesScope(r, effectiveScope()));
    const memberIds = folderMembersFor('highlight');
    if (memberIds) rows = rows.filter((r) => memberIds.has(r.id));
    rows.sort((a, b) => b.createdAt - a.createdAt);

    if (rows.length === 0) {
      listWrap.innerHTML = emptyStateHtml('highlighter', 'لا توجد تظليلات بعد في هذا النطاق. حدد أي نص أثناء القراءة واختر لونًا للتظليل.');
      return;
    }

    listWrap.innerHTML = `<div class="fav-list" id="favListInner"></div>`;
    const inner = listWrap.querySelector('#favListInner');
    for (const row of rows) {
      const entry = getEntryByStableKey(row.stableKey);
      if (!entry) continue;
      const hex = HIGHLIGHT_COLOR_HEX[row.color] || HIGHLIGHT_COLOR_HEX.amber;
      const card = document.createElement('div');
      card.className = 'card fav-item fav-item--highlight';
      card.innerHTML = `
        <div class="item-bar" style="background:${hex};"></div>
        <div class="fav-item-body">
          <div class="fav-item-title ui-label" style="font-size:11.5px;color:var(--ac);font-weight:700;">${escapeHtml(entry.canonicalTitle)}</div>
          <div class="fav-highlight-quote ar-text" style="font-size:13.5px;line-height:1.6;background:${hex}26;border-radius:6px;padding:2px 6px;">${escapeHtml(row.selectedText)}</div>
          <div class="fav-item-meta ui-label">${timeAgo(row.createdAt)}</div>
        </div>
        <div class="fav-item-actions"></div>
      `;
      const actions = card.querySelector('.fav-item-actions');
      renderFolderMemberControls(actions, 'highlight', row.id);
      const shareBtn = document.createElement('button');
      shareBtn.className = 'ico';
      shareBtn.setAttribute('aria-label', 'مشاركة');
      shareBtn.innerHTML = iconMarkup('share');
      shareBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        shareText(`${row.selectedText}\n\n— ${entry.canonicalTitle} · مشكاة`, (m) => showToast(el, m));
      });
      actions.appendChild(shareBtn);
      const delBtn = document.createElement('button');
      delBtn.className = 'ico';
      delBtn.setAttribute('aria-label', 'إزالة');
      delBtn.innerHTML = iconMarkup('x');
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await removeHighlight(row.id);
        renderHighlights();
      });
      actions.appendChild(delBtn);
      card.addEventListener('click', () => navigateToEntry(entry.id));
      inner.appendChild(card);
    }
  }

  // --- القوائم (Custom folders/lists) ---
  async function renderFolders() {
    folders = await getCustomFolders();
    folderMembers = await getAllFolderMembers();

    listWrap.innerHTML = `
      <div class="fav-new-folder-row">
        <input type="text" id="newFolderInput" class="fav-new-folder-input ui-label" placeholder="اسم قائمة جديدة…" />
        <button class="ico ac" id="addFolderBtn" aria-label="إضافة قائمة">${iconMarkup('plus')}</button>
      </div>
      <div class="fav-list" id="foldersListInner"></div>
    `;
    const input = listWrap.querySelector('#newFolderInput');
    listWrap.querySelector('#addFolderBtn').addEventListener('click', async () => {
      const name = input.value.trim();
      if (!name) return;
      await addCustomFolder(name);
      input.value = '';
      renderFolders();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') listWrap.querySelector('#addFolderBtn').click();
    });

    const inner = listWrap.querySelector('#foldersListInner');
    if (folders.length === 0) {
      inner.innerHTML = `<div class="empty-state"><div class="empty-icon">${iconMarkup('folderHeart')}</div><div class="ui-label">لا توجد قوائم مخصصة بعد. أنشئ قائمة لتجميع عناصر من النجمة والملاحظات والتظليل معًا — مثل "دعاء الصباح".</div></div>`;
      return;
    }
    inner.innerHTML = folders.map((f) => {
      const count = folderMembers.filter((m) => m.folderId === f.id).length;
      return `
        <div class="card fav-item fav-folder-item" data-folder-id="${f.id}">
          <div class="fav-item-body">
            <div class="fav-item-title ui-label" style="font-weight:600;">${iconMarkup('folderHeart', 'chip-icon')} ${escapeHtml(f.name)}</div>
            <div class="fav-item-meta ui-label">${count} عنصر</div>
          </div>
          <button class="ico" data-delete-folder="${f.id}" aria-label="حذف القائمة">${iconMarkup('x')}</button>
        </div>
      `;
    }).join('');
    inner.querySelectorAll('[data-folder-id]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-delete-folder]')) return;
        uiState.activeFolderId = Number(card.dataset.folderId);
        uiState.tab = 'bookmarks';
        renderTabsActive();
        refreshActiveFolderChip();
        renderActiveTab();
      });
    });
    inner.querySelectorAll('[data-delete-folder]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const confirmed = window.confirm('حذف هذه القائمة؟ لن يتم حذف العناصر نفسها من النجمة/الملاحظات/التظليل.');
        if (!confirmed) return;
        await deleteCustomFolder(Number(btn.dataset.deleteFolder));
        renderFolders();
      });
    });
  }

  function emptyStateHtml(icon, message) {
    return `<div class="empty-state"><div class="empty-icon">${iconMarkup(icon)}</div><div class="ui-label">${message}</div></div>`;
  }

  function renderActiveTab() {
    refreshActiveFolderChip();
    if (uiState.tab === 'bookmarks') renderBookmarks();
    else if (uiState.tab === 'notes') renderNotes();
    else if (uiState.tab === 'highlights') renderHighlights();
    else if (uiState.tab === 'folders') renderFolders();
  }

  // Re-scope live if the app's underlying context changes and no explicit
  // override is set — same pattern as Search.js.
  const unsubscribe = subscribeContext(() => {
    if (!uiState.scopeOverride) {
      updateScopeLabel();
      renderActiveTab();
    }
  });
  const observer = new MutationObserver(() => {
    if (!document.body.contains(el)) {
      unsubscribe();
      observer.disconnect();
      // el itself is removed by the router; these two were appended
      // directly to document.body (see comment above their creation) so
      // they need their own explicit cleanup or they'd leak across tab
      // switches, matching js/reader/textActions.js's destroy() pattern.
      folderPickerSheet.remove();
      folderPickerScrim.remove();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  (async () => {
    uiState.scopeOverride = await getSetting('favoritesScopeOverride', null);
    updateScopeLabel();
    renderTabsActive();
    renderActiveTab();
  })();

  return el;
}
