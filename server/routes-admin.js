// Provides administrator-only user management and site settings.

import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { requireRoles } from './auth.js';
import { InputError, oneRow, requiredText, rowsFrom } from './data.js';
import { getSettings, updateSettings } from './site-settings.js';

const USER_ROLES = new Set(['player', 'coach', 'admin']);
let adminMutation = Promise.resolve();

async function serializeAdminMutation(action) {
  const previous = adminMutation;
  let release;
  adminMutation = new Promise((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await action();
  } finally {
    release();
  }
}

function usernameValue(value) {
  const username = requiredText(value, 'Username', 20).toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    throw new InputError('Choose a username using 3 to 20 letters, numbers, or underscores.');
  }
  return username;
}

function passwordValue(value) {
  if (typeof value !== 'string' || [...value].length < 8 || Buffer.byteLength(value, 'utf8') > 72) {
    throw new InputError('Temporary password must be at least 8 characters and no more than 72 bytes.');
  }
  return value;
}

function publicUser(user) {
  return {
    username: user.username,
    role: user.role,
    created_at: user.created_at,
    must_change_password: user.must_change_password === 1
  };
}

function hasReadableWhiteText(hexColour) {
  const channels = hexColour.slice(1).match(/.{2}/g).map((value) => parseInt(value, 16) / 255);
  const luminance = channels
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
    .reduce((total, channel, index) => total + channel * [0.2126, 0.7152, 0.0722][index], 0);
  return 1.05 / (luminance + 0.05) >= 4.5;
}

export function createAdminRouter({ db }) {
  const router = Router();
  router.use(requireRoles('admin'));

  router.get('/users', async (request, response) => {
    const users = rowsFrom(await db.select('users', [
      'username',
      'role',
      'created_at',
      'must_change_password'
    ], {}, { orderBy: 'username', order: 'asc', limit: 1000 }));
    response.json({ users: users.map(publicUser) });
  });

  router.post('/users', async (request, response) => {
    const username = usernameValue(request.body?.username);
    const password = passwordValue(request.body?.temporary_password);
    const role = request.body?.role;
    if (!USER_ROLES.has(role)) {
      throw new InputError('Choose player, coach, or admin.');
    }

    if (oneRow(await db.select('users', ['username'], { username }))) {
      response.status(409).json({ error: 'That username is already taken.' });
      return;
    }

    const user = {
      username,
      uid: randomUUID(),
      password_hash: await bcrypt.hash(password, 12),
      role,
      must_change_password: 1,
      session_version: 0,
      created_at: new Date().toISOString()
    };
    await db.insertRows('users', [user]);
    response.status(201).json({ user: publicUser(user) });
  });

  router.put('/users/:username/role', async (request, response) => {
    const username = usernameValue(request.params.username);
    const role = request.body?.role;
    if (!USER_ROLES.has(role)) {
      throw new InputError('Choose player, coach, or admin.');
    }

    const updatedUser = await serializeAdminMutation(async () => {
      const current = oneRow(await db.select('users', [
        'username',
        'role',
        'created_at',
        'must_change_password',
        'session_version'
      ], { username }));

      if (!current) {
        response.status(404).json({ error: 'That user could not be found.' });
        return null;
      }

      if (current.role === 'admin' && role !== 'admin') {
        const admins = rowsFrom(await db.select('users', ['username'], { role: 'admin' }));
        if (admins.length <= 1) {
          response.status(409).json({ error: 'The last administrator cannot be demoted.' });
          return null;
        }
      }

      await db.updateRows('users', {
        role,
        session_version: current.session_version + 1
      }, { username });
      return { ...current, role, session_version: current.session_version + 1 };
    });

    if (updatedUser) {
      response.json({ user: publicUser(updatedUser) });
    }
  });

  router.post('/users/:username/reset-password', async (request, response) => {
    const username = usernameValue(request.params.username);
    const temporaryPassword = passwordValue(request.body?.temporary_password);
    const current = oneRow(await db.select('users', [
      'username',
      'session_version'
    ], { username }));

    if (!current) {
      response.status(404).json({ error: 'That user could not be found.' });
      return;
    }

    await db.updateRows('users', {
      password_hash: await bcrypt.hash(temporaryPassword, 12),
      must_change_password: 1,
      session_version: current.session_version + 1
    }, { username });
    response.json({ success: true });
  });

  router.delete('/users/:username', async (request, response) => {
    const username = usernameValue(request.params.username);
    const deleted = await serializeAdminMutation(async () => {
      const current = oneRow(await db.select('users', [
        'username',
        'role'
      ], { username }));
      if (!current) {
        response.status(404).json({ error: 'That user could not be found.' });
        return false;
      }

      if (current.role === 'admin') {
        const admins = rowsFrom(await db.select('users', ['username'], { role: 'admin' }));
        if (admins.length <= 1) {
          response.status(409).json({ error: 'The last administrator cannot be deleted.' });
          return false;
        }
      }

      await db.sqlBatch([
        { sql: 'DELETE FROM team_members WHERE username = ?', args: [username] },
        { sql: 'UPDATE teams SET coach_username = ? WHERE coach_username = ?', args: ['', username] },
        { sql: 'DELETE FROM users WHERE username = ?', args: [username] }
      ]);
      return true;
    });

    if (deleted) {
      response.json({ success: true });
    }
  });

  router.get('/players', async (request, response) => {
    const players = rowsFrom(await db.select('users', ['username'], { role: 'player' }, {
      orderBy: 'username',
      order: 'asc',
      limit: 1000
    }));
    const memberships = rowsFrom(await db.select('team_members', [
      'id',
      'team_id',
      'username',
      'joined_at'
    ], {}, { orderBy: 'joined_at', order: 'asc', limit: 1000 }));
    response.json({ players, memberships });
  });

  router.get('/settings', async (request, response) => {
    response.json({ settings: await getSettings(db) });
  });

  router.put('/settings', async (request, response) => {
    const input = request.body ?? {};
    const changes = {};
    for (const [field, label, maximum] of [
      ['site_name', 'Site name', 100],
      ['sport_name', 'Sport name', 80],
      ['tagline', 'Tagline', 180],
      ['about_text', 'About text', 3000],
      ['contact_note', 'Contact note', 500]
    ]) {
      if (input[field] !== undefined) {
        changes[field] = requiredText(input[field], label, maximum);
      }
    }

    if (input.primary_colour !== undefined) {
      const colour = requiredText(input.primary_colour, 'Primary colour', 7);
      if (!/^#[0-9a-f]{6}$/i.test(colour)) {
        throw new InputError('Primary colour must be a six-digit hex colour.');
      }
      if (!hasReadableWhiteText(colour)) {
        throw new InputError('Choose a darker primary colour so white text stays readable.');
      }
      changes.primary_colour = colour;
    }

    if (!Object.keys(changes).length) {
      throw new InputError('Enter at least one site setting to update.');
    }

    response.json({ settings: await updateSettings(db, changes) });
  });

  return router;
}
