// Checks the installable-app pieces: the manifest reflects Site settings and
// the service worker is served fresh.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { buildManifest, createApp } from '../server/app.js';
import { FakeEasyDB } from '../test-support/fake-easydb.js';

const config = {
  sessionSecret: 'test-secret-with-more-than-thirty-two-characters',
  joinCode: 'class-code',
  timezone: 'UTC',
  production: false
};

async function startServer(t, db) {
  const server = createServer(createApp({ db, config }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test('the web manifest uses the club name and colour from site settings', async (t) => {
  const db = new FakeEasyDB();
  db.documents.set('site', [{
    _id: 'settings',
    site_name: 'Riverside Hawks Cricket Club',
    tagline: 'Play hard, play fair.',
    primary_colour: '#123456'
  }]);
  const base = await startServer(t, db);

  const response = await fetch(`${base}/manifest.webmanifest`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/manifest\+json/);
  const manifest = await response.json();
  assert.equal(manifest.name, 'Riverside Hawks Cricket Club');
  assert.equal(manifest.short_name, 'Riverside');
  assert.equal(manifest.theme_color, '#123456');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some((icon) => icon.purpose === 'maskable'));
});

test('an unusable primary colour falls back to the default theme colour', () => {
  const manifest = buildManifest({ site_name: 'Club', primary_colour: 'red; url(evil)' });
  assert.equal(manifest.theme_color, '#0d0f13');
  assert.equal(manifest.short_name, 'Club');
});

test('the service worker is never cached by browsers', async (t) => {
  const base = await startServer(t, new FakeEasyDB());
  const response = await fetch(`${base}/sw.js`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-cache');
});
