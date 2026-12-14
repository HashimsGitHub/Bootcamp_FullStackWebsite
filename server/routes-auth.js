// Handles registration, login, logout, and password changes.

import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { EasyDBError } from './easydb.js';
import { InputError, oneRow, requiredText } from './data.js';
import { requireUser } from './auth.js';

const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;
const PASSWORD_MAX_BYTES = 72;

const registerLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many registration attempts. Please try again later.' }
});

const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please try again later.' }
});

function passwordValue(value) {
  if (typeof value !== 'string' || [...value].length < 8 || Buffer.byteLength(value, 'utf8') > PASSWORD_MAX_BYTES) {
    throw new InputError('Password must be at least 8 characters and no more than 72 bytes.');
  }

  return value;
}

function usernameValue(value) {
  if (typeof value !== 'string') {
    throw new InputError('Choose a username using 3 to 20 letters, numbers, or underscores.');
  }

  const username = value.trim().toLowerCase();
  if (!USERNAME_PATTERN.test(username)) {
    throw new InputError('Choose a username using 3 to 20 letters, numbers, or underscores.');
  }

  return username;
}

function joinCodeMatches(expected, supplied) {
  if (typeof supplied !== 'string') {
    return false;
  }

  const expectedHash = Buffer.from(expected);
  const suppliedHash = Buffer.from(supplied);
  return expectedHash.length === suppliedHash.length && timingSafeEqual(expectedHash, suppliedHash);
}

function publicUser(user) {
  return {
    username: user.username,
    role: user.role,
    must_change_password: user.must_change_password === 1
  };
}

function startSession(request, user) {
  request.session = {
    uid: user.uid,
    username: user.username,
    session_version: user.session_version
  };
}

export function createAuthRouter({ db, config }) {
  const router = Router();

  router.get('/me', (request, response) => {
    response.json({ user: request.user ? publicUser(request.user) : null });
  });

  router.post('/register', registerLimit, async (request, response) => {
    const username = usernameValue(request.body?.username);
    const password = passwordValue(request.body?.password);
    if (!joinCodeMatches(config.joinCode, request.body?.joinCode)) {
      response.status(400).json({ error: 'The class join code is not correct.' });
      return;
    }

    const existing = oneRow(await db.select('users', ['username'], { username }));
    if (existing) {
      response.status(409).json({ error: 'That username is already taken.' });
      return;
    }

    const user = {
      username,
      uid: randomUUID(),
      password_hash: await bcrypt.hash(password, 12),
      role: 'player',
      must_change_password: 0,
      session_version: 0,
      created_at: new Date().toISOString()
    };

    try {
      await db.insertRows('users', [user]);
    } catch (error) {
      if (error instanceof EasyDBError) {
        const duplicate = oneRow(await db.select('users', ['username'], { username }));
        if (duplicate) {
          response.status(409).json({ error: 'That username is already taken.' });
          return;
        }
      }

      throw error;
    }

    startSession(request, user);
    response.status(201).json({ user: publicUser(user) });
  });

  router.post('/login', loginLimit, async (request, response) => {
    const username = usernameValue(request.body?.username);
    if (
      typeof request.body?.password !== 'string' ||
      Buffer.byteLength(request.body.password, 'utf8') > PASSWORD_MAX_BYTES
    ) {
      response.status(400).json({ error: 'Enter your username and password.' });
      return;
    }

    const user = oneRow(await db.select('users', [
      'username',
      'uid',
      'password_hash',
      'role',
      'must_change_password',
      'session_version'
    ], { username }));

    if (!user || !(await bcrypt.compare(request.body.password, user.password_hash))) {
      response.status(401).json({ error: 'The username or password is not correct.' });
      return;
    }

    startSession(request, user);
    response.json({ user: publicUser(user) });
  });

  router.post('/logout', (request, response) => {
    request.session = null;
    response.json({ success: true });
  });

  router.post('/change-password', requireUser, async (request, response) => {
    const currentPassword = request.body?.currentPassword;
    const newPassword = passwordValue(request.body?.newPassword);
    if (typeof currentPassword !== 'string' || Buffer.byteLength(currentPassword, 'utf8') > PASSWORD_MAX_BYTES) {
      throw new InputError('Enter your current password.');
    }

    const user = oneRow(await db.select('users', [
      'username',
      'uid',
      'password_hash',
      'role',
      'must_change_password',
      'session_version'
    ], { username: request.user.username }));

    if (!user || !(await bcrypt.compare(currentPassword, user.password_hash))) {
      response.status(401).json({ error: 'The current password is not correct.' });
      return;
    }

    const sessionVersion = user.session_version + 1;
    await db.updateRows('users', {
      password_hash: await bcrypt.hash(newPassword, 12),
      must_change_password: 0,
      session_version: sessionVersion
    }, { username: user.username });

    startSession(request, { ...user, session_version: sessionVersion });
    response.json({ success: true });
  });

  return router;
}
