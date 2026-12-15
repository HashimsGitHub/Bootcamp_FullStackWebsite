// Shares API access, page state, and safe DOM helpers across browser modules.

const requestHeader = 'X-Community-Request';
export const state = { user: null, settings: null, timezone: 'UTC', adminTab: 'users' };
let refreshHandler = async () => {};

// Remembers GET responses for a short time so switching pages does not refetch
// the same data. Any change (POST/PUT/PATCH/DELETE) clears it.
const GET_CACHE_MS = 30 * 1000;
const getCache = new Map();

export function clearApiCache() {
  getCache.clear();
}

export function setRefreshHandler(handler) {
  refreshHandler = handler;
}

export function refreshPage() {
  return refreshHandler();
}

export function makeElement(tag, text, className = '') {
  const element = document.createElement(tag);
  if (text !== undefined && text !== null) element.textContent = text;
  if (className) element.className = className;
  return element;
}

export function setMessage(message, isError = false) {
  const element = document.querySelector('#message');
  element.textContent = message;
  element.classList.toggle('error', isError);
}

export function api(url, options = {}) {
  const method = options.method || 'GET';
  if (method !== 'GET') {
    getCache.clear();
    return send(url, options, method).finally(clearApiCache);
  }
  if (options.fresh) getCache.delete(url);

  const hit = getCache.get(url);
  if (hit && hit.expires > Date.now()) return hit.promise;
  const promise = send(url, options, method);
  getCache.set(url, { promise, expires: Date.now() + GET_CACHE_MS });
  promise.catch(() => {
    if (getCache.get(url)?.promise === promise) getCache.delete(url);
  });
  return promise;
}

// Starts loading data in the background; errors are ignored here and shown later if needed.
export function prefetch(...urls) {
  for (const url of urls) api(url).catch(() => {});
}

async function send(url, options, method) {
  const headers = new Headers(options.headers || {});
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    headers.set(requestHeader, '1');
  }

  let body = options.body;
  if (body && !(body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(body);
  }

  const response = await fetch(url, {
    method,
    headers,
    body,
    credentials: 'same-origin'
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('The server returned an unreadable response.');
  }
  if (!response.ok) {
    throw new Error(result.error || 'The request could not be completed.');
  }
  return result;
}

export function addField(form, name, labelText, options = {}) {
  const label = makeElement('label', labelText);
  let control;
  if (options.type === 'textarea') {
    control = document.createElement('textarea');
    control.rows = options.rows || 3;
  } else if (options.type === 'select') {
    control = document.createElement('select');
    for (const option of options.options || []) {
      const item = makeElement('option', option.label);
      item.value = option.value;
      control.append(item);
    }
  } else {
    control = document.createElement('input');
    control.type = options.type || 'text';
  }

  control.name = name;
  if (options.value !== undefined) control.value = options.value;
  if (options.required) control.required = true;
  if (options.maxLength) control.maxLength = options.maxLength;
  if (options.minLength) control.minLength = options.minLength;
  if (options.pattern) control.pattern = options.pattern;
  if (options.accept) control.accept = options.accept;
  label.append(control);
  form.append(label);
  return control;
}

export function addButton(parent, text, className = '') {
  const button = makeElement('button', text, className);
  button.type = 'button';
  parent.append(button);
  return button;
}

export function formValues(form) {
  return Object.fromEntries(new FormData(form).entries());
}

export function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Time to be confirmed';
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: state.timezone });
}

export function setImage(element, name, alt) {
  if (!name) {
    element.hidden = true;
    return;
  }
  element.src = `/api/images/${encodeURIComponent(name)}`;
  element.alt = alt;
  element.hidden = false;
}

export function imageCard(parent, name, alt) {
  if (name) {
    const image = makeElement('img');
    image.src = `/api/images/${encodeURIComponent(name)}`;
    image.alt = alt;
    image.loading = 'lazy';
    image.decoding = 'async';
    parent.append(image);
  } else {
    parent.append(makeElement('div', 'Image placeholder', 'placeholder'));
  }
}

export function emptyMessage(parent, text) {
  parent.replaceChildren(makeElement('p', text, 'muted'));
}

export async function runTask(task) {
  setMessage('');
  try {
    await task();
  } catch (error) {
    setMessage(error.message || 'The request could not be completed.', true);
  }
}
