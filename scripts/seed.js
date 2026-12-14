// Creates the EasyDB tables, default site settings, and initial administrator.

import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createEasyDB } from '../server/easydb.js';
import { readConfig } from '../server/config.js';
import { documentsFrom, oneRow } from '../server/data.js';
import { DEFAULT_SETTINGS } from '../server/site-settings.js';

const TABLES = {
  users: [
    { name: 'username', type: 'TEXT', primaryKey: true },
    { name: 'uid', type: 'TEXT', notNull: true },
    { name: 'password_hash', type: 'TEXT', notNull: true },
    { name: 'role', type: 'TEXT', notNull: true },
    { name: 'must_change_password', type: 'INTEGER', notNull: true },
    { name: 'session_version', type: 'INTEGER', notNull: true },
    { name: 'created_at', type: 'TEXT', notNull: true }
  ],
  teams: [
    { name: 'id', type: 'TEXT', primaryKey: true },
    { name: 'name', type: 'TEXT', notNull: true },
    { name: 'description', type: 'TEXT', notNull: true },
    { name: 'coach_username', type: 'TEXT', notNull: true },
    { name: 'image_name', type: 'TEXT', notNull: true }
  ],
  team_members: [
    { name: 'id', type: 'TEXT', primaryKey: true },
    { name: 'team_id', type: 'TEXT', notNull: true },
    { name: 'username', type: 'TEXT', notNull: true },
    { name: 'joined_at', type: 'TEXT', notNull: true }
  ],
  fixtures: [
    { name: 'id', type: 'TEXT', primaryKey: true },
    { name: 'team_id', type: 'TEXT', notNull: true },
    { name: 'type', type: 'TEXT', notNull: true },
    { name: 'title', type: 'TEXT', notNull: true },
    { name: 'opponent', type: 'TEXT', notNull: true },
    { name: 'venue', type: 'TEXT', notNull: true },
    { name: 'starts_at', type: 'TEXT', notNull: true },
    { name: 'status', type: 'TEXT', notNull: true },
    { name: 'our_score', type: 'TEXT', notNull: true },
    { name: 'their_score', type: 'TEXT', notNull: true },
    { name: 'notes', type: 'TEXT', notNull: true }
  ],
  news: [
    { name: 'id', type: 'TEXT', primaryKey: true },
    { name: 'title', type: 'TEXT', notNull: true },
    { name: 'body', type: 'TEXT', notNull: true },
    { name: 'image_name', type: 'TEXT', notNull: true },
    { name: 'author_username', type: 'TEXT', notNull: true },
    { name: 'published_at', type: 'TEXT', notNull: true }
  ]
};

function tableNames(result) {
  if (!Array.isArray(result?.tables)) {
    throw new Error('EasyDB returned an unexpected table list.');
  }

  return new Set(result.tables.map((table) => (
    typeof table === 'string' ? table : table.name ?? table.table
  )));
}

async function ensureTables(db) {
  const existing = tableNames(await db.listTables());
  for (const [table, columns] of Object.entries(TABLES)) {
    if (!existing.has(table)) {
      await db.createTable(table, columns);
    }
  }
}

async function ensureSiteSettings(db) {
  const result = await db.findDocument('site', 'settings');
  const settings = documentsFrom(result).find((document) => document._id === 'settings');
  if (!settings) {
    await db.insertDocument('site', 'settings', { ...DEFAULT_SETTINGS });
  }
}

async function ensureAdmin(db, config, resetAdmin) {
  const existing = oneRow(await db.select('users', [
    'username',
    'role',
    'session_version'
  ], { username: config.adminUsername }));

  if (existing && existing.role !== 'admin') {
    throw new Error('ADMIN_USERNAME is already used by a non-admin account. Choose another username.');
  }

  if (existing && !resetAdmin) {
    return false;
  }

  const passwordHash = await bcrypt.hash(config.adminPassword, 12);
  if (existing) {
    await db.updateRows('users', {
      password_hash: passwordHash,
      must_change_password: 0,
      session_version: existing.session_version + 1
    }, { username: config.adminUsername });
    return false;
  }

  await db.insertRows('users', [{
    username: config.adminUsername,
    uid: randomUUID(),
    password_hash: passwordHash,
    role: 'admin',
    must_change_password: 0,
    session_version: 0,
    created_at: new Date().toISOString()
  }]);
  return true;
}

export async function seed(db, config, { resetAdmin = false } = {}) {
  await ensureTables(db);
  await ensureSiteSettings(db);
  return ensureAdmin(db, config, resetAdmin);
}

async function main() {
  await import('dotenv/config');
  const args = process.argv.slice(2);
  const resetAdmin = args.length === 1 && args[0] === '--reset-admin';
  if (args.length && !resetAdmin) {
    throw new Error('Use npm run seed or npm run seed -- --reset-admin.');
  }

  const config = readConfig();
  const db = createEasyDB({
    EASYDB_API_KEY: config.apiKey,
    EASYDB_BASE_URL: config.baseUrl
  });
  const adminCreated = await seed(db, config, { resetAdmin });
  console.log(adminCreated
    ? 'Seed complete. The initial administrator was created.'
    : 'Seed complete. Existing user and site data were kept.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message || 'Seed failed.');
    process.exitCode = 1;
  });
}
