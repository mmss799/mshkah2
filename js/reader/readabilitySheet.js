// ==========================================================================
// Readability Controls sheet — per 05-reader.md "Readability Controls".
// Font size (14-38px), line spacing, background variants, diacritic color,
// end-of-text padding toggle. All persisted via storage.js settings blob
// (extends Phase 1's existing pattern, one 'app' settings row).
// ==========================================================================

import { iconMarkup } from '../utils/icons.js';
import { getSetting, setSetting } from '../state/storage.js';

const DEFAULTS = {
  fontSize: 22,
  lineSpacing: 2.1,
  bgVariant: 'default', // 'default' | 'warm' | 'cool'
  diacriticColor: 'default', // 'default' | 'muted' | 'off'
  endPaddingEnabled: false,
};

const BG_VARIANTS = [
  { id: 'default', label: 'افتراضي' },
  { id: 'warm', label: 'دافئ' },
  { id: 'cool', label: 'بارد' },
];

const DIACRITIC_OPTIONS = [
  { id: 'default', label: 'اللون الافتراضي' },
  { id: 'muted', label: 'باهت' },
  { id: 'off', label: 'بلون النص' },
];

export async function loadReaderSettings() {
  const saved = await getSetting('readerSettings');
  return { ...DEFAULTS, ...(saved || {}) };
}

async function saveReaderSettings(settings) {
  await setSetting('readerSettings', settings);
}

/**
 * @param {object} initialSettings from loadReaderSettings()
 * @param {function} onChange(settings) called whenever any control changes
 */
export function createReadabilitySheet(initialSettings, onChange) {
  let settings = { ...initialSettings };

  const sheet = document.createElement('div');
  sheet.className = 'sheet readability-sheet';
  sheet.innerHTML = `
    <div class="sheet-handle"></div>
    <div class="sheet-header">
      <div class="sheet-title ui-label">${iconMarkup('settings')} إعدادات القراءة</div>
      <button class="ico" data-action="close">${iconMarkup('x')}</button>
    </div>

    <div class="rc-row">
      <div class="rc-label ui-label">${iconMarkup('type')} حجم الخط</div>
      <div class="rc-stepper">
        <button class="ico" data-action="font-dec" aria-label="أصغر">${iconMarkup('minus')}</button>
        <span class="rc-value ui-label" id="fontSizeValue"></span>
        <button class="ico" data-action="font-inc" aria-label="أكبر">${iconMarkup('plus')}</button>
      </div>
    </div>

    <div class="rc-row">
      <div class="rc-label ui-label">تباعد الأسطر</div>
      <div class="rc-stepper">
        <button class="ico" data-action="line-dec" aria-label="أقل">${iconMarkup('minus')}</button>
        <span class="rc-value ui-label" id="lineSpacingValue"></span>
        <button class="ico" data-action="line-inc" aria-label="أكثر">${iconMarkup('plus')}</button>
      </div>
    </div>

    <div class="rc-row rc-row--col">
      <div class="rc-label ui-label">خلفية القراءة</div>
      <div class="rc-chip-row" id="bgVariantRow">
        ${BG_VARIANTS.map((v) => `<button class="so-btn ui-label" data-bg="${v.id}">${v.label}</button>`).join('')}
      </div>
    </div>

    <div class="rc-row rc-row--col">
      <div class="rc-label ui-label">لون الحركات (التشكيل)</div>
      <div class="rc-chip-row" id="diacriticRow">
        ${DIACRITIC_OPTIONS.map((v) => `<button class="so-btn ui-label" data-diac="${v.id}">${v.label}</button>`).join('')}
      </div>
    </div>

    <div class="rc-row">
      <div class="rc-label ui-label">مساحة فارغة بعد نهاية النص</div>
      <label class="tog">
        <input type="checkbox" id="endPaddingToggle" />
        <span class="tsl"></span>
      </label>
    </div>
  `;

  const scrim = document.createElement('div');
  scrim.className = 'drawer-scrim';

  function render() {
    sheet.querySelector('#fontSizeValue').textContent = `${settings.fontSize}px`;
    sheet.querySelector('#lineSpacingValue').textContent = settings.lineSpacing.toFixed(1);
    sheet.querySelectorAll('[data-bg]').forEach((b) => b.classList.toggle('active', b.dataset.bg === settings.bgVariant));
    sheet.querySelectorAll('[data-diac]').forEach((b) => b.classList.toggle('active', b.dataset.diac === settings.diacriticColor));
    sheet.querySelector('#endPaddingToggle').checked = settings.endPaddingEnabled;
  }

  async function update(patch) {
    settings = { ...settings, ...patch };
    render();
    await saveReaderSettings(settings);
    onChange(settings);
  }

  sheet.querySelector('[data-action="close"]').addEventListener('click', close);
  scrim.addEventListener('click', close);
  function close() {
    sheet.classList.remove('on');
    scrim.classList.remove('on');
  }
  function open() {
    render();
    sheet.classList.add('on');
    scrim.classList.add('on');
  }

  sheet.querySelector('[data-action="font-dec"]').addEventListener('click', () => update({ fontSize: Math.max(14, settings.fontSize - 2) }));
  sheet.querySelector('[data-action="font-inc"]').addEventListener('click', () => update({ fontSize: Math.min(38, settings.fontSize + 2) }));
  sheet.querySelector('[data-action="line-dec"]').addEventListener('click', () => update({ lineSpacing: Math.max(1.4, +(settings.lineSpacing - 0.1).toFixed(1)) }));
  sheet.querySelector('[data-action="line-inc"]').addEventListener('click', () => update({ lineSpacing: Math.min(3.0, +(settings.lineSpacing + 0.1).toFixed(1)) }));

  sheet.querySelectorAll('[data-bg]').forEach((b) => b.addEventListener('click', () => update({ bgVariant: b.dataset.bg })));
  sheet.querySelectorAll('[data-diac]').forEach((b) => b.addEventListener('click', () => update({ diacriticColor: b.dataset.diac })));
  sheet.querySelector('#endPaddingToggle').addEventListener('change', (e) => update({ endPaddingEnabled: e.target.checked }));

  render();

  return { sheet, scrim, open, close };
}
