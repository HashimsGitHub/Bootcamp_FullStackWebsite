// Short-lived in-memory caches that keep repeat page visits off the database.

const WRITE_METHODS = new Set([
  'insertRows', 'updateRows', 'deleteRows', 'sqlBatch', 'createTable',
  'insertDocument', 'updateDocument', 'deleteDocument', 'uploadMedia', 'deleteMedia'
]);

// Caches the result of `load` under `key` for `ttlMs`. Concurrent callers share one request.
export function createCache() {
  const store = new Map();

  function get(key, ttlMs, load) {
    const hit = store.get(key);
    if (hit && hit.expires > Date.now()) return hit.promise;
    const promise = Promise.resolve().then(load);
    store.set(key, { promise, expires: Date.now() + ttlMs });
    promise.catch(() => {
      if (store.get(key)?.promise === promise) store.delete(key);
    });
    return promise;
  }

  return { get, clear: () => store.clear() };
}

// Wraps the database so every write clears the read cache on this server.
// A plain wrapper (not a Proxy) because the real EasyDB client is a frozen object.
export function withWriteInvalidation(db, cache) {
  const names = new Set();
  for (let source = db; source && source !== Object.prototype; source = Object.getPrototypeOf(source)) {
    for (const name of Object.getOwnPropertyNames(source)) names.add(name);
  }

  const wrapped = {};
  for (const name of names) {
    if (name === 'constructor' || typeof db[name] !== 'function') continue;
    wrapped[name] = WRITE_METHODS.has(name)
      ? async (...args) => {
        try {
          return await db[name](...args);
        } finally {
          cache.clear();
        }
      }
      : (...args) => db[name](...args);
  }
  return Object.freeze(wrapped);
}

// Keeps recently served images in memory. Image names are random and never reused,
// so a stored image never goes out of date.
export function createImageCache(maxBytes = 50 * 1024 * 1024) {
  const images = new Map();
  let bytes = 0;

  return {
    get(name) {
      const image = images.get(name);
      if (image) {
        images.delete(name);
        images.set(name, image);
      }
      return image;
    },
    set(name, buffer) {
      if (buffer.length > maxBytes / 4) return;
      if (images.has(name)) bytes -= images.get(name).length;
      images.set(name, buffer);
      bytes += buffer.length;
      for (const [oldest, old] of images) {
        if (bytes <= maxBytes) break;
        images.delete(oldest);
        bytes -= old.length;
      }
    }
  };
}
