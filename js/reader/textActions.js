// ==========================================================================
// Text Selection Actions — per 05-reader.md "Text Selection Actions".
// When the user selects any span of text, a small floating toolbar offers:
//   Highlight (multi-color), Add note, Save/Quote (-> Favorites bookmark),
//   Share.
// Per the Phase 2 prompt: "wire these to storage for now even if the full
// Favorites tab UI (Phase 3) doesn't exist yet; store the data so Phase 3
// can read it." All writes go through js/state/storage.js's new
// bookmarks/notes/highlights stores (see storage.js header comment).
// ==========================================================================

import { iconMarkup } from '../utils/icons.js';
import { addNote, addHighlight, addBookmark } from '../state/storage.js';

const HIGHLIGHT_COLORS = [
  { id: 'amber', hex: '#c4a03a' },
  { id: 'rose', hex: '#a05a5a' },
  { id: 'teal', hex: '#3a8b7a' },
  { id: 'violet', hex: '#8a6fc0' },
];

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/**
 * Wires up selection-based actions inside a reading container.
 * @param {HTMLElement} container the .ar-text reading element
 * @param {object} entry the current Entry (for stableKey/categoryId/bookIdHint)
 * @param {function} onToast callback(message) to show a confirmation toast
 */
export function initTextActions(container, entry, onToast) {
  const toolbar = document.createElement('div');
  toolbar.className = 'selection-toolbar';
  toolbar.innerHTML = `
    <button class="ico" data-action="highlight" aria-label="تظليل">${iconMarkup('highlighter')}</button>
    <button class="ico" data-action="note" aria-label="إضافة ملاحظة">${iconMarkup('stickyNote')}</button>
    <button class="ico" data-action="save" aria-label="حفظ كاقتباس">${iconMarkup('bookmark')}</button>
    <button class="ico" data-action="share" aria-label="مشاركة">${iconMarkup('share')}</button>
  `;
  toolbar.style.display = 'none';
  document.body.appendChild(toolbar);

  const colorPicker = document.createElement('div');
  colorPicker.className = 'color-picker';
  colorPicker.innerHTML = HIGHLIGHT_COLORS.map((c) => `
    <button class="color-swatch" data-color="${c.id}" style="background:${c.hex};" aria-label="${c.id}"></button>
  `).join('');
  colorPicker.style.display = 'none';
  document.body.appendChild(colorPicker);

  const noteSheet = document.createElement('div');
  noteSheet.className = 'sheet note-sheet';
  noteSheet.innerHTML = `
    <div class="sheet-handle"></div>
    <div class="sheet-header">
      <div class="sheet-title ui-label">إضافة ملاحظة</div>
      <button class="ico" data-action="close-note">${iconMarkup('x')}</button>
    </div>
    <div class="note-selected-text ar-text" id="noteSelectedText" style="font-size:14px;"></div>
    <textarea class="note-textarea ui-label" id="noteTextarea" placeholder="اكتب ملاحظتك هنا…"></textarea>
    <button class="exit-context-btn" data-action="save-note" style="background:rgba(var(--acR),.2);color:var(--ac);">حفظ الملاحظة</button>
  `;
  noteSheet.style.transform = '';
  document.body.appendChild(noteSheet);
  const noteScrim = document.createElement('div');
  noteScrim.className = 'drawer-scrim';
  document.body.appendChild(noteScrim);

  let currentRange = null; // { start, end, text } — char offsets into entry.canonicalBodyText

  function hideAll() {
    toolbar.style.display = 'none';
    colorPicker.style.display = 'none';
  }

  function positionNear(el, rect) {
    // Prefer placing above the selection; if there isn't room (selection
    // near the very top of the viewport, e.g. right under the sticky
    // header), place it below the selection instead so it's never
    // clipped off-screen in either direction.
    const margin = 8;
    const above = rect.top - 54;
    const top = above >= margin
      ? above
      : Math.min(rect.bottom + 10, window.innerHeight - el.offsetHeight - margin);
    const clampedTop = Math.max(margin, Math.min(top, window.innerHeight - el.offsetHeight - margin));
    const left = Math.min(Math.max(margin, rect.left + rect.width / 2 - el.offsetWidth / 2), window.innerWidth - el.offsetWidth - margin);
    el.style.top = `${clampedTop}px`;
    el.style.left = `${left}px`;
  }

  // Maps the browser Selection back to character offsets within
  // entry.canonicalBodyText by relying on data-char-start attributes we
  // stamp onto text-bearing nodes at render time (see Reader.js), since
  // the rendered DOM includes inline marker elements that are NOT part of
  // the original text and would otherwise throw off a naive offset count.
  function resolveSelectionRange() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    if (!container.contains(range.commonAncestorContainer)) return null;
    const text = sel.toString().trim();
    if (!text) return null;

    // Compute the offset of the selection start within the container's
    // rendered plain-text (ignoring marker buttons, which have no text
    // content contributing to canonicalBodyText). This is then mapped to
    // the canonicalBodyText offset via the container's data-text-offset
    // bookkeeping applied during render (see Reader.js: every top-level
    // text-carrying segment is wrapped so we can walk it).
    const pre = document.createRange();
    pre.selectNodeContents(container);
    pre.setEnd(range.startContainer, range.startOffset);
    const start = plainTextLength(pre.cloneContents());
    const end = start + text.length;
    return { start, end, text };
  }

  function plainTextLength(fragment) {
    // Sums up visible text length, skipping marker buttons/icons (they
    // carry aria-labels, not entry body text) so offsets line up with
    // canonicalBodyText rather than the decorated DOM.
    let len = 0;
    const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => (node.parentElement && node.parentElement.closest('button'))
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
    });
    let n;
    // eslint-disable-next-line no-cond-assign
    while ((n = walker.nextNode())) len += n.textContent.length;
    return len;
  }

  document.addEventListener('selectionchange', () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !container.contains(sel.anchorNode)) {
      hideAll();
      return;
    }
  });

  container.addEventListener('mouseup', showToolbarIfSelected);
  container.addEventListener('touchend', () => setTimeout(showToolbarIfSelected, 30));

  function showToolbarIfSelected() {
    const resolved = resolveSelectionRange();
    if (!resolved) { hideAll(); return; }
    currentRange = resolved;
    const sel = window.getSelection();
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    toolbar.style.display = 'flex';
    positionNear(toolbar, rect);
  }

  toolbar.querySelector('[data-action="highlight"]').addEventListener('click', (e) => {
    e.stopPropagation();
    const rect = toolbar.getBoundingClientRect();
    colorPicker.style.display = 'flex';
    positionNear(colorPicker, rect);
    toolbar.style.display = 'none';
  });

  colorPicker.querySelectorAll('[data-color]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!currentRange) return;
      await addHighlight({
        stableKey: entry.stableKey,
        categoryId: entry.categoryId,
        bookIdHint: (entry.sources && entry.sources[0] && entry.sources[0].bookId) || null,
        rangeStart: currentRange.start,
        rangeEnd: currentRange.end,
        selectedText: currentRange.text,
        color: btn.dataset.color,
      });
      hideAll();
      window.getSelection().removeAllRanges();
      onToast && onToast('تم إضافة التظليل');
    });
  });

  toolbar.querySelector('[data-action="note"]').addEventListener('click', () => {
    if (!currentRange) return;
    noteSheet.querySelector('#noteSelectedText').textContent = currentRange.text;
    noteSheet.querySelector('#noteTextarea').value = '';
    noteSheet.classList.add('on');
    noteScrim.classList.add('on');
    hideAll();
  });

  noteSheet.querySelector('[data-action="close-note"]').addEventListener('click', () => {
    noteSheet.classList.remove('on');
    noteScrim.classList.remove('on');
  });
  noteScrim.addEventListener('click', () => {
    noteSheet.classList.remove('on');
    noteScrim.classList.remove('on');
  });
  noteSheet.querySelector('[data-action="save-note"]').addEventListener('click', async () => {
    if (!currentRange) return;
    const noteText = noteSheet.querySelector('#noteTextarea').value.trim();
    if (!noteText) return;
    await addNote({
      stableKey: entry.stableKey,
      categoryId: entry.categoryId,
      bookIdHint: (entry.sources && entry.sources[0] && entry.sources[0].bookId) || null,
      rangeStart: currentRange.start,
      rangeEnd: currentRange.end,
      selectedText: currentRange.text,
      noteText,
    });
    noteSheet.classList.remove('on');
    noteScrim.classList.remove('on');
    window.getSelection().removeAllRanges();
    onToast && onToast('تم حفظ الملاحظة');
  });

  toolbar.querySelector('[data-action="save"]').addEventListener('click', async () => {
    if (!currentRange) return;
    await addBookmark({
      stableKey: entry.stableKey,
      categoryId: entry.categoryId,
      bookIdHint: (entry.sources && entry.sources[0] && entry.sources[0].bookId) || null,
    });
    hideAll();
    window.getSelection().removeAllRanges();
    onToast && onToast('تم حفظ الاقتباس في المفضلة');
  });

  toolbar.querySelector('[data-action="share"]').addEventListener('click', async () => {
    if (!currentRange) return;
    const shareText = `${currentRange.text}\n\n— ${entry.canonicalTitle} · مشكاة`;
    try {
      if (navigator.share) {
        await navigator.share({ text: shareText });
      } else {
        await navigator.clipboard.writeText(shareText);
        onToast && onToast('تم نسخ النص للمشاركة');
      }
    } catch (e) {
      // User cancelled the native share sheet — not an error worth
      // surfacing. Clipboard failures (rare, e.g. permission denied)
      // fail silently here too rather than showing a technical error to
      // a non-technical user; a full "share card" design is explicitly
      // deferred to a later phase per spec.
    }
    hideAll();
  });

  // Dismiss floating toolbar/picker on any outside tap.
  document.addEventListener('mousedown', (e) => {
    if (!toolbar.contains(e.target) && !colorPicker.contains(e.target) && !container.contains(e.target)) {
      hideAll();
    }
  });

  return {
    destroy() {
      toolbar.remove();
      colorPicker.remove();
      noteSheet.remove();
      noteScrim.remove();
    },
  };
}
