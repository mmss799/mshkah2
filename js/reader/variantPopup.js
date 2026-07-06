// ==========================================================================
// Narration Variant Marker popup — per 05-reader.md "Narration Variant
// Markers (⚠)". Tapping a ⚠ marker shows which book(s) used which wording
// at that exact spot. Renders in a small bottom sheet, consistent with the
// rest of the app's progressive-disclosure pattern (.sheet from
// components.css).
// ==========================================================================

import { iconMarkup } from '../utils/icons.js';
import { getBookById } from '../data/content.js';

function variantRowHtml(v) {
  const book = getBookById(v.bookId);
  const bookTitle = book ? book.title : v.bookId;
  const text = v.text == null
    ? '<span class="variant-missing ui-label">(غير موجود في هذا المصدر)</span>'
    : `<span class="ar-text" style="font-size:15px;">${escapeHtml(v.text)}</span>`;
  return `
    <div class="variant-row">
      <div class="variant-row-book ui-label">${escapeHtml(bookTitle)}</div>
      <div class="variant-row-text">${text}</div>
    </div>
  `;
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function createVariantSheet() {
  const sheet = document.createElement('div');
  sheet.className = 'sheet variant-sheet';
  sheet.innerHTML = `
    <div class="sheet-handle"></div>
    <div class="sheet-header">
      <div class="sheet-title ui-label">${iconMarkup('alertTriangle')} اختلاف بين المصادر</div>
      <button class="ico" data-action="close">${iconMarkup('x')}</button>
    </div>
    <div class="sheet-caveat ui-label" id="variantCaveat" style="display:none;"></div>
    <div class="variant-list" id="variantList"></div>
  `;
  const scrim = document.createElement('div');
  scrim.className = 'drawer-scrim';

  function close() {
    sheet.classList.remove('on');
    scrim.classList.remove('on');
  }

  function open(marker, { reliable, caveat } = {}) {
    const list = sheet.querySelector('#variantList');
    list.innerHTML = (marker.variants || []).map(variantRowHtml).join('');
    const caveatEl = sheet.querySelector('#variantCaveat');
    if (!reliable && caveat) {
      caveatEl.style.display = 'block';
      caveatEl.innerHTML = `${iconMarkup('info')} ${escapeHtml(caveat)}`;
    } else {
      caveatEl.style.display = 'none';
    }
    sheet.classList.add('on');
    scrim.classList.add('on');
  }

  sheet.querySelector('[data-action="close"]').addEventListener('click', close);
  scrim.addEventListener('click', close);

  return { sheet, scrim, open, close };
}
