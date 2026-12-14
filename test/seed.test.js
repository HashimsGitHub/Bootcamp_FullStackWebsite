// Checks seed idempotency without contacting EasyDB.

import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { seed } from '../scripts/seed.js';
import { FakeEasyDB } from '../test-support/fake-easydb.js';
import { getSettings, updateSettings } from '../server/site-settings.js';

test('seed creates required data once and only resets the admin when requested', async () => {
  const db = new FakeEasyDB();
  const config = {
    adminUsername: 'admin_one',
    adminPassword: 'initial-password'
  };

  assert.equal(await seed(db, config), true);
  assert.equal(db.schemas.size, 5);
  assert.equal(db.users.length, 1);
  assert.equal(db.users[0].role, 'admin');
  const originalHash = db.users[0].password_hash;
  const originalSite = db.documents.get('site')[0];

  db.users[0].password_hash = await bcrypt.hash('changed-password', 4);
  originalSite.sport_name = 'Chess';
  const changedHash = db.users[0].password_hash;

  assert.equal(await seed(db, config), false);
  assert.equal(db.schemas.size, 5);
  assert.equal(db.users.length, 1);
  assert.equal(db.users[0].password_hash, changedHash);
  assert.equal(db.documents.get('site')[0].sport_name, 'Chess');

  assert.equal(await seed(db, config, { resetAdmin: true }), false);
  assert.equal(db.users[0].session_version, 1);
  assert.equal(await bcrypt.compare('initial-password', db.users[0].password_hash), true);
  assert.notEqual(db.users[0].password_hash, originalHash);
});

test('site settings updates preserve fields omitted from the edit', async () => {
  const db = new FakeEasyDB();
  await db.insertDocument('site', 'settings', {
    site_name: 'Chess Club',
    sport_name: 'Chess',
    tagline: 'Think together.'
  });

  await updateSettings(db, { site_name: 'Community Chess Club' });
  const settings = await getSettings(db);

  assert.equal(settings.site_name, 'Community Chess Club');
  assert.equal(settings.sport_name, 'Chess');
  assert.equal(settings.tagline, 'Think together.');
});
