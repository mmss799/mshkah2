import { iconMarkup } from '../utils/icons.js';
import { navigate, currentTab, onRouteChange } from '../router.js';

// Bottom nav: 5 fixed tabs, per 02-navigation-and-home.md.
// Active state = accent-colored dot under icon (.nb.on), not a filled bg.

const TABS = [
  { id: 'home', label: 'الرئيسية', icon: 'home' },
  { id: 'books', label: 'الكتب', icon: 'book' },
  { id: 'search', label: 'البحث', icon: 'search' },
  { id: 'favorites', label: 'المفضلة', icon: 'heart' },
  { id: 'tasks', label: 'أعمال اليوم', icon: 'checkSquare' },
];

export function createBottomNav() {
  const el = document.createElement('nav');
  el.className = 'bottom-nav glass';

  function render() {
    const active = currentTab();
    el.innerHTML = TABS.map((tab) => `
      <button class="nb ${tab.id === active ? 'on' : ''}" data-tab="${tab.id}">
        ${iconMarkup(tab.icon)}
        <span class="ui-label" style="font-size:10.5px;">${tab.label}</span>
      </button>
    `).join('');

    el.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(btn.dataset.tab));
    });
  }

  render();
  onRouteChange(render);

  return el;
}
