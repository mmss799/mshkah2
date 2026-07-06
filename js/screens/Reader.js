// ==========================================================================
// Reader screen (واجهة القراءة) — per 05-reader.md. The most feature-dense
// screen in the app; features are grouped via progressive disclosure
// (sheets) rather than all shown flat at once, per spec's explicit
// instruction.
//
// Composition:
//   - AppHeader-style top bar (title + settings + khushu toggle) — this
//     screen does NOT reuse components/AppHeader.js as-is (that component
//     is wired to the 5-tab shell + drawer, not a detail/reader screen),
//     but visually matches it for consistency.
//   - textRenderer.js -> inline variant/repetition markers
//   - variantPopup.js -> ⚠ tap target
//   - tasbih.js -> repetition-marker tap target + manual FAB + standalone mode
//   - textActions.js -> selection toolbar (highlight/note/save/share)
//   - readabilitySheet.js -> font/spacing/bg/diacritic/padding settings
//   - Khushu Mode -> single tap toggles a full-chrome-hidden state
//   - Scroll-based progress -> line indicator + % , persisted via
//     storage.js readingProgress (already existed in Phase 1)
// ==========================================================================

import { iconMarkup } from '../utils/icons.js';
import { getEntryById, getEntryByStableKey, isStandaloneTasbihEntry } from '../data/content.js';
import { enterCategory, getContext } from '../state/context.js';
import { getReadingProgress, setReadingProgress, resetReadingProgress, getBookmarksForEntry, addBookmark, removeBookmark } from '../state/storage.js';
import { renderEntryBody } from '../reader/textRenderer.js';
import { createVariantSheet } from '../reader/variantPopup.js';
import { createTasbihWidget } from '../reader/tasbih.js';
import { initTextActions } from '../reader/textActions.js';
import { createReadabilitySheet, loadReaderSettings } from '../reader/readabilitySheet.js';
import { navigate } from '../router.js';

function showToast(host, message) {
  const t = document.createElement('div');
  t.className = 'toast on';
  t.textContent = message;
  host.appendChild(t);
  setTimeout(() => t.classList.remove('on'), 1800);
  setTimeout(() => t.remove(), 2200);
}

function applyReaderCssVars(container, settings) {
  container.style.setProperty('--fs', `${settings.fontSize}px`);
  container.style.setProperty('--lh', settings.lineSpacing);
  container.dataset.bgVariant = settings.bgVariant;
  container.dataset.diacriticColor = settings.diacriticColor;
}

export function createReaderScreen(entryId, { jump } = {}) {
  const entry = getEntryById(entryId);

  const el = document.createElement('div');
  el.className = 'screen page-enter reader-screen';

  if (!entry) {
    el.innerHTML = `
      <div class="empty-state" style="margin-top:60px;">
        <div class="empty-icon">${iconMarkup('bookOpen')}</div>
        <div class="ui-label">تعذر العثور على هذا النص.</div>
        <button class="exit-context-btn" data-action="back">${iconMarkup('arrowRight')} العودة</button>
      </div>
    `;
    el.querySelector('[data-action="back"]').addEventListener('click', () => navigate('home'));
    return el;
  }

  // Entering the Reader for a specific entry puts the app into that
  // entry's category context (per Contextual Scoping, 00-overview.md
  // Section 4) so the accent color matches what's being read, UNLESS the
  // user is already inside a book context (in which case book context
  // taking precedence keeps "Books tab -> read an entry -> back" coherent
  // rather than accent-flickering to the entry's category and back).
  const priorContext = getContext();
  if (priorContext.kind !== 'book') {
    enterCategory(entry.categoryId);
  }

  const standaloneTasbih = isStandaloneTasbihEntry(entry);

  el.innerHTML = `
    <div class="reader-header app-header glass themed-transition" id="readerHeader">
      <button class="ico" data-action="back" aria-label="عودة">${iconMarkup('arrowRight')}</button>
      <div class="reader-header-title app-title ui-label" id="readerHeaderTitle">${escapeHtml(entry.canonicalTitle)}</div>
      <div class="header-actions">
        <button class="ico" data-action="toggle-star" aria-label="حفظ في المفضلة">${iconMarkup('star')}</button>
        <button class="ico" data-action="tasbih-fab-header" aria-label="سبحة">${iconMarkup('sparkle')}</button>
        <button class="ico" data-action="open-settings" aria-label="إعدادات القراءة">${iconMarkup('settings')}</button>
      </div>
    </div>

    <div class="reader-progress-track" id="progressTrack">
      <div class="reader-progress-fill" id="progressFill"></div>
    </div>

    <div class="reader-scroll" id="readerScroll">
      <div class="reader-content" id="readerContent">
        <h1 class="reader-title ar-text" id="readerTitle">${escapeHtml(entry.canonicalTitle)}</h1>
        ${entry.sourceCount > 1 ? `<div class="reader-sources ui-label" id="readerSources"></div>` : ''}
        ${entry.unplacedNotice ? '' : ''}
        <div class="reader-body ar-text" id="readerBody"></div>
        <div class="reader-end-pad" id="readerEndPad"></div>
      </div>
    </div>

    <div class="reader-percent-badge ui-label" id="percentBadge">0%</div>

    <button class="khushu-exit-hint" id="khushuExitHint" style="display:none;">${iconMarkup('eyeOff')} اضغط في المنتصف للخروج من وضع الخشوع</button>
  `;

  const starBtn = el.querySelector('[data-action="toggle-star"]');
  let currentBookmarkId = null;
  (async () => {
    const existing = await getBookmarksForEntry(entry.stableKey);
    if (existing.length > 0) {
      currentBookmarkId = existing[0].id;
      starBtn.innerHTML = iconMarkup('starFilled');
      starBtn.classList.add('starred');
    }
  })();
  starBtn.addEventListener('click', async () => {
    if (currentBookmarkId) {
      await removeBookmark(currentBookmarkId);
      currentBookmarkId = null;
      starBtn.innerHTML = iconMarkup('star');
      starBtn.classList.remove('starred');
      showToast(el, 'تمت الإزالة من المفضلة');
    } else {
      currentBookmarkId = await addBookmark({
        stableKey: entry.stableKey,
        categoryId: entry.categoryId,
        bookIdHint: (entry.sources && entry.sources[0] && entry.sources[0].bookId) || null,
      });
      starBtn.innerHTML = iconMarkup('starFilled');
      starBtn.classList.add('starred');
      showToast(el, 'تم الحفظ في المفضلة');
    }
  });

  const header = el.querySelector('#readerHeader');
  const scrollEl = el.querySelector('#readerScroll');
  const bodyEl = el.querySelector('#readerBody');
  const contentEl = el.querySelector('#readerContent');
  const progressTrack = el.querySelector('#progressTrack');
  const progressFill = el.querySelector('#progressFill');
  const percentBadge = el.querySelector('#percentBadge');
  const endPad = el.querySelector('#readerEndPad');
  const khushuHint = el.querySelector('#khushuExitHint');

  // --- Render body with inline markers ---
  const { html, unplacedRepetitionMarkers } = renderEntryBody(entry, []);
  bodyEl.innerHTML = html;

  if (entry.sourceCount > 1) {
    const srcEl = el.querySelector('#readerSources');
    srcEl.textContent = `مجمّع من ${entry.sourceCount} مصادر: ${(entry.sources || []).map((s) => s.bookTitle).join('، ')}`;
  }

  // --- Variant marker popups ---
  const variantSheetCtl = createVariantSheet();
  el.appendChild(variantSheetCtl.sheet);
  el.appendChild(variantSheetCtl.scrim);
  bodyEl.querySelectorAll('[data-variant-index]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.variantIndex);
      const marker = (entry.variantMarkers || [])[idx];
      if (!marker) return;
      variantSheetCtl.open(marker, {
        reliable: entry.wordLevelDiffReliable !== false,
        caveat: entry.wordLevelDiffCaveat,
      });
    });
  });

  // --- Tasbih widget ---
  const tasbihCtl = createTasbihWidget();
  el.appendChild(tasbihCtl.el);
  bodyEl.querySelectorAll('[data-repetition-index]').forEach((btn) => {
    btn.addEventListener('click', () => {
      tasbihCtl.open(Number(btn.dataset.count));
    });
  });
  el.querySelector('[data-action="tasbih-fab-header"]').addEventListener('click', () => {
    // Manual invocation per spec: "optionally invocable manually even
    // outside a flagged repetition instruction" — no preset target.
    tasbihCtl.open(null);
  });
  if (standaloneTasbih) {
    // Standalone tasbih Entry: default to active/visible for the whole
    // session, per spec, rather than waiting for an in-text tap.
    tasbihCtl.open(null);
  }
  if (unplacedRepetitionMarkers.length > 0 && !standaloneTasbih) {
    // We couldn't reliably place every repetition instruction inline (see
    // textRenderer.js's data-quality note) — rather than lose them
    // silently, surface a small manual-tasbih affordance so the user
    // isn't left wondering where the count went. This is a graceful
    // degradation, not a hidden failure.
    const manualHint = document.createElement('button');
    manualHint.className = 'manual-tasbih-hint ui-label';
    manualHint.innerHTML = `${iconMarkup('sparkle')} هذا النص يتضمن تكرارات — اضغط لفتح السبحة يدويًا`;
    manualHint.addEventListener('click', () => tasbihCtl.open(null));
    contentEl.insertBefore(manualHint, bodyEl);
  }

  // --- Text selection actions ---
  const textActionsCtl = initTextActions(bodyEl, entry, (msg) => showToast(el, msg));

  // --- Readability settings sheet ---
  let readerSettings;
  let readabilitySheetCtl;
  (async () => {
    readerSettings = await loadReaderSettings();
    applyReaderCssVars(contentEl, readerSettings);
    endPad.classList.toggle('on', readerSettings.endPaddingEnabled);
    readabilitySheetCtl = createReadabilitySheet(readerSettings, (settings) => {
      applyReaderCssVars(contentEl, settings);
      endPad.classList.toggle('on', settings.endPaddingEnabled);
    });
    el.appendChild(readabilitySheetCtl.sheet);
    el.appendChild(readabilitySheetCtl.scrim);
  })();

  el.querySelector('[data-action="open-settings"]').addEventListener('click', () => {
    readabilitySheetCtl && readabilitySheetCtl.open();
  });

  // --- Progress tracking (scroll-based, persisted) ---
  let restoring = true;
  function computePercent() {
    const max = scrollEl.scrollHeight - scrollEl.clientHeight;
    if (max <= 0) return 100;
    return Math.round((scrollEl.scrollTop / max) * 100);
  }
  function onScroll() {
    const pct = computePercent();
    progressFill.style.width = `${pct}%`;
    percentBadge.textContent = `${pct}%`;
    if (!restoring) {
      setReadingProgress(entry.stableKey, pct, scrollEl.scrollTop);
    }
  }
  scrollEl.addEventListener('scroll', onScroll, { passive: true });

  (async () => {
    const saved = await getReadingProgress(entry.stableKey);
    if (saved && saved.scrollY) {
      scrollEl.scrollTop = saved.scrollY;
      onScroll();
    }
    // Handle a search-driven "jump to this exact word" request. Runs after
    // any saved-scroll restore so a deep link always wins over stale
    // progress from a previous, different read-through.
    if (jump != null && !Number.isNaN(Number(jump))) {
      scrollToCharOffset(Number(jump));
    }
    restoring = false;
  })();

  function scrollToCharOffset(charOffset) {
    // Find the text node in bodyEl whose original-string position range
    // contains charOffset, by walking the rendered DOM and tracking a
    // running character count against canonicalBodyText (skipping marker
    // buttons, mirroring textActions.js's plainTextLength convention so
    // both stay in agreement about what counts as "text").
    let running = 0;
    let targetNode = null;
    const walker = document.createTreeWalker(bodyEl, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => (node.parentElement && node.parentElement.closest('button'))
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
    });
    let n;
    // eslint-disable-next-line no-cond-assign
    while ((n = walker.nextNode())) {
      const len = n.textContent.length;
      if (running + len >= charOffset) { targetNode = n; break; }
      running += len;
    }
    if (targetNode) {
      const span = document.createElement('span');
      targetNode.parentNode.insertBefore(span, targetNode);
      span.appendChild(targetNode);
      span.classList.add('search-jump-target');
      requestAnimationFrame(() => {
        span.scrollIntoView({ block: 'center' });
        setTimeout(() => span.classList.add('search-jump-flash'), 50);
      });
    }
  }

  // --- Khushu Mode (تbutton in center toggles full chrome hide) ---
  let khushuOn = false;
  function setKhushu(on) {
    khushuOn = on;
    el.classList.toggle('khushu-mode', on);
    header.style.display = on ? 'none' : 'flex';
    progressTrack.style.display = on ? 'none' : 'block';
    percentBadge.style.display = on ? 'none' : 'block';
    if (on) {
      khushuHint.style.display = 'block';
      requestAnimationFrame(() => khushuHint.classList.add('on'));
      setTimeout(() => khushuHint.classList.remove('on'), 2200);
    } else {
      khushuHint.classList.remove('on');
      khushuHint.style.display = 'none';
    }
    // Bottom nav / drawer live outside this screen's element (main.js
    // shell) — toggle a body-level class so main.js's shell CSS can hide
    // the shared chrome too, without this module reaching into
    // main.js's DOM directly.
    document.body.classList.toggle('khushu-active', on);
  }

  let tapStartX = 0;
  let tapStartY = 0;
  scrollEl.addEventListener('pointerdown', (e) => { tapStartX = e.clientX; tapStartY = e.clientY; });
  scrollEl.addEventListener('pointerup', (e) => {
    // Only treat as a "center tap" if it wasn't a drag/scroll gesture and
    // didn't originate on interactive content (markers, selection, links).
    const movedFar = Math.abs(e.clientX - tapStartX) > 8 || Math.abs(e.clientY - tapStartY) > 8;
    if (movedFar) return;
    if (e.target.closest('button') || window.getSelection().toString()) return;
    const rect = scrollEl.getBoundingClientRect();
    const centerZoneX = [rect.left + rect.width * 0.25, rect.left + rect.width * 0.75];
    const centerZoneY = [rect.top + rect.height * 0.3, rect.top + rect.height * 0.7];
    const inCenter = e.clientX >= centerZoneX[0] && e.clientX <= centerZoneX[1]
      && e.clientY >= centerZoneY[0] && e.clientY <= centerZoneY[1];
    if (inCenter) setKhushu(!khushuOn);
  });

  // --- Back navigation ---
  el.querySelector('[data-action="back"]').addEventListener('click', () => {
    document.body.classList.remove('khushu-active');
    navigate(priorContext.kind === 'book' ? 'books' : 'home');
  });

  // --- Cleanup when this screen is torn down (main.js replaces innerHTML
  // on route change, which doesn't call a lifecycle hook, so we watch for
  // detachment the same way Search.js does) ---
  const observer = new MutationObserver(() => {
    if (!document.body.contains(el)) {
      document.body.classList.remove('khushu-active');
      textActionsCtl.destroy();
      observer.disconnect();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  return el;
}

function escapeHtml(s) {
  return (s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
