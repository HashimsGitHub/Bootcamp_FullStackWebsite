// Builds the Express application and connects its API routes.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieSession from 'cookie-session';
import express from 'express';
import multer from 'multer';
import { EasyDBError } from './easydb.js';
import { resolveSession } from './auth.js';
import { InputError } from './data.js';
import { createAdminRouter } from './routes-admin.js';
import { createAuthRouter } from './routes-auth.js';
import { createContentRouter } from './routes-content.js';
import { createImagesRouter } from './routes-images.js';
import { createTeamsRouter } from './routes-teams.js';
import { createCache, withWriteInvalidation } from './cache.js';
import { getSettings, DEFAULT_SETTINGS } from './site-settings.js';

const publicDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');
const CHANGE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
// Public read-only routes that never use the signed-in user, so they skip the user lookup.
const PUBLIC_READS = /^\/(?:health|site|news|fixtures|images\/[^/]+)$/;
const READ_CACHE_MS = 20 * 1000;
const SPORT_IMAGE_MAX_AGE = 7 * 24 * 60 * 60;
const MANIFEST_MAX_AGE = 5 * 60;
const DEFAULT_THEME_COLOUR = '#0d0f13';
const HEX_COLOUR = /^#[0-9a-f]{6}$/i;
const SHORT_NAME_LENGTH = 12;

// Home-screen labels are short, so keep whole words that fit under the icon.
function shortName(name) {
  if (name.length <= SHORT_NAME_LENGTH) return name;
  let result = '';
  for (const word of name.split(/\s+/)) {
    const next = result ? `${result} ${word}` : word;
    if (next.length > SHORT_NAME_LENGTH) break;
    result = next;
  }
  return result || name.slice(0, SHORT_NAME_LENGTH);
}

export function buildManifest(settings) {
  const name = String(settings.site_name || 'Community Sports Club').slice(0, 45);
  const themeColour = HEX_COLOUR.test(settings.primary_colour) ? settings.primary_colour : DEFAULT_THEME_COLOUR;
  return {
    id: '/',
    name,
    short_name: shortName(name),
    description: String(settings.tagline || '').slice(0, 300),
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: DEFAULT_THEME_COLOUR,
    theme_color: themeColour,
    lang: 'en',
    categories: ['sports'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ]
  };
}

export function createApp({ db: database, config, staticDirectory = publicDirectory }) {
  const app = express();
  const cache = createCache();
  const db = withWriteInvalidation(database, cache);

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(cookieSession({
    name: 'community_session',
    keys: [config.sessionSecret],
    httpOnly: true,
    sameSite: 'lax',
    secure: config.production,
    maxAge: 8 * 60 * 60 * 1000
  }));
  app.use(express.json({ limit: '100kb' }));

  app.use('/api', (request, response, next) => {
    if (CHANGE_METHODS.has(request.method) && request.get('X-Community-Request') !== '1') {
      response.status(403).json({ error: 'This request is missing its required safety header.' });
      return;
    }
    next();
  });
  app.use('/api', (request, response, next) => {
    if (request.method === 'GET' && PUBLIC_READS.test(request.path)) {
      next();
      return;
    }
    resolveSession(db, request, response, next);
  });
  app.use('/api', (request, response, next) => {
    const allowedPath = [
      '/auth/me',
      '/auth/logout',
      '/auth/change-password'
    ].includes(request.path);
    if (request.user?.must_change_password === 1 && !allowedPath) {
      response.status(403).json({ error: 'Change your temporary password before continuing.' });
      return;
    }
    next();
  });

  app.get('/api/health', (request, response) => {
    response.json({ status: 'ok' });
  });

  app.get('/api/site', async (request, response) => {
    response.json({
      settings: await cache.get('settings', READ_CACHE_MS, () => getSettings(db)),
      timezone: config.timezone
    });
  });

  app.use('/api/auth', createAuthRouter({ db, config }));
  app.use('/api/teams', createTeamsRouter({ db, cache, ttl: READ_CACHE_MS }));
  app.use('/api', createContentRouter({ db, cache, ttl: READ_CACHE_MS }));
  app.use('/api/admin', createAdminRouter({ db }));
  app.use('/api/images', createImagesRouter({ db }));

  app.use('/api', (request, response) => {
    response.status(404).json({ error: 'That API route could not be found.' });
  });

  // The installable app takes its name and colour from Site settings, falling
  // back to the defaults so the manifest always loads.
  app.get('/manifest.webmanifest', async (request, response) => {
    let settings = DEFAULT_SETTINGS;
    try {
      settings = await cache.get('settings', READ_CACHE_MS, () => getSettings(db));
    } catch {
      response.set('Cache-Control', 'no-store');
    }
    if (!response.get('Cache-Control')) {
      response.set('Cache-Control', `public, max-age=${MANIFEST_MAX_AGE}`);
    }
    response.type('application/manifest+json').send(JSON.stringify(buildManifest(settings)));
  });

  app.use(express.static(staticDirectory, {
    index: 'index.html',
    setHeaders(response, filePath) {
      if (filePath.includes(`${path.sep}images${path.sep}sports${path.sep}`)) {
        response.set('Cache-Control', `public, max-age=${SPORT_IMAGE_MAX_AGE}`);
      } else if (filePath.includes(`${path.sep}icons${path.sep}`)) {
        response.set('Cache-Control', `public, max-age=${SPORT_IMAGE_MAX_AGE}`);
      } else if (filePath.endsWith(`${path.sep}sw.js`)) {
        // Browsers must always see the newest service worker.
        response.set('Cache-Control', 'no-cache');
      }
    }
  }));
  app.get(/^(?!\/api\/).*/, (request, response) => {
    response.sendFile(path.join(staticDirectory, 'index.html'));
  });

  app.use((error, request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }

    if (error instanceof InputError) {
      response.status(error.status).json({ error: error.message });
      return;
    }

    if (error instanceof EasyDBError) {
      const status = error.status === 429 ? 429 : 503;
      const message = error.status === 429
        ? 'The site has reached its data plan limit. Please try again later.'
        : 'The site data service is temporarily unavailable. Please try again later.';
      response.status(status).json({ error: message });
      return;
    }

    if (error instanceof multer.MulterError) {
      const tooLarge = error.code === 'LIMIT_FILE_SIZE';
      response.status(tooLarge ? 413 : 400).json({
        error: tooLarge ? 'Images must be 2 MB or smaller.' : 'Upload one image using the image field.'
      });
      return;
    }

    if (error?.type === 'entity.too.large') {
      response.status(413).json({ error: 'That request is too large.' });
      return;
    }

    response.status(500).json({ error: 'The server could not complete the request.' });
  });

  return app;
}
