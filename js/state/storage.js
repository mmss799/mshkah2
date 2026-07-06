// ==========================================================================
// UserData persistence — IndexedDB, on-device only, works fully offline.
// Per 06-data-model.md "Stable Entry Identity": every record here is keyed
// by an Entry's stableKey (see js/data/entries.js), NEVER by the raw
// sequential `entry_XXXX` id, because that id can be reassigned when
// Phase 0.5's dedup pipeline is re-run (e.g. once more source books are
// added). The sequential id is only used for in-session routing.
//
// Object stores (v1, Phase 1):
//   readingProgress   key: stableKey   value: { stableKey, percent, scrollY, lastReadAt }
//   pinnedShortcuts   key: auto        value: { type: 'category'|'book'|'entry', refId, stableKey?, addedAt }
//   settings          key: 'app'       value: { theme, fontSize, lineSpacing, endPaddingEnabled, ... }
//
// Object stores added in v2 (Phase 2), same DB, same stableKey discipline:
//   bookmarks   key: auto, index on stableKey   — "النجمة" whole-entry stars
//   notes       key: auto, index on stableKey   — user notes on a text range
//   highlights  key: auto, index on stableKey   — colored text-range highlights
//   These three back the Phase 3 Favorites tab (not built yet), but the
//   Reader's Text Selection Actions (05-reader.md) write to them now per
//   the Phase 2 prompt's explicit instruction ("wire these to storage for
//   now even if the full Favorites tab UI doesn't exist yet").
//   Each row's shape: { id, stableKey, categoryId, bookIdHint, createdAt, ... }
//   — categoryId/bookIdHint are denormalized copies (not a second source of
//   truth — always derived from the entry at write time) so Phase 3's
//   contextual-scoping filter over Favorites doesn't need to re-join
//   against content.js for every row.
//   bookmarks value: { id, stableKey, categoryId, bookIdHint, createdAt }
//   notes value:     { id, stableKey, categoryId, bookIdHint, createdAt,
//                       rangeStart, rangeEnd, selectedText, noteText }
//   highlights value:{ id, stableKey, categoryId, bookIdHint, createdAt,
//                       rangeStart, rangeEnd, selectedText, color }
//   (rangeStart/rangeEnd are character offsets into the entry's
//   canonicalBodyText, consistent with repetitionMarkers' charOffset unit.)
//
// settings gains new known keys in Phase 2 (still one 'app' blob, per
// Phase 1's existing pattern — not split into more rows):
//   bookOrder: string[]            — user's custom book ordering (stableKey
//                                    is not applicable here, bookId is
//                                    already stable across data rebuilds)
//   bookSort: 'custom'|'alpha'|'recent'|'category'
//   fontSize, lineSpacing, bgVariant, diacriticColor, endPaddingEnabled
//   searchScopeOverride: null | { kind:'global' } | { kind:'category', id } | { kind:'book', id }
//
// Object stores added in v3 (Phase 3), same DB:
//   customFolders   key: auto        value: { id, name, createdAt }
//     Cross-cutting Favorites folders (04-favorites-and-tasks.md "Custom
//     folders/lists") — a folder is just a named list; membership is a
//     separate store below rather than an array-of-ids on the folder row,
//     so adding/removing one member is a single indexed write, not a
//     read-modify-write of the whole folder.
//   folderMembers   key: auto, index on by_folderId
//     value: { id, folderId, kind: 'bookmark'|'note'|'highlight', refId }
//     refId is the id of the row in bookmarks/notes/highlights this
//     membership points at (not a second copy of the favorited content).
//   taskCompletion  key: `${dateKey}__${taskKey}` (string, composite)
//     value: { dateKey, taskKey, completed, completedAt }
//     dateKey is the Hijri calendar day this completion applies to,
//     formatted 'YYYY-MM-DD' in HIJRI terms (e.g. '1448-01-19') — tasks
//     recur on the Hijri calendar, so "today" for completion/streak
//     purposes tracks Hijri days, not Gregorian ones (so a hijriOffset
//     adjustment doesn't retroactively re-date already-completed tasks).
//     taskKey is a stable identifier for the task itself (see
//     js/data/tasks.js — daily tasks use their entry's stableKey;
//     day-specific tasks use stableKey+hijri trigger).
//   streakData      key: 'app'      value: { currentStreak, longestStreak,
//                                             lastActiveHijriDate }
//     "Active day" = the user opened the Today's Tasks tab and it recorded
//     that Hijri day at least once (see js/screens/Tasks.js) — NOT tied to
//     task completion, since there is currently no real per-day task list
//     to complete against (see ARCHITECTURE.md's taskMetadata gap note),
//     and requiring 100% completion for a streak would contradict the
//     spec's "warm, understated, not gamified in a garish way" framing.
// ==========================================================================

const DB_NAME = 'mishkah';
const DB_VERSION = 3;

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB not available'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      if (!db.objectStoreNames.contains('readingProgress')) {
        db.createObjectStore('readingProgress', { keyPath: 'stableKey' });
      }
      if (!db.objectStoreNames.contains('pinnedShortcuts')) {
        db.createObjectStore('pinnedShortcuts', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
      // --- Phase 2 additions ---
      if (!db.objectStoreNames.contains('bookmarks')) {
        const s = db.createObjectStore('bookmarks', { keyPath: 'id', autoIncrement: true });
        s.createIndex('by_stableKey', 'stableKey', { unique: false });
      }
      if (!db.objectStoreNames.contains('notes')) {
        const s = db.createObjectStore('notes', { keyPath: 'id', autoIncrement: true });
        s.createIndex('by_stableKey', 'stableKey', { unique: false });
      }
      if (!db.objectStoreNames.contains('highlights')) {
        const s = db.createObjectStore('highlights', { keyPath: 'id', autoIncrement: true });
        s.createIndex('by_stableKey', 'stableKey', { unique: false });
      }
      // --- Phase 3 additions ---
      if (!db.objectStoreNames.contains('customFolders')) {
        db.createObjectStore('customFolders', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('folderMembers')) {
        const s = db.createObjectStore('folderMembers', { keyPath: 'id', autoIncrement: true });
        s.createIndex('by_folderId', 'folderId', { unique: false });
      }
      if (!db.objectStoreNames.contains('taskCompletion')) {
        const s = db.createObjectStore('taskCompletion', { keyPath: 'compositeKey' });
        s.createIndex('by_dateKey', 'dateKey', { unique: false });
      }
      if (!db.objectStoreNames.contains('streakData')) {
        db.createObjectStore('streakData', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(storeName, mode) {
  return openDB().then((db) => db.transaction(storeName, mode).objectStore(storeName));
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// --- Reading progress (keyed by stableKey) ---
export async function getReadingProgress(stableKey) {
  try {
    const store = await tx('readingProgress', 'readonly');
    return await reqToPromise(store.get(stableKey));
  } catch (e) {
    console.warn('[storage] getReadingProgress failed', e);
    return undefined;
  }
}

export async function getAllReadingProgress() {
  try {
    const store = await tx('readingProgress', 'readonly');
    return await reqToPromise(store.getAll());
  } catch (e) {
    console.warn('[storage] getAllReadingProgress failed', e);
    return [];
  }
}

export async function setReadingProgress(stableKey, percent, scrollY = 0) {
  try {
    const store = await tx('readingProgress', 'readwrite');
    await reqToPromise(store.put({ stableKey, percent, scrollY, lastReadAt: Date.now() }));
  } catch (e) {
    console.warn('[storage] setReadingProgress failed', e);
  }
}

export async function resetReadingProgress(stableKey) {
  try {
    const store = await tx('readingProgress', 'readwrite');
    await reqToPromise(store.delete(stableKey));
  } catch (e) {
    console.warn('[storage] resetReadingProgress failed', e);
  }
}

// --- Pinned shortcuts (hamburger drawer "user-defined shortcuts") ---
export async function getPinnedShortcuts() {
  try {
    const store = await tx('pinnedShortcuts', 'readonly');
    return await reqToPromise(store.getAll());
  } catch (e) {
    console.warn('[storage] getPinnedShortcuts failed', e);
    return [];
  }
}

export async function addPinnedShortcut(shortcut) {
  try {
    const store = await tx('pinnedShortcuts', 'readwrite');
    await reqToPromise(store.add({ ...shortcut, addedAt: Date.now() }));
  } catch (e) {
    console.warn('[storage] addPinnedShortcut failed', e);
  }
}

export async function removePinnedShortcut(id) {
  try {
    const store = await tx('pinnedShortcuts', 'readwrite');
    await reqToPromise(store.delete(id));
  } catch (e) {
    console.warn('[storage] removePinnedShortcut failed', e);
  }
}

// --- Settings blob ---
export async function getSetting(key, fallback = null) {
  try {
    const store = await tx('settings', 'readonly');
    const row = await reqToPromise(store.get(key));
    return row ? row.value : fallback;
  } catch (e) {
    return fallback;
  }
}

export async function setSetting(key, value) {
  try {
    const store = await tx('settings', 'readwrite');
    await reqToPromise(store.put({ key, value }));
  } catch (e) {
    console.warn('[storage] setSetting failed', e);
  }
}

// --------------------------------------------------------------------------
// Text Selection Actions (Phase 2 Reader) — bookmarks / notes / highlights.
// All keyed by stableKey (indexed, not primary key, since an entry can have
// many notes/highlights). Phase 3's Favorites tab will read these same
// stores; nothing here is Reader-specific storage that Phase 3 would need
// to migrate away from.
// --------------------------------------------------------------------------
function byStableKeyGetAll(storeName, stableKey) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const idx = db.transaction(storeName, 'readonly').objectStore(storeName).index('by_stableKey');
    const req = idx.getAll(stableKey);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

// --- Bookmarks (النجمة) ---
export async function addBookmark({ stableKey, categoryId, bookIdHint }) {
  try {
    const store = await tx('bookmarks', 'readwrite');
    return await reqToPromise(store.add({ stableKey, categoryId, bookIdHint, createdAt: Date.now() }));
  } catch (e) {
    console.warn('[storage] addBookmark failed', e);
  }
}
export async function removeBookmark(id) {
  try {
    const store = await tx('bookmarks', 'readwrite');
    await reqToPromise(store.delete(id));
  } catch (e) {
    console.warn('[storage] removeBookmark failed', e);
  }
}
export async function getBookmarksForEntry(stableKey) {
  try { return await byStableKeyGetAll('bookmarks', stableKey); }
  catch (e) { console.warn('[storage] getBookmarksForEntry failed', e); return []; }
}
export async function getAllBookmarks() {
  try {
    const store = await tx('bookmarks', 'readonly');
    return await reqToPromise(store.getAll());
  } catch (e) { console.warn('[storage] getAllBookmarks failed', e); return []; }
}

// --- Notes (الملاحظات) — attached to a text range ---
export async function addNote({ stableKey, categoryId, bookIdHint, rangeStart, rangeEnd, selectedText, noteText }) {
  try {
    const store = await tx('notes', 'readwrite');
    return await reqToPromise(store.add({
      stableKey, categoryId, bookIdHint, rangeStart, rangeEnd, selectedText, noteText, createdAt: Date.now(),
    }));
  } catch (e) {
    console.warn('[storage] addNote failed', e);
  }
}
export async function removeNote(id) {
  try {
    const store = await tx('notes', 'readwrite');
    await reqToPromise(store.delete(id));
  } catch (e) {
    console.warn('[storage] removeNote failed', e);
  }
}
export async function getNotesForEntry(stableKey) {
  try { return await byStableKeyGetAll('notes', stableKey); }
  catch (e) { console.warn('[storage] getNotesForEntry failed', e); return []; }
}
export async function getAllNotes() {
  try {
    const store = await tx('notes', 'readonly');
    return await reqToPromise(store.getAll());
  } catch (e) { console.warn('[storage] getAllNotes failed', e); return []; }
}

// --- Highlights (التضليل) — colored text-range highlights ---
export async function addHighlight({ stableKey, categoryId, bookIdHint, rangeStart, rangeEnd, selectedText, color }) {
  try {
    const store = await tx('highlights', 'readwrite');
    return await reqToPromise(store.add({
      stableKey, categoryId, bookIdHint, rangeStart, rangeEnd, selectedText, color, createdAt: Date.now(),
    }));
  } catch (e) {
    console.warn('[storage] addHighlight failed', e);
  }
}
export async function removeHighlight(id) {
  try {
    const store = await tx('highlights', 'readwrite');
    await reqToPromise(store.delete(id));
  } catch (e) {
    console.warn('[storage] removeHighlight failed', e);
  }
}
export async function getHighlightsForEntry(stableKey) {
  try { return await byStableKeyGetAll('highlights', stableKey); }
  catch (e) { console.warn('[storage] getHighlightsForEntry failed', e); return []; }
}
export async function getAllHighlights() {
  try {
    const store = await tx('highlights', 'readonly');
    return await reqToPromise(store.getAll());
  } catch (e) { console.warn('[storage] getAllHighlights failed', e); return []; }
}

// --------------------------------------------------------------------------
// Custom folders/lists (Phase 3 Favorites) — cross-cutting groupings of
// bookmarks/notes/highlights, per 04-favorites-and-tasks.md.
// --------------------------------------------------------------------------
export async function getCustomFolders() {
  try {
    const store = await tx('customFolders', 'readonly');
    return await reqToPromise(store.getAll());
  } catch (e) { console.warn('[storage] getCustomFolders failed', e); return []; }
}
export async function addCustomFolder(name) {
  try {
    const store = await tx('customFolders', 'readwrite');
    return await reqToPromise(store.add({ name, createdAt: Date.now() }));
  } catch (e) { console.warn('[storage] addCustomFolder failed', e); }
}
export async function renameCustomFolder(id, name) {
  try {
    const store = await tx('customFolders', 'readwrite');
    const row = await reqToPromise(store.get(id));
    if (!row) return;
    await reqToPromise(store.put({ ...row, name }));
  } catch (e) { console.warn('[storage] renameCustomFolder failed', e); }
}
export async function deleteCustomFolder(id) {
  try {
    const foldersStore = await tx('customFolders', 'readwrite');
    await reqToPromise(foldersStore.delete(id));
    // Cascade: remove membership rows pointing at the deleted folder so
    // folderMembers never accumulates orphaned references.
    const members = await getFolderMembers(id);
    const memberStore = await tx('folderMembers', 'readwrite');
    await Promise.all(members.map((m) => reqToPromise(memberStore.delete(m.id))));
  } catch (e) { console.warn('[storage] deleteCustomFolder failed', e); }
}
export async function getFolderMembers(folderId) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const idx = db.transaction('folderMembers', 'readonly').objectStore('folderMembers').index('by_folderId');
    const req = idx.getAll(folderId);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  })).catch((e) => { console.warn('[storage] getFolderMembers failed', e); return []; });
}
export async function addFolderMember(folderId, kind, refId) {
  try {
    const store = await tx('folderMembers', 'readwrite');
    return await reqToPromise(store.add({ folderId, kind, refId, addedAt: Date.now() }));
  } catch (e) { console.warn('[storage] addFolderMember failed', e); }
}
export async function removeFolderMember(memberId) {
  try {
    const store = await tx('folderMembers', 'readwrite');
    await reqToPromise(store.delete(memberId));
  } catch (e) { console.warn('[storage] removeFolderMember failed', e); }
}
export async function getAllFolderMembers() {
  try {
    const store = await tx('folderMembers', 'readonly');
    return await reqToPromise(store.getAll());
  } catch (e) { console.warn('[storage] getAllFolderMembers failed', e); return []; }
}

// --------------------------------------------------------------------------
// Task completion + streak (Phase 3 Today's Tasks) — per
// 04-favorites-and-tasks.md "Gamification". Keyed by HIJRI dateKey (see
// header comment) so a manual hijriOffset nudge never silently re-dates
// completions already recorded for a prior "today".
// --------------------------------------------------------------------------
export async function getTaskCompletionsForDate(dateKey) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const idx = db.transaction('taskCompletion', 'readonly').objectStore('taskCompletion').index('by_dateKey');
    const req = idx.getAll(dateKey);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  })).catch((e) => { console.warn('[storage] getTaskCompletionsForDate failed', e); return []; });
}
export async function setTaskCompletion(dateKey, taskKey, completed) {
  try {
    const store = await tx('taskCompletion', 'readwrite');
    const compositeKey = `${dateKey}__${taskKey}`;
    await reqToPromise(store.put({
      compositeKey, dateKey, taskKey, completed, completedAt: completed ? Date.now() : null,
    }));
  } catch (e) { console.warn('[storage] setTaskCompletion failed', e); }
}

export async function getStreakData() {
  try {
    const store = await tx('streakData', 'readonly');
    const row = await reqToPromise(store.get('app'));
    return row || { currentStreak: 0, longestStreak: 0, lastActiveHijriDate: null };
  } catch (e) {
    console.warn('[storage] getStreakData failed', e);
    return { currentStreak: 0, longestStreak: 0, lastActiveHijriDate: null };
  }
}
export async function setStreakData(data) {
  try {
    const store = await tx('streakData', 'readwrite');
    await reqToPromise(store.put({ key: 'app', ...data }));
  } catch (e) { console.warn('[storage] setStreakData failed', e); }
}
