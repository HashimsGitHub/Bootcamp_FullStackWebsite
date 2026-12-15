// Handles team records, member rosters, and player self-joining.

import { Router } from 'express';
import { requireRoles, requireUser } from './auth.js';
import { InputError, newId, oneRow, requiredText, rowsFrom } from './data.js';
import { findTeam, requireManagedTeam } from './permissions.js';

function optionalText(value, label, maximum) {
  if (value === undefined || value === null || value === '') {
    return '';
  }

  return requiredText(value, label, maximum);
}

function validateTeam(body) {
  const name = requiredText(body?.name, 'Team name', 100);
  const description = optionalText(body?.description, 'Description', 3000);
  return { name, description };
}

async function rosterFor(db, teamId) {
  const memberships = rowsFrom(await db.select('team_members', [
    'username',
    'joined_at'
  ], { team_id: teamId }, { orderBy: 'joined_at', order: 'asc', limit: 1000 }));

  if (!memberships.length) {
    return [];
  }

  const usernames = memberships.map((member) => member.username);
  const users = rowsFrom(await db.select('users', ['username'], {
    username: { in: usernames },
    role: 'player'
  }, { limit: 1000 }));

  const playerNames = new Set(users.map((user) => user.username));
  return memberships
    .filter((member) => playerNames.has(member.username))
    .map((member) => ({ username: member.username, joined_at: member.joined_at }));
}

// Loads every team's roster with two queries in total, instead of two per team.
async function rostersFor(db, teamIds) {
  const rosters = new Map(teamIds.map((id) => [id, []]));
  if (!teamIds.length) return rosters;

  const memberships = rowsFrom(await db.select('team_members', [
    'team_id',
    'username',
    'joined_at'
  ], { team_id: { in: teamIds } }, { orderBy: 'joined_at', order: 'asc', limit: 1000 }));
  if (!memberships.length) return rosters;

  const usernames = [...new Set(memberships.map((member) => member.username))];
  const users = rowsFrom(await db.select('users', ['username'], {
    username: { in: usernames },
    role: 'player'
  }, { limit: 1000 }));
  const playerNames = new Set(users.map((user) => user.username));

  for (const member of memberships) {
    if (playerNames.has(member.username)) {
      rosters.get(member.team_id)?.push({ username: member.username, joined_at: member.joined_at });
    }
  }
  return rosters;
}

function membershipId(teamId, username) {
  return `${teamId}:${username}`;
}

export function createTeamsRouter({ db, cache, ttl }) {
  const router = Router();

  router.get('/', requireUser, async (request, response) => {
    const result = await cache.get('teams', ttl, async () => {
      const teams = rowsFrom(await db.select('teams', [
        'id',
        'name',
        'description',
        'coach_username',
        'image_name'
      ], {}, { orderBy: 'name', order: 'asc', limit: 1000 }));
      const rosters = await rostersFor(db, teams.map((team) => team.id));
      return teams.map((team) => ({ ...team, roster: rosters.get(team.id) || [] }));
    });
    response.json({ teams: result });
  });

  router.get('/:id', requireUser, async (request, response) => {
    const team = await findTeam(db, request.params.id);
    if (!team) {
      response.status(404).json({ error: 'That team could not be found.' });
      return;
    }

    response.json({ team: { ...team, roster: await rosterFor(db, team.id) } });
  });

  router.post('/', requireRoles('coach', 'admin'), async (request, response) => {
    const { name, description } = validateTeam(request.body);
    const coachUsername = request.user.role === 'coach'
      ? request.user.username
      : await coachUsernameValue(db, request.body?.coach_username);
    const team = {
      id: newId(),
      name,
      description,
      coach_username: coachUsername,
      image_name: ''
    };

    await db.insertRows('teams', [team]);
    response.status(201).json({ team });
  });

  router.put('/:id', requireRoles('coach', 'admin'), async (request, response) => {
    const team = await requireManagedTeam(db, request.user, request.params.id, response);
    if (!team) return;

    const { name, description } = validateTeam(request.body);
    const changes = { name, description };
    if (request.user.role === 'admin' && request.body?.coach_username !== undefined) {
      changes.coach_username = await coachUsernameValue(db, request.body.coach_username);
    }

    await db.updateRows('teams', changes, { id: team.id });
    response.json({ team: { ...team, ...changes } });
  });

  router.delete('/:id', requireRoles('coach', 'admin'), async (request, response) => {
    const team = await requireManagedTeam(db, request.user, request.params.id, response);
    if (!team) return;

    await db.sqlBatch([
      { sql: 'DELETE FROM team_members WHERE team_id = ?', args: [team.id] },
      { sql: 'DELETE FROM fixtures WHERE team_id = ?', args: [team.id] },
      { sql: 'DELETE FROM teams WHERE id = ?', args: [team.id] }
    ]);

    if (team.image_name) {
      await db.deleteMedia(team.image_name);
    }
    response.json({ success: true });
  });

  router.post('/:id/join', requireRoles('player'), async (request, response) => {
    await addMember(db, request.params.id, request.user.username);
    response.status(201).json({ success: true });
  });

  router.delete('/:id/leave', requireRoles('player'), async (request, response) => {
    await db.deleteRows('team_members', {
      team_id: request.params.id,
      username: request.user.username
    });
    response.json({ success: true });
  });

  router.post('/:id/members', requireRoles('coach', 'admin'), async (request, response) => {
    const team = await requireManagedTeam(db, request.user, request.params.id, response);
    if (!team) return;

    const username = requiredText(request.body?.username, 'Player username', 20).toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(username)) {
      throw new InputError('Enter a valid player username.');
    }
    await addMember(db, team.id, username);
    response.status(201).json({ success: true });
  });

  router.delete('/:id/members/:username', requireRoles('coach', 'admin'), async (request, response) => {
    const team = await requireManagedTeam(db, request.user, request.params.id, response);
    if (!team) return;

    await db.deleteRows('team_members', {
      team_id: team.id,
      username: request.params.username
    });
    response.json({ success: true });
  });

  return router;
}

async function coachUsernameValue(db, value) {
  if (value === undefined || value === null || value === '') {
    return '';
  }

  const username = requiredText(value, 'Coach username', 20).toLowerCase();
  const user = oneRow(await db.select('users', ['username', 'role'], { username }));
  if (!user || user.role !== 'coach') {
    throw new InputError('Choose an existing coach username.');
  }
  return username;
}

async function addMember(db, teamId, username) {
  const team = await findTeam(db, teamId);
  if (!team) {
    throw new InputError('That team could not be found.');
  }

  const player = oneRow(await db.select('users', ['username', 'role'], { username }));
  if (!player || player.role !== 'player') {
    throw new InputError('Only an existing player can join a team.');
  }

  const existing = oneRow(await db.select('team_members', ['id'], {
    id: membershipId(teamId, username)
  }));
  if (existing) {
    throw new InputError('That player is already on this team.');
  }

  await db.insertRows('team_members', [{
    id: membershipId(teamId, username),
    team_id: teamId,
    username,
    joined_at: new Date().toISOString()
  }]);
}
