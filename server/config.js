// Loads and validates private settings required by the server.

const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;

export function readConfig(env = process.env) {
  const required = [
    'EASYDB_API_KEY',
    'EASYDB_BASE_URL',
    'SESSION_SECRET',
    'JOIN_CODE',
    'SITE_TIMEZONE',
    'ADMIN_USERNAME',
    'ADMIN_PASSWORD'
  ];
  const missing = required.filter((name) => !env[name]);

  if (missing.length) {
    throw new Error(`Missing required environment settings: ${missing.join(', ')}.`);
  }

  if (env.SESSION_SECRET.length < 32 || env.SESSION_SECRET.startsWith('replace-')) {
    throw new Error('SESSION_SECRET must be a private value with at least 32 characters.');
  }

  if (env.JOIN_CODE.startsWith('replace-')) {
    throw new Error('JOIN_CODE must be changed from its example value.');
  }

  const adminUsername = env.ADMIN_USERNAME.trim().toLowerCase();
  if (!USERNAME_PATTERN.test(adminUsername)) {
    throw new Error('ADMIN_USERNAME must be 3 to 20 lowercase letters, numbers, or underscores.');
  }

  if (
    [...env.ADMIN_PASSWORD].length < 8 ||
    Buffer.byteLength(env.ADMIN_PASSWORD, 'utf8') > 72 ||
    env.ADMIN_PASSWORD.startsWith('replace-')
  ) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters and no more than 72 bytes.');
  }

  const timezone = env.SITE_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone });
  } catch {
    throw new Error('SITE_TIMEZONE must be a valid time zone.');
  }

  return Object.freeze({
    apiKey: env.EASYDB_API_KEY.trim(),
    baseUrl: env.EASYDB_BASE_URL || 'https://easy-db.cloud',
    sessionSecret: env.SESSION_SECRET,
    joinCode: env.JOIN_CODE,
    timezone,
    adminUsername,
    adminPassword: env.ADMIN_PASSWORD,
    production: env.NODE_ENV === 'production'
  });
}
