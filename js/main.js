import { loadContent } from './data/content.js';
import { recordAppOpen } from './data/refreshBanner.js';
import { createAppHeader } from './components/AppHeader.js';
import { createBottomNav } from './components/BottomNav.js';
import { createDrawer } from './components/Drawer.js';
import { createHomeScreen, createCategoryContextScreen } from './screens/Home.js';
import { createStubScreen } from './screens/StubScreen.js';
import { createBooksScreen, createBookContextScreen } from './screens/Books.js';
import { createSearchScreen } from './screens/Search.js';
import { createReaderScreen } from './screens/Reader.js';
import { createFavoritesScreen } from './screens/Favorites.js';
import { createTasksScreen } from './screens/Tasks.js';
import { getContext, subscribe as subscribeContext } from './state/context.js';
import { initRouter, currentTab, onRouteChange, parseReaderRoute } from './router.js';

async function boot() {
  const app = document.getElementById('app');
  app.innerHTML = '';

  await loadContent();
  await recordAppOpen();

  const drawer = createDrawer();
  const header = createAppHeader({ onMenuClick: drawer.open });
  const nav = createBottomNav();

  const screenHost = document.createElement('main');
  screenHost.id = 'screenHost';

  app.append(header, screenHost, nav, drawer.scrim, drawer.el);

  function renderScreen(tab) {
    screenHost.innerHTML = '';
    let screenEl;

    // The Reader route is a full-screen detail view with its OWN header
    // (see js/screens/Reader.js) — the shell's persistent AppHeader is
    // hidden while it's open so the two headers don't stack, matching
    // "the Reader is the most feature-dense screen, everything else takes
    // a back seat" intent. The bottom nav stays visible (Khushu Mode is
    // the only thing that hides it, toggled separately via a body class).
    if (tab === 'reader') {
      const parsed = parseReaderRoute();
      header.style.display = 'none';
      screenEl = parsed ? createReaderScreen(parsed.entryId, { jump: parsed.jump }) : createStubScreen('home');
      screenHost.appendChild(screenEl);
      return;
    }
    header.style.display = 'flex';

    if (tab === 'home') {
      const ctx = getContext();
      screenEl = ctx.kind === 'category' ? createCategoryContextScreen(ctx.id) : createHomeScreen();
    } else if (tab === 'books') {
      const ctx = getContext();
      screenEl = ctx.kind === 'book' ? createBookContextScreen(ctx.id) : createBooksScreen();
    } else if (tab === 'search') {
      screenEl = createSearchScreen();
    } else if (tab === 'favorites') {
      screenEl = createFavoritesScreen();
    } else if (tab === 'tasks') {
      screenEl = createTasksScreen();
    } else {
      screenEl = createStubScreen(tab);
    }
    screenHost.appendChild(screenEl);
  }

  onRouteChange(renderScreen);
  initRouter();
  renderScreen(currentTab());

  // Books tab needs to re-render when entering/exiting a book context via
  // enterBook()/exitContext() (those don't change the URL hash, only the
  // in-memory context — see state/context.js), so the grid <-> book-detail
  // switch happens live without a hash round-trip. Home needs the same
  // treatment for category context (Phase 4 fix — see js/screens/Home.js
  // createCategoryContextScreen comment for why this was broken before).
  subscribeContext(() => {
    const tab = currentTab();
    if (tab === 'books' || tab === 'home') renderScreen(tab);
  });

  // RTL swipe-to-open drawer: touch starting within 30px of the right edge,
  // swiping left, opens the drawer (per 01-design-system.md RTL Rules).
  let touchStartX = null;
  window.addEventListener('touchstart', (e) => {
    const x = e.touches[0].clientX;
    if (x > window.innerWidth - 30) {
      touchStartX = x;
    } else {
      touchStartX = null;
    }
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (touchStartX === null) return;
    const dx = touchStartX - e.touches[0].clientX;
    if (dx > 40) {
      drawer.open();
      touchStartX = null;
    }
  }, { passive: true });
  window.addEventListener('touchend', () => { touchStartX = null; });

  if ('serviceWorker' in navigator) {
    // Register relative to the app's own base path so this still works if
    // the app is ever served from a subpath instead of domain root.
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('[mishkah] service worker registration failed', err);
    });
  }
}

boot();
