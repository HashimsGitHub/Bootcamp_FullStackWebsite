// Validates, re-encodes, stores, and serves site images through Express.

import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { requireRoles } from './auth.js';
import { InputError } from './data.js';
import { findNews } from './routes-content.js';
import { requireManagedTeam } from './permissions.js';
import { getSettings, updateSettings } from './site-settings.js';
import { createImageCache } from './cache.js';

// Loaded on first upload only, so the server starts faster.
let sharpModule;
async function loadSharp() {
  sharpModule ??= (await import('sharp')).default;
  return sharpModule;
}

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (request, file, callback) => {
    if (!IMAGE_TYPES.has(file.mimetype)) {
      callback(new InputError('Choose a JPEG, PNG, or WebP image.'));
      return;
    }
    callback(null, true);
  }
});

async function reencode(file) {
  if (!file) {
    throw new InputError('Choose an image to upload.');
  }

  try {
    const sharp = await loadSharp();
    const image = sharp(file.buffer, { limitInputPixels: 40000000 });
    const metadata = await image.metadata();
    if (!['jpeg', 'png', 'webp'].includes(metadata.format)) {
      throw new InputError('Choose a JPEG, PNG, or WebP image.');
    }

    return await image
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
  } catch (error) {
    if (error instanceof InputError) {
      throw error;
    }
    throw new InputError('That image could not be processed. Choose a valid JPEG, PNG, or WebP file.');
  }
}

async function storeImage(db, file) {
  const buffer = await reencode(file);
  const name = `${randomUUID()}.webp`;
  await db.uploadMedia(name, buffer, 'image/webp');
  return name;
}

function requireImageName(name) {
  if (!/^[a-f0-9-]{36}\.webp$/i.test(name)) {
    throw new InputError('That image could not be found.');
  }
}

export function createImagesRouter({ db }) {
  const router = Router();
  const imageCache = createImageCache();

  router.get('/:name', async (request, response) => {
    const name = request.params.name;
    requireImageName(name);
    let image = imageCache.get(name);
    if (!image) {
      image = await db.downloadMedia(name);
      imageCache.set(name, image);
    }
    // Every upload gets a new random name, so browsers can keep images for a year.
    response
      .type('image/webp')
      .set('Cache-Control', 'public, max-age=31536000, immutable')
      .send(image);
  });

  router.post('/site/:field', requireRoles('admin'), upload.single('image'), async (request, response) => {
    const field = request.params.field;
    if (!['logo_image_name', 'hero_image_name'].includes(field)) {
      throw new InputError('Choose a site logo or hero image.');
    }

    const current = await getSettings(db);
    const name = await storeImage(db, request.file);
    try {
      await updateSettings(db, { [field]: name });
    } catch (error) {
      await db.deleteMedia(name);
      throw error;
    }
    if (current[field] && current[field] !== name) {
      await db.deleteMedia(current[field]);
    }
    response.status(201).json({ image_name: name, url: `/api/images/${name}` });
  });

  router.post('/teams/:id', requireRoles('coach', 'admin'), upload.single('image'), async (request, response) => {
    const team = await requireManagedTeam(db, request.user, request.params.id, response);
    if (!team) return;

    const name = await storeImage(db, request.file);
    try {
      await db.updateRows('teams', { image_name: name }, { id: team.id });
    } catch (error) {
      await db.deleteMedia(name);
      throw error;
    }
    if (team.image_name) {
      await db.deleteMedia(team.image_name);
    }
    response.status(201).json({ image_name: name, url: `/api/images/${name}` });
  });

  router.post('/news/:id', requireRoles('coach', 'admin'), upload.single('image'), async (request, response) => {
    const news = await findNews(db, request.params.id);
    if (!news) {
      response.status(404).json({ error: 'That news item could not be found.' });
      return;
    }
    if (request.user.role !== 'admin' && news.author_username !== request.user.username) {
      response.status(403).json({ error: 'You can only change images for your own news.' });
      return;
    }

    const name = await storeImage(db, request.file);
    try {
      await db.updateRows('news', { image_name: name }, { id: news.id });
    } catch (error) {
      await db.deleteMedia(name);
      throw error;
    }
    if (news.image_name) {
      await db.deleteMedia(news.image_name);
    }
    response.status(201).json({ image_name: name, url: `/api/images/${name}` });
  });

  return router;
}
