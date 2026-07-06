// ==========================================================================
// Contextual Tasbih (السبحة) — per 05-reader.md.
// تسبيح has two forms (00-overview.md Section 3), both handled here:
//   (a) Inline repetition instructions — a counter widget appears only
//       when the reader taps a repetition-marker chip in the text, target
//       count pre-filled from that marker.
//   (b) Standalone tasbih content — an Entry that IS a tasbih itself
//       (rare; filed under whatever category the source tagged it, no
//       dedicated category tile). For these, the counter defaults to
//       visible/active for the whole reading session instead of only
//       appearing at a specific marker tap.
// Also manually invocable any time via a floating action, per spec's
// "should also be optionally invocable manually... if the user just wants
// a tasbih counter available."
// A widget, not a screen: a small floating pill anchored above the bottom
// nav (mirrors .toast's positioning convention) so it doesn't compete with
// the reading text for attention.
// ==========================================================================

import { iconMarkup } from '../utils/icons.js';

export function createTasbihWidget() {
  const el = document.createElement('div');
  el.className = 'tasbih-widget';
  el.innerHTML = `
    <button class="ico tasbih-close" data-action="close" aria-label="إغلاق السبحة">${iconMarkup('x')}</button>
    <div class="tasbih-count" id="tasbihCount">0</div>
    <div class="tasbih-target ui-label" id="tasbihTarget"></div>
    <button class="tasbih-tap" data-action="increment" aria-label="عدّ">${iconMarkup('plus')}</button>
    <button class="ico tasbih-reset" data-action="reset" aria-label="إعادة تصفير">${iconMarkup('rotateCcw')}</button>
  `;

  let count = 0;
  let target = null;

  const countEl = el.querySelector('#tasbihCount');
  const targetEl = el.querySelector('#tasbihTarget');

  function render() {
    countEl.textContent = String(count);
    targetEl.textContent = target ? `من ${target}` : '';
    countEl.classList.toggle('tasbih-count--done', target != null && count >= target);
  }

  function open(newTarget = null) {
    target = newTarget;
    count = 0;
    render();
    el.classList.add('on');
  }

  function close() {
    el.classList.remove('on');
  }

  function increment() {
    count += 1;
    render();
    if (navigator.vibrate) {
      // Gentle haptic tick, consistent with a physical tasbih's tactile
      // feedback — degrades silently on devices/browsers without support.
      navigator.vibrate(target != null && count === target ? [10, 30, 10] : 8);
    }
  }

  el.querySelector('[data-action="increment"]').addEventListener('click', increment);
  el.querySelector('[data-action="reset"]').addEventListener('click', () => { count = 0; render(); });
  el.querySelector('[data-action="close"]').addEventListener('click', close);

  return { el, open, close, increment, isOpen: () => el.classList.contains('on') };
}
