// Starts the browser app and selects the page matching the current URL.

import { state, api, prefetch, setMessage, formValues, runTask, setRefreshHandler } from './shared.js';
import { configureHeader, loadSite, renderHome, renderNewsPage, renderFixturesPage, renderTeamsPage, renderCoachPage } from './content.js';
import { renderAdmin } from './admin.js';

function selectCurrentPage() {
  const currentPath = window.location.pathname.replace(/\/+$/, '') || '/';
  document.querySelectorAll('[data-page]').forEach((section) => {
    section.hidden = section.dataset.page !== currentPath;
  });

  // Theme: underline the menu link for the current page.
  document.querySelectorAll('nav a[href]').forEach((link) => {
    if (link.getAttribute('href') === currentPath) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });

  return currentPath;
}

// Data each page needs, so it can start loading before the page is drawn.
function pageData(path) {
  if (path === '/' || path === '/news' || path === '/fixtures') {
    const urls = ['/api/news', '/api/fixtures'];
    if (path === '/fixtures' && state.user) urls.push('/api/teams');
    return urls;
  }
  if (path === '/teams' && state.user) return ['/api/teams'];
  return [];
}

let renderCount = 0;

async function renderCurrentPage() {
  const currentPath = selectCurrentPage();
  const thisRender = ++renderCount;
  const busy = setTimeout(() => document.documentElement.classList.add('is-routing'), 120);
  try {
    await drawPage(currentPath);
  } finally {
    clearTimeout(busy);
    if (thisRender === renderCount) document.documentElement.classList.remove('is-routing');
  }
}

async function drawPage(currentPath) {
  const routeRenderers = {
    '/': renderHome,
    '/news': renderNewsPage,
    '/fixtures': renderFixturesPage,
    '/teams': renderTeamsPage,
    '/coach': renderCoachPage,
    '/admin': () => renderAdmin(state.adminTab)
  };

  if (routeRenderers[currentPath]) {
    await routeRenderers[currentPath]();
  }
}

async function waitForHomeImages() {
  const images = [...document.querySelectorAll('.site-header img:not([hidden]), [data-page="/"] img:not([hidden])')];
  const background = getComputedStyle(document.querySelector('.hero')).backgroundImage;
  for (const match of background.matchAll(/url\(["']?(.*?)["']?\)/g)) {
    const image = new Image();
    image.src = match[1];
    images.push(image);
  }
  await Promise.all(images.map((image) => image.decode().catch(() => {})));
}

function bindForm(id, endpoint, onSuccess) {
  const form = document.querySelector(id);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    await runTask(async () => {
      const result = await api(endpoint, { method: 'POST', body: formValues(form) });
      form.reset();
      if (onSuccess) await onSuccess(result);
    });
  });
}

function setupMobileMenu() {
  const header = document.querySelector('.site-header');
  const toggle = document.querySelector('#menu-toggle');
  const menu = document.querySelector('#header-menu');

  function setOpen(open) {
    header.classList.toggle('menu-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  }

  toggle.addEventListener('click', () => {
    setOpen(toggle.getAttribute('aria-expanded') !== 'true');
  });

  document.addEventListener('click', (event) => {
    if (event.target.closest('#header-menu a') || event.target.closest('#menu-toggle')) return;
    if (!header.contains(event.target)) setOpen(false);
  });

  menu.addEventListener('click', (event) => {
    if (event.target.closest('a[href]')) setOpen(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
      toggle.focus();
    }
  });

  window.matchMedia('(min-width: 961px)').addEventListener('change', (event) => {
    if (event.matches) setOpen(false);
  });
}

function bindStaticForms() {
  bindForm('#login-form', '/api/auth/login', async (result) => {
    state.user = result.user;
    configureHeader();
    window.location.assign(result.user.must_change_password ? '/change-password' : '/');
  });
  bindForm('#register-form', '/api/auth/register', async (result) => {
    state.user = result.user;
    configureHeader();
    window.location.assign('/');
  });

  document.querySelector('#change-password-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    await runTask(async () => {
      await api('/api/auth/change-password', { method: 'POST', body: formValues(form) });
      setMessage('Password changed.');
      window.location.assign('/');
    });
  });

  document.querySelector('#logout-button').addEventListener('click', async () => {
    await runTask(async () => {
      await api('/api/auth/logout', { method: 'POST', body: {} });
      window.location.assign('/');
    });
  });

  document.querySelectorAll('[data-admin-tab]').forEach((button) => {
    button.addEventListener('click', async () => {
      await runTask(() => renderAdmin(button.dataset.adminTab));
    });
  });

  // Client-side routing for every internal link (menu, logo, hero buttons, "All news"...).
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]');
    if (!link || link.target || link.hasAttribute('download')) return;
    const href = link.getAttribute('href');
    if (!href.startsWith('/') || href.startsWith('//') || href.startsWith('/api/')) return;
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (href !== window.location.pathname) window.history.pushState(null, '', href);
    window.scrollTo(0, 0);
    renderCurrentPage();
  });

  // Start loading a page's data as soon as the pointer rests on its link.
  const warm = (event) => {
    const link = event.target.closest?.('a[href^="/"]');
    if (link) prefetch(...pageData(link.getAttribute('href')));
  };
  document.addEventListener('pointerover', warm, { passive: true });
  document.addEventListener('focusin', warm);
}

function setupInstallableApp() {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
    });
  }

  // Browsers that support a custom install prompt reveal the "Install app" button.
  const installButton = document.querySelector('#install-button');
  let installPrompt = null;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    installButton.hidden = false;
  });
  installButton.addEventListener('click', async () => {
    if (!installPrompt) return;
    installButton.hidden = true;
    await installPrompt.prompt();
    installPrompt = null;
  });
  window.addEventListener('appinstalled', () => {
    installButton.hidden = true;
    setMessage('The app is installed. Open it from your home screen or app list.');
  });

  const showOffline = () => setMessage('You are offline. Showing saved pages until you reconnect.', true);
  window.addEventListener('offline', showOffline);
  window.addEventListener('online', () => {
    setMessage('Back online.');
    renderCurrentPage();
  });
  if (navigator.onLine === false) showOffline();
}

async function start() {
  selectCurrentPage();
  setupMobileMenu();
  bindStaticForms();
  setupInstallableApp();
  const loadingProgress = document.querySelector('#site-loading-progress');
  let redirecting = false;
  
  // Handle browser back/forward buttons
  window.addEventListener('popstate', renderCurrentPage);

  // Load the session, site settings and this page's data at the same time.
  const firstPath = window.location.pathname.replace(/\/+$/, '') || '/';
  prefetch('/api/site', ...pageData(firstPath));
  
  try {
    const auth = await api('/api/auth/me');
    state.user = auth.user;
    configureHeader();
    loadingProgress.value = 30;

    const currentPath = window.location.pathname.replace(/\/+$/, '') || '/';
    if (state.user?.must_change_password) {
      if (currentPath !== '/change-password') {
        redirecting = true;
        window.location.replace('/change-password');
        return;
      }
      setMessage('Choose a new password before using the site.');
      return;
    }

    await loadSite();
    loadingProgress.value = 60;
    await renderCurrentPage();
    loadingProgress.value = 85;
    if (document.documentElement.classList.contains('home-loading')) {
      await waitForHomeImages();
    }
    loadingProgress.value = 100;
  } catch (error) {
    setMessage(error.message || 'The site could not be loaded.', true);
  } finally {
    if (!redirecting) document.documentElement.classList.remove('home-loading');
  }
}


setRefreshHandler(renderCurrentPage);
start();
