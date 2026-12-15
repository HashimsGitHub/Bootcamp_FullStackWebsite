// Provides public news and fixture lists plus coach-owned content editing.

import { Router } from 'express';
import { requireRoles } from './auth.js';
import { InputError, newId, oneRow, requiredText, rowsFrom } from './data.js';
import { requireManagedTeam } from './permissions.js';

const FIXTURE_TYPES = new Set(['match', 'training', 'event']);
const FIXTURE_STATUSES = new Set(['scheduled', 'completed', 'cancelled']);

function optionalText(value, label, maximum) {
  if (value === undefined || value === null || value === '') return '';
  return requiredText(value, label, maximum);
}

function fixtureValues(body) {
  const type = body?.type;
  const status = body?.status || 'scheduled';
  if (!FIXTURE_TYPES.has(type) || !FIXTURE_STATUSES.has(status)) {
    throw new InputError('Choose a valid fixture type and status.');
  }

  const startsAt = requiredText(body?.starts_at, 'Start date and time', 40);
  if (Number.isNaN(Date.parse(startsAt))) {
    throw new InputError('Enter a valid start date and time.');
  }

  return {
    type,
    title: requiredText(body?.title, 'Title', 120),
    opponent: optionalText(body?.opponent, 'Opponent', 120),
    venue: optionalText(body?.venue, 'Venue', 160),
    starts_at: new Date(startsAt).toISOString(),
    status,
    our_score: optionalText(body?.our_score, 'Our score', 80),
    their_score: optionalText(body?.their_score, 'Other score', 80),
    notes: optionalText(body?.notes, 'Notes', 3000)
  };
}

function newsValues(body) {
  return {
    title: requiredText(body?.title, 'News title', 160),
    body: requiredText(body?.body, 'News text', 10000)
  };
}

async function findFixture(db, id) {
  return oneRow(await db.select('fixtures', [
    'id',
    'team_id',
    'type',
    'title',
    'opponent',
    'venue',
    'starts_at',
    'status',
    'our_score',
    'their_score',
    'notes'
  ], { id }));
}

async function findNews(db, id) {
  return oneRow(await db.select('news', [
    'id',
    'title',
    'body',
    'image_name',
    'author_username',
    'published_at'
  ], { id }));
}

export function createContentRouter({ db, cache, ttl }) {
  const router = Router();

  router.get('/news', async (request, response) => {
    const news = await cache.get('news', ttl, async () => rowsFrom(await db.select('news', [
      'id',
      'title',
      'body',
      'image_name',
      'author_username',
      'published_at'
    ], {}, { orderBy: 'published_at', order: 'desc', limit: 1000 })));
    response.json({ news });
  });

  router.get('/fixtures', async (request, response) => {
    const fixtures = await cache.get('fixtures', ttl, async () => rowsFrom(await db.select('fixtures', [
      'id',
      'team_id',
      'type',
      'title',
      'opponent',
      'venue',
      'starts_at',
      'status',
      'our_score',
      'their_score',
      'notes'
    ], {}, { orderBy: 'starts_at', order: 'asc', limit: 1000 })));
    response.json({ fixtures });
  });

  router.post('/fixtures', requireRoles('coach', 'admin'), async (request, response) => {
    const teamId = requiredText(request.body?.team_id, 'Team', 80);
    const team = await requireManagedTeam(db, request.user, teamId, response);
    if (!team) return;

    const fixture = {
      id: newId(),
      team_id: team.id,
      ...fixtureValues(request.body)
    };
    await db.insertRows('fixtures', [fixture]);
    response.status(201).json({ fixture });
  });

  router.put('/fixtures/:id', requireRoles('coach', 'admin'), async (request, response) => {
    const fixture = await findFixture(db, request.params.id);
    if (!fixture) {
      response.status(404).json({ error: 'That fixture could not be found.' });
      return;
    }

    const team = await requireManagedTeam(db, request.user, fixture.team_id, response);
    if (!team) return;
    const changes = fixtureValues(request.body);
    if (request.user.role === 'admin' && request.body?.team_id !== undefined) {
      const newTeam = await requireManagedTeam(db, request.user, request.body.team_id, response);
      if (!newTeam) return;
      changes.team_id = newTeam.id;
    }

    await db.updateRows('fixtures', changes, { id: fixture.id });
    response.json({ fixture: { ...fixture, ...changes } });
  });

  router.delete('/fixtures/:id', requireRoles('coach', 'admin'), async (request, response) => {
    const fixture = await findFixture(db, request.params.id);
    if (!fixture) {
      response.status(404).json({ error: 'That fixture could not be found.' });
      return;
    }

    const team = await requireManagedTeam(db, request.user, fixture.team_id, response);
    if (!team) return;
    await db.deleteRows('fixtures', { id: fixture.id });
    response.json({ success: true });
  });

  router.post('/news', requireRoles('coach', 'admin'), async (request, response) => {
    const news = {
      id: newId(),
      ...newsValues(request.body),
      image_name: '',
      author_username: request.user.username,
      published_at: new Date().toISOString()
    };
    await db.insertRows('news', [news]);
    response.status(201).json({ news });
  });

  router.put('/news/:id', requireRoles('coach', 'admin'), async (request, response) => {
    const news = await findNews(db, request.params.id);
    if (!news) {
      response.status(404).json({ error: 'That news item could not be found.' });
      return;
    }

    if (request.user.role !== 'admin' && news.author_username !== request.user.username) {
      response.status(403).json({ error: 'You can only edit news you published.' });
      return;
    }

    const changes = newsValues(request.body);
    await db.updateRows('news', changes, { id: news.id });
    response.json({ news: { ...news, ...changes } });
  });

  router.delete('/news/:id', requireRoles('coach', 'admin'), async (request, response) => {
    const news = await findNews(db, request.params.id);
    if (!news) {
      response.status(404).json({ error: 'That news item could not be found.' });
      return;
    }

    if (request.user.role !== 'admin' && news.author_username !== request.user.username) {
      response.status(403).json({ error: 'You can only delete news you published.' });
      return;
    }

    await db.deleteRows('news', { id: news.id });
    if (news.image_name) {
      await db.deleteMedia(news.image_name);
    }
    response.json({ success: true });
  });

  return router;
}

export { findFixture, findNews };
