// Resolves signed sessions against the current user row on every API request.

import { oneRow } from './data.js';

export async function resolveSession(db, request, response, next) {
  const session = request.session;
  if (!session) {
    next();
    return;
  }

  if (
    typeof session.uid !== 'string' ||
    typeof session.username !== 'string' ||
    !Number.isInteger(session.session_version)
  ) {
    request.session = null;
    next();
    return;
  }

  try {
    const user = oneRow(await db.select('users', [
      'username',
      'uid',
      'role',
      'must_change_password',
      'session_version'
    ], { username: session.username }));

    if (
      !user ||
      user.uid !== session.uid ||
      user.session_version !== session.session_version
    ) {
      request.session = null;
      next();
      return;
    }

    request.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireUser(request, response, next) {
  if (!request.user) {
    response.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }

  next();
}

export function requireRoles(...roles) {
  return (request, response, next) => {
    if (!request.user) {
      response.status(401).json({ error: 'Please sign in to continue.' });
      return;
    }

    if (!roles.includes(request.user.role)) {
      response.status(403).json({ error: 'You do not have permission to do that.' });
      return;
    }

    next();
  };
}
