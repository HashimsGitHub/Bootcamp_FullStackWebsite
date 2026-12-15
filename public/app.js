// Starts the browser app and selects the page matching the current URL.

import { state, api, setMessage, formValues, runTask, setRefreshHandler } from './shared.js';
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

async function renderCurrentPage() {
  const currentPath = selectCurrentPage();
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

  // Handle navigation link clicks for client-side routing
  document.querySelectorAll('nav a[href], .account-links a[href]').forEach((link) => {
    link.addEventListener('click', (event) => {
      const href = link.getAttribute('href');
      if (href && href.startsWith('/') && !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        window.history.pushState(null, '', href);
        renderCurrentPage();
      }
    });
  });
}

async function start() {
  selectCurrentPage();
  bindStaticForms();
  
  // Handle browser back/forward buttons
  window.addEventListener('popstate', renderCurrentPage);
  
  try {
    const auth = await api('/api/auth/me');
    state.user = auth.user;
    configureHeader();

    const currentPath = window.location.pathname.replace(/\/+$/, '') || '/';
    if (state.user?.must_change_password) {
      if (currentPath !== '/change-password') {
        window.location.replace('/change-password');
        return;
      }
      setMessage('Choose a new password before using the site.');
      return;
    }

    await loadSite();
    await renderCurrentPage();
  } catch (error) {
    setMessage(error.message || 'The site could not be loaded.', true);
  }
}


setRefreshHandler(renderCurrentPage);
start();
