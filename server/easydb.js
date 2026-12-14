// Keeps all server-side requests to the EasyDB API in one place.

const DEFAULT_BASE_URL = 'https://easy-db.cloud';

export class EasyDBError extends Error {
  constructor(status) {
    const message = status === 429
      ? 'EasyDB has reached a plan limit. Please try again later or check your plan.'
      : status === 403
        ? 'EasyDB rejected the configured API key.'
        : `EasyDB request failed with status ${status}.`;

    super(message);
    this.name = 'EasyDBError';
    this.status = status;
  }
}

export function createEasyDB(env = process.env) {
  const apiKey = env.EASYDB_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('EASYDB_API_KEY is required.');
  }

  const baseUrl = new URL(env.EASYDB_BASE_URL || DEFAULT_BASE_URL);
  if (
    baseUrl.protocol !== 'https:' ||
    baseUrl.username ||
    baseUrl.password ||
    baseUrl.search ||
    baseUrl.hash
  ) {
    throw new Error('EASYDB_BASE_URL must be a secure HTTPS URL.');
  }

  const basePath = baseUrl.pathname.replace(/\/+$/, '');
  const apiRoot = `${baseUrl.origin}${basePath.endsWith('/api/v1') ? basePath : `${basePath}/api/v1`}`;

  async function request(path, { method = 'GET', body, headers = {} } = {}) {
    const requestHeaders = new Headers(headers);
    requestHeaders.set('Authorization', `Bearer ${apiKey}`);
    requestHeaders.set('Accept', 'application/json');
    let requestBody = body;

    if (body !== undefined && !(body instanceof FormData)) {
      requestHeaders.set('Content-Type', 'application/json');
      requestBody = JSON.stringify(body);
    }

    const response = await fetch(`${apiRoot}${path}`, {
      method,
      headers: requestHeaders,
      body: requestBody
    });

    let data;
    try {
      data = await response.json();
    } catch {
      if (!response.ok) {
        throw new EasyDBError(response.status);
      }
      throw new Error('EasyDB returned an invalid JSON response.');
    }

    if (!response.ok) {
      throw new EasyDBError(response.status);
    }

    if (data?.success === false) {
      throw new EasyDBError(response.status || 500);
    }

    return data;
  }

  async function download(path) {
    const response = await fetch(`${apiRoot}${path}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: '*/*'
      }
    });

    if (!response.ok) {
      throw new EasyDBError(response.status);
    }

    return Buffer.from(await response.arrayBuffer());
  }

  return Object.freeze({
    authMe: () => request('/auth/me'),
    sqlUsage: () => request('/sql/usage'),
    listTables: () => request('/sql/tables'),
    createTable: (table, columns) => request('/sql/tables', {
      method: 'POST',
      body: { table, columns }
    }),
    select: (table, columns, where = {}, options = {}) => {
      const body = { table, columns, ...options };
      if (Object.keys(where).length) {
        body.where = where;
      }
      return request('/sql/select', { method: 'POST', body });
    },
    insertRows: (table, rows) => request('/sql/insert', {
      method: 'POST',
      body: { table, rows }
    }),
    updateRows: (table, set, where) => {
      requireWhere(where);
      return request('/sql/update', {
        method: 'PUT',
        body: { table, set, where }
      });
    },
    deleteRows: (table, where) => {
      requireWhere(where);
      return request('/sql/delete', {
        method: 'DELETE',
        body: { table, where }
      });
    },
    sqlBatch: (statements) => request('/sql/query', {
      method: 'POST',
      body: { statements }
    }),
    findDocument: (collection, id) => request('/find', {
      method: 'POST',
      body: id ? { collection, id } : { collection }
    }),
    insertDocument: (collection, id, data) => request('/insert', {
      method: 'POST',
      body: { collection, id, data }
    }),
    updateDocument: (collection, id, data) => request('/update', {
      method: 'PUT',
      body: { collection, id, data }
    }),
    deleteDocument: (collection, id) => request('/delete', {
      method: 'DELETE',
      body: { collection, id }
    }),
    uploadMedia: (filename, buffer, contentType) => {
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: contentType }), filename);
      return request('/media/upload', { method: 'POST', body: form });
    },
    listMedia: () => request('/media/list'),
    downloadMedia: (filename) => download(`/media/download?filename=${encodeURIComponent(filename)}`),
    deleteMedia: (filename) => request(`/media/delete?filename=${encodeURIComponent(filename)}`, {
      method: 'DELETE'
    })
  });
}

function requireWhere(where) {
  if (!where || typeof where !== 'object' || !Object.keys(where).length) {
    throw new Error('EasyDB updates and deletes need a specific where condition.');
  }
}
