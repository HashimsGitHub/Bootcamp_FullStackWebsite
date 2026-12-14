// Provides shared ownership checks for coach-managed records.

import { oneRow } from './data.js';

export async function findTeam(db, teamId) {
  return oneRow(await db.select('teams', [
    'id',
    'name',
    'description',
    'coach_username',
    'image_name'
  ], { id: teamId }));
}

export function canManageTeam(user, team) {
  return Boolean(team && (
    user.role === 'admin' ||
    (user.role === 'coach' && team.coach_username === user.username)
  ));
}

export async function requireManagedTeam(db, user, teamId, response) {
  const team = await findTeam(db, teamId);
  if (!team) {
    response.status(404).json({ error: 'That team could not be found.' });
    return null;
  }

  if (!canManageTeam(user, team)) {
    response.status(403).json({ error: 'You can only manage your own teams.' });
    return null;
  }

  return team;
}
