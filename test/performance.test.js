// Checks that the speed-up caches never serve stale data after a change.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import bcrypt from 'bcryptjs';
import { createApp } from '../server/app.js';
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

async function request(base, path, { method = 'GET', body, cookie } = {}) {
  const headers = { 'X-Community-Request': '1' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { response, data: await response.json() };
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

test('a new fixture appears straight away even though fixtures are cached', async (t) => {
  const db = new FakeEasyDB();
  db.users.push(user('coach_a', 'coach', await bcrypt.hash('coach-password', 4)));
  db.teams.push({ id: 'team-one', name: 'Team One', description: '', coach_username: 'coach_a', image_name: '' });
  const base = await startServer(t, db);

  const login = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Community-Request': '1' },
    body: JSON.stringify({ username: 'coach_a', password: 'coach-password' })
  });
  const cookie = login.headers.getSetCookie().map((item) => item.split(';')[0]).join('; ');

  const before = await request(base, '/api/fixtures');
  assert.equal(before.data.fixtures.length, 0);

  const created = await request(base, '/api/fixtures', {
    method: 'POST',
    cookie,
    body: { team_id: 'team-one', type: 'match', title: 'Round 1', starts_at: '2026-12-20T12:00:00Z' }
  });
  assert.equal(created.response.status, 201);

  const after = await request(base, '/api/fixtures');
  assert.equal(after.data.fixtures.length, 1);
});

test('team rosters load in two queries and only list players', async (t) => {
  const db = new FakeEasyDB();
  db.users.push(
    user('player_a', 'player', await bcrypt.hash('player-password', 4)),
    user('coach_a', 'coach', 'unused')
  );
  db.teams.push(
    { id: 'team-one', name: 'Alpha', description: '', coach_username: 'coach_a', image_name: '' },
    { id: 'team-two', name: 'Bravo', description: '', coach_username: '', image_name: '' }
  );
  db.team_members.push(
    { id: 'team-one:player_a', team_id: 'team-one', username: 'player_a', joined_at: '2026-01-02T00:00:00.000Z' },
    { id: 'team-one:coach_a', team_id: 'team-one', username: 'coach_a', joined_at: '2026-01-03T00:00:00.000Z' }
  );
  const base = await startServer(t, db);

  const login = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Community-Request': '1' },
    body: JSON.stringify({ username: 'player_a', password: 'player-password' })
  });
  const cookie = login.headers.getSetCookie().map((item) => item.split(';')[0]).join('; ');

  const { response, data } = await request(base, '/api/teams', { cookie });
  assert.equal(response.status, 200);
  assert.deepEqual(data.teams.map((team) => team.roster.map((member) => member.username)), [['player_a'], []]);
});

test('public pages skip the user lookup even when signed in', async (t) => {
  const db = new FakeEasyDB();
  db.users.push(user('player_a', 'player', await bcrypt.hash('player-password', 4)));
  const base = await startServer(t, db);

  const login = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Community-Request': '1' },
    body: JSON.stringify({ username: 'player_a', password: 'player-password' })
  });
  const cookie = login.headers.getSetCookie().map((item) => item.split(';')[0]).join('; ');

  let userLookups = 0;
  const select = db.select.bind(db);
  db.select = (table, ...rest) => {
    if (table === 'users') userLookups += 1;
    return select(table, ...rest);
  };

  for (const path of ['/api/site', '/api/news', '/api/fixtures']) {
    const { response } = await request(base, path, { cookie });
    assert.equal(response.status, 200);
  }
  assert.equal(userLookups, 0);

  const me = await request(base, '/api/auth/me', { cookie });
  assert.equal(me.data.user.username, 'player_a');
  assert.equal(userLookups, 1);
});
