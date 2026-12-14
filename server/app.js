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
import { getSettings } from './site-settings.js';

const publicDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');
const CHANGE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function createApp({ db, config, staticDirectory = publicDirectory }) {
  const app = express();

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
  app.use('/api', (request, response, next) => resolveSession(db, request, response, next));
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
      settings: await getSettings(db),
      timezone: config.timezone
    });
  });

  app.use('/api/auth', createAuthRouter({ db, config }));
  app.use('/api/teams', createTeamsRouter({ db }));
  app.use('/api', createContentRouter({ db }));
  app.use('/api/admin', createAdminRouter({ db }));
  app.use('/api/images', createImagesRouter({ db }));

  app.use('/api', (request, response) => {
    response.status(404).json({ error: 'That API route could not be found.' });
  });

  app.use(express.static(staticDirectory, { index: 'index.html' }));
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
