// Reads and safely merges the single editable site settings document.

import { documentData, documentsFrom } from './data.js';

export const DEFAULT_SETTINGS = Object.freeze({
  site_name: 'Community Sports Club',
  sport_name: 'Community sport',
  tagline: 'A place to play, learn and belong.',
  about_text: 'Welcome to our community sports club.',
  contact_note: 'Ask a coach for club information.',
  primary_colour: '#1e5b42',
  logo_image_name: '',
  hero_image_name: ''
});

export async function getSettings(db) {
  const result = await db.findDocument('site', 'settings');
  const document = documentsFrom(result).find((item) => item._id === 'settings');
  return { ...DEFAULT_SETTINGS, ...(documentData(document) ?? {}) };
}

export async function updateSettings(db, changes) {
  const result = await db.findDocument('site', 'settings');
  const document = documentsFrom(result).find((item) => item._id === 'settings');
  const current = documentData(document) ?? {};
  const updated = { ...DEFAULT_SETTINGS, ...current, ...changes };

  if (document) {
    await db.updateDocument('site', 'settings', updated);
  } else {
    await db.insertDocument('site', 'settings', updated);
  }

  return updated;
}
