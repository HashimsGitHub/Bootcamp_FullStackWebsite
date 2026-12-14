// Verifies server permissions with an in-memory EasyDB implementation.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import bcrypt from 'bcryptjs';
import { createApp } from '../server/app.js';
import { EasyDBError } from '../server/easydb.js';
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
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

async function request(base, path, { method = 'GET', body, cookie, csrf = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (csrf) headers['X-Community-Request'] = '1';
  if (cookie) headers.Cookie = cookie;
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  let data = {};
  if (response.headers.get('content-type')?.includes('application/json')) {
    data = await response.json();
  }
  return { response, data };
}

async function signedInCookie(base, username, password) {
  const { response, data } = await request(base, '/api/auth/login', {
    method: 'POST',
    body: { username, password }
  });
  assert.equal(response.status, 200);
  const cookies = response.headers.getSetCookie().map((cookie) => cookie.split(';')[0]);
  return { cookie: cookies.join('; '), user: data.user };
}

function user(username, role, passwordHash, overrides = {}) {
  return {
    username,
    uid: `uid-${username}`,
    password_hash: passwordHash,
    role,
    must_change_password: 0,
    session_version: 0,
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides
  };
}

test('a visitor cannot join a team', async (t) => {
  const db = new FakeEasyDB();
  db.teams.push({ id: 'team-one', name: 'Team One', description: '', coach_username: 'coach_a', image_name: '' });
  const base = await startServer(t, db);

  const { response } = await request(base, '/api/teams/team-one/join', { method: 'POST', body: {} });

  assert.equal(response.status, 401);
  assert.equal(db.team_members.length, 0);
});

test('a player cannot create a fixture', async (t) => {
  const passwordHash = await bcrypt.hash('player-password', 4);
  const db = new FakeEasyDB();
  db.users.push(user('player_a', 'player', passwordHash));
  const base = await startServer(t, db);
  const { cookie } = await signedInCookie(base, 'player_a', 'player-password');

  const { response } = await request(base, '/api/fixtures', {
    method: 'POST',
    cookie,
    body: { team_id: 'team-one', type: 'match', title: 'Test match', starts_at: '2026-12-20T12:00:00Z' }
  });

  assert.equal(response.status, 403);
  assert.equal(db.fixtures.length, 0);
});

test("a coach cannot edit another coach's team", async (t) => {
  const passwordHash = await bcrypt.hash('coach-password', 4);
  const db = new FakeEasyDB();
  db.users.push(user('coach_a', 'coach', passwordHash));
  db.teams.push({ id: 'team-owned-by-b', name: 'Original name', description: '', coach_username: 'coach_b', image_name: '' });
  const base = await startServer(t, db);
  const { cookie } = await signedInCookie(base, 'coach_a', 'coach-password');

  const { response } = await request(base, '/api/teams/team-owned-by-b', {
    method: 'PUT',
    cookie,
    body: { name: 'Changed name', description: '' }
  });

  assert.equal(response.status, 403);
  assert.equal(db.teams[0].name, 'Original name');
});

test('registration ignores browser roles and a duplicate username leaves the account unchanged', async (t) => {
  const originalHash = await bcrypt.hash('original-password', 4);
  const db = new FakeEasyDB();
  db.users.push(user('taken_name', 'player', originalHash));
  const base = await startServer(t, db);

  const duplicate = await request(base, '/api/auth/register', {
    method: 'POST',
    body: { username: 'TAKEN_NAME', password: 'different-password', joinCode: 'class-code', role: 'admin' }
  });
  assert.equal(duplicate.response.status, 409);
  assert.equal(db.users[0].password_hash, originalHash);
  assert.equal(db.users.length, 1);

  const registered = await request(base, '/api/auth/register', {
    method: 'POST',
    body: { username: 'new_player', password: 'new-password', joinCode: 'class-code', role: 'admin' }
  });
  assert.equal(registered.response.status, 201);
  assert.equal(registered.data.user.role, 'player');
  assert.equal('password_hash' in registered.data.user, false);
});

test('the last administrator cannot be demoted or deleted', async (t) => {
  const passwordHash = await bcrypt.hash('admin-password', 4);
  const db = new FakeEasyDB();
  db.users.push(user('admin_one', 'admin', passwordHash));
  const base = await startServer(t, db);
  const { cookie } = await signedInCookie(base, 'admin_one', 'admin-password');

  const demotion = await request(base, '/api/admin/users/admin_one/role', {
    method: 'PUT',
    cookie,
    body: { role: 'coach' }
  });
  const deletion = await request(base, '/api/admin/users/admin_one', {
    method: 'DELETE',
    cookie
  });

  assert.equal(demotion.response.status, 409);
  assert.equal(deletion.response.status, 409);
  assert.equal(db.users.length, 1);
  assert.equal(db.users[0].role, 'admin');
});

test('admin password reset invalidates sessions and forces a password change', async (t) => {
  const adminHash = await bcrypt.hash('admin-password', 4);
  const playerHash = await bcrypt.hash('player-password', 4);
  const db = new FakeEasyDB();
  db.users.push(
    user('admin_one', 'admin', adminHash),
    user('player_a', 'player', playerHash)
  );
  const base = await startServer(t, db);
  const admin = await signedInCookie(base, 'admin_one', 'admin-password');
  const player = await signedInCookie(base, 'player_a', 'player-password');

  const reset = await request(base, '/api/admin/users/player_a/reset-password', {
    method: 'POST',
    cookie: admin.cookie,
    body: { temporary_password: 'temporary-password' }
  });
  assert.equal(reset.response.status, 200);

  const staleSession = await request(base, '/api/teams', { cookie: player.cookie });
  assert.equal(staleSession.response.status, 401);

  const temporaryLogin = await signedInCookie(base, 'player_a', 'temporary-password');
  assert.equal(temporaryLogin.user.must_change_password, true);
  const blocked = await request(base, '/api/teams', { cookie: temporaryLogin.cookie });
  assert.equal(blocked.response.status, 403);

  const change = await request(base, '/api/auth/change-password', {
    method: 'POST',
    cookie: temporaryLogin.cookie,
    body: { currentPassword: 'temporary-password', newPassword: 'student-password' }
  });
  assert.equal(change.response.status, 200);
  const refreshedCookie = change.response.headers.getSetCookie().map((cookie) => cookie.split(';')[0]).join('; ');
  const allowed = await request(base, '/api/teams', { cookie: refreshedCookie });
  assert.equal(allowed.response.status, 200);
});

test('all data-changing API requests require the custom header', async (t) => {
  const db = new FakeEasyDB();
  const base = await startServer(t, db);

  const { response } = await request(base, '/api/auth/register', {
    method: 'POST',
    csrf: false,
    body: { username: 'new_player', password: 'new-password', joinCode: 'class-code' }
  });

  assert.equal(response.status, 403);
  assert.equal(db.users.length, 0);
});

test('EasyDB quota errors return a friendly response', async (t) => {
  const db = new FakeEasyDB();
  db.findDocument = async () => {
    throw new EasyDBError(429);
  };
  const base = await startServer(t, db);

  const { response, data } = await request(base, '/api/site');

  assert.equal(response.status, 429);
  assert.match(data.error, /plan limit/i);
});
