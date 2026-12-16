// Renders public content and coach-owned team, fixture, and news controls.

import {
  state, api, setMessage, makeElement, addField, addButton, formValues, formatDate,
  setImage, imageCard, emptyMessage, runTask, refreshPage
} from './shared.js';

function newsCard(item) {
  const card = makeElement('article', undefined, 'card');
  imageCard(card, item.image_name, `${item.title} image`);
  card.append(makeElement('h2', item.title));
  const date = makeElement('time', formatDate(item.published_at));
  date.dateTime = item.published_at;
  card.append(date, makeElement('p', item.body));
  return card;
}

function fixtureCard(item, teamNames = new Map()) {
  const card = makeElement('article', undefined, 'card');
  card.append(makeElement('p', `${item.type} · ${item.status}`, 'eyebrow'));
  card.append(makeElement('h2', item.title));
  card.append(makeElement('p', `${teamNames.get(item.team_id) || 'Team'}${item.opponent ? ` vs ${item.opponent}` : ''}`));
  card.append(makeElement('time', formatDate(item.starts_at)));
  if (item.venue) card.append(makeElement('p', `Venue: ${item.venue}`));
  if (item.status === 'completed') {
    card.append(makeElement('p', `Score: ${item.our_score || '—'} - ${item.their_score || '—'}`));
  }
  if (item.notes) card.append(makeElement('p', item.notes));
  return card;
}

function canManage() {
  return state.user && ['coach', 'admin'].includes(state.user.role);
}

function sportKey(name) {
  if (!name) return 'generic';
  const lower = name.toLowerCase().trim();
  
  if (['soccer', 'football', 'futsal'].includes(lower)) return 'soccer';
  if (['cricket', 't20'].includes(lower)) return 'cricket';
  if (['american football', 'gridiron', 'nfl'].includes(lower)) return 'nfl';
  if (['tennis', 'padel', 'pickleball'].includes(lower)) return 'tennis';
  if (lower === 'basketball') return 'basketball';
  if (['swimming', 'swim', 'diving', 'water polo', 'triathlon'].includes(lower)) return 'swimming';
  if (['volleyball', 'beach volleyball'].includes(lower)) return 'volleyball';
  if (lower === 'rugby') return 'rugby';
  if (['afl', 'aussie rules'].includes(lower)) return 'afl';
  if (lower === 'hockey') return 'hockey';
  if (lower === 'netball') return 'netball';
  if (['baseball', 'softball'].includes(lower)) return 'baseball';
  
  return 'generic';
}

export function configureHeader() {
  const signedIn = Boolean(state.user);
  document.querySelectorAll('[data-signed-in]').forEach((item) => {
    item.hidden = !signedIn;
  });
  document.querySelectorAll('[data-signed-out]').forEach((item) => {
    item.hidden = signedIn;
  });
  document.querySelectorAll('[data-coach]').forEach((item) => {
    item.hidden = !canManage();
  });
  document.querySelectorAll('[data-admin]').forEach((item) => {
    item.hidden = state.user?.role !== 'admin';
  });
  document.querySelector('#account-status').textContent = state.user
    ? `${state.user.username} · ${state.user.role}`
    : 'Visitor';
  const logo = document.querySelector('#site-logo');
  const logoName = state.settings?.logo_image_name;
  setImage(logo, logoName, `${state.settings?.site_name || 'Club'} logo`);
  document.querySelector('#site-logo-placeholder').hidden = Boolean(logoName);
}

export async function loadSite({ fresh = false } = {}) {
  const result = await api('/api/site', { fresh });
  state.settings = result.settings;
  state.timezone = result.timezone || 'UTC';
  document.querySelector('#site-name').textContent = state.settings.site_name;
  document.querySelector('#hero-sport').textContent = state.settings.sport_name;
  document.querySelector('#hero-title').textContent = state.settings.tagline;
  document.querySelector('#hero-about').textContent = state.settings.about_text;
  document.querySelector('#footer-note').textContent = state.settings.contact_note;
  
  // Theme: set sport-specific styling with loading bar
  const newSport = sportKey(state.settings.sport_name);
  const oldSport = document.documentElement.dataset.sport;
  
  if (newSport !== oldSport) {
    // Show loading bar when theme changes
    const loader = document.querySelector('#theme-loader');
    loader.classList.add('active');
    
    // Apply new theme
    document.documentElement.dataset.sport = newSport;
    
  } else {
    document.documentElement.dataset.sport = newSport;
  }
  
  // Brand colour safety: only set if valid CSS colour
  if (CSS.supports('color', state.settings.primary_colour)) {
    document.documentElement.style.setProperty('--primary', state.settings.primary_colour);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', state.settings.primary_colour);
  }
  
  const heroImage = document.querySelector('#hero-image');
  setImage(heroImage, state.settings.hero_image_name, `${state.settings.site_name} grounds`);
  document.querySelector('#hero-placeholder').hidden = Boolean(state.settings.hero_image_name);
  document.title = state.settings.site_name;
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', state.settings.site_name);
  configureHeader();
}

async function loadPublicContent() {
  const [newsResult, fixtureResult] = await Promise.all([
    api('/api/news'),
    api('/api/fixtures')
  ]);
  return { news: newsResult.news, fixtures: fixtureResult.fixtures };
}

export async function renderHome() {
  const { news, fixtures } = await loadPublicContent();
  const newsTarget = document.querySelector('#home-news');
  newsTarget.replaceChildren(...news.slice(0, 3).map(newsCard));
  if (!news.length) emptyMessage(newsTarget, 'No news has been published yet.');

  const upcoming = fixtures
    .filter((item) => item.status === 'scheduled' && Date.parse(item.starts_at) >= Date.now())
    .slice(0, 5);
  const eventsTarget = document.querySelector('#home-events');
  eventsTarget.replaceChildren(...upcoming.map((item) => fixtureCard(item)));
  if (!upcoming.length) emptyMessage(eventsTarget, 'There are no upcoming events yet.');

  renderMatchCentre(fixtures);
}

// Theme: fills the "Next match" and "Latest result" widgets (match-widgets.js).
function byStart(a, b) {
  return (Date.parse(a.starts_at) || 0) - (Date.parse(b.starts_at) || 0);
}

function widgetFixture(item) {
  return {
    title: item.title,
    opponent: item.opponent || '',
    venue: item.venue || '',
    start: item.starts_at,
    ourScore: item.our_score,
    theirScore: item.their_score,
    label: item.type === 'match' ? undefined : item.type
  };
}

function renderMatchCentre(fixtures) {
  if (!window.MatchWidgets) return;
  const now = Date.now();
  const upcoming = fixtures
    .filter((item) => item.status === 'scheduled' && Date.parse(item.starts_at) >= now)
    .sort(byStart);
  // Prefer a real match; fall back to the next training or event.
  const next = upcoming.find((item) => item.type === 'match') || upcoming[0];
  const last = fixtures
    .filter((item) => item.status === 'completed')
    .sort(byStart)
    .pop();

  window.MatchWidgets.render({
    clubName: state.settings?.site_name,
    timeZone: state.timezone,
    nextMatch: next ? widgetFixture(next) : null,
    lastResult: last ? widgetFixture(last) : null
  });
}

export async function renderNewsPage() {
  const { news } = await loadPublicContent();
  const target = document.querySelector('#news-list');
  target.replaceChildren(...news.map(newsCard));
  if (!news.length) emptyMessage(target, 'No news has been published yet.');
}

export async function renderFixturesPage() {
  const [{ fixtures }, teamsResult] = await Promise.all([
    loadPublicContent(),
    state.user ? api('/api/teams') : { teams: [] }
  ]);
  const teamNames = new Map(teamsResult.teams.map((team) => [team.id, team.name]));
  const upcoming = fixtures.filter((item) => (
    item.status === 'scheduled' && Date.parse(item.starts_at) >= Date.now()
  ));
  const results = fixtures.filter((item) => item.status !== 'scheduled');
  const upcomingTarget = document.querySelector('#upcoming-list');
  const resultsTarget = document.querySelector('#results-list');
  upcomingTarget.replaceChildren(...upcoming.map((item) => fixtureCard(item, teamNames)));
  resultsTarget.replaceChildren(...results.map((item) => fixtureCard(item, teamNames)));
  if (!upcoming.length) emptyMessage(upcomingTarget, 'There are no upcoming events yet.');
  if (!results.length) emptyMessage(resultsTarget, 'No results have been added yet.');
}

export async function refreshTeams() {
  const result = await api('/api/teams');
  return result.teams;
}

function teamCard(team) {
  const card = makeElement('article', undefined, 'team-card');
  card.append(makeElement('h2', team.name));
  if (team.description) card.append(makeElement('p', team.description));
  imageCard(card, team.image_name, `${team.name} team image`);
  card.append(makeElement('p', `Coach: ${team.coach_username || 'To be confirmed'}`));

  const roster = makeElement('ul');
  for (const member of team.roster || []) {
    roster.append(makeElement('li', member.username));
  }
  if (!team.roster?.length) roster.append(makeElement('li', 'No players have joined yet.'));
  card.append(makeElement('h3', 'Roster'), roster);

  if (state.user?.role === 'player') {
    const isMember = (team.roster || []).some((member) => member.username === state.user.username);
    const button = addButton(card, isMember ? 'Leave team' : 'Join team', 'secondary');
    button.addEventListener('click', async () => {
      if (isMember && !window.confirm(`Leave ${team.name}?`)) return;
      await runTask(async () => {
        await api(`/api/teams/${encodeURIComponent(team.id)}/${isMember ? 'leave' : 'join'}`, {
          method: isMember ? 'DELETE' : 'POST',
          body: {}
        });
        await renderTeamsPage();
      });
    });
  }
  return card;
}

export async function renderTeamsPage() {
  if (!state.user) {
    setMessage('Sign in to view teams and rosters.');
    return;
  }
  const teams = await refreshTeams();
  const target = document.querySelector('#teams-list');
  target.replaceChildren(...teams.map(teamCard));
  if (!teams.length) emptyMessage(target, 'No teams have been created yet.');
}

export function addImageUpload(parent, url, labelText) {
  const form = makeElement('form', undefined, 'form-card');
  form.append(makeElement('p', 'Do not upload photos of people or anything showing a name. Use logos, equipment, grounds or drawings.', 'muted'));
  addField(form, 'image', labelText, { type: 'file', accept: 'image/jpeg,image/png,image/webp', required: true });
  const button = makeElement('button', 'Upload image');
  button.type = 'submit';
  form.append(button);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    await runTask(async () => {
      const file = form.querySelector('input[type="file"]').files[0];
      if (!file) throw new Error('Choose an image first.');
      const data = new FormData();
      data.append('image', file);
      await api(url, { method: 'POST', body: data });
      form.reset();
      setMessage('Image saved.');
      await refreshPage();
    });
  });
  parent.append(form);
}

export function buildTeamEditor(team, { admin = false, coaches = [] } = {}) {
  const card = makeElement('article', undefined, 'team-card');
  card.append(makeElement('h3', team.name));
  imageCard(card, team.image_name, `${team.name} team image`);

  const editForm = makeElement('form', undefined, 'form-card');
  editForm.dataset.teamId = team.id;
  addField(editForm, 'name', 'Team name', { value: team.name, required: true, maxLength: 100 });
  addField(editForm, 'description', 'Description', { type: 'textarea', value: team.description || '', maxLength: 3000 });
  if (admin) {
    addField(editForm, 'coach_username', 'Coach username', {
      type: 'select',
      value: team.coach_username || '',
      options: [
        { value: '', label: 'No coach assigned' },
        ...coaches.map((coach) => ({ value: coach.username, label: coach.username }))
      ]
    });
  }
  const save = makeElement('button', 'Save team');
  save.type = 'submit';
  editForm.append(save);
  editForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    await runTask(async () => {
      await api(`/api/teams/${encodeURIComponent(team.id)}`, {
        method: 'PUT',
        body: formValues(editForm)
      });
      setMessage('Team saved.');
      await refreshPage();
    });
  });
  card.append(editForm);

  const remove = addButton(card, 'Delete team', 'danger');
  remove.addEventListener('click', async () => {
    if (!window.confirm(`Delete ${team.name}, its roster, and its fixtures?`)) return;
    await runTask(async () => {
      await api(`/api/teams/${encodeURIComponent(team.id)}`, { method: 'DELETE', body: {} });
      setMessage('Team deleted.');
      await refreshPage();
    });
  });

  const roster = makeElement('div', undefined, 'stack');
  roster.append(makeElement('h4', 'Roster'));
  for (const member of team.roster || []) {
    const row = makeElement('div', undefined, 'member-row');
    row.append(makeElement('span', member.username));
    const removePlayer = addButton(row, 'Remove player', 'secondary');
    removePlayer.addEventListener('click', async () => {
      if (!window.confirm(`Remove ${member.username} from ${team.name}?`)) return;
      await runTask(async () => {
        await api(`/api/teams/${encodeURIComponent(team.id)}/members/${encodeURIComponent(member.username)}`, {
          method: 'DELETE'
        });
        await refreshPage();
      });
    });
    roster.append(row);
  }
  if (!team.roster?.length) roster.append(makeElement('p', 'No players have joined yet.', 'muted'));

  const addPlayerForm = makeElement('form', undefined, 'form-card');
  addField(addPlayerForm, 'username', 'Player username', { required: true, maxLength: 20 });
  const addPlayer = makeElement('button', 'Add player');
  addPlayer.type = 'submit';
  addPlayerForm.append(addPlayer);
  addPlayerForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    await runTask(async () => {
      await api(`/api/teams/${encodeURIComponent(team.id)}/members`, {
        method: 'POST',
        body: formValues(addPlayerForm)
      });
      addPlayerForm.reset();
      setMessage('Player added.');
      await refreshPage();
    });
  });
  roster.append(addPlayerForm);
  card.append(roster);
  addImageUpload(card, `/api/images/teams/${encodeURIComponent(team.id)}`, 'Team image');
  return card;
}

export function buildFixtureForm(teams, fixture = null) {
  const form = makeElement('form', undefined, 'form-card');
  const startsAt = fixture?.starts_at
    ? new Date(fixture.starts_at).toISOString().slice(0, 16)
    : new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 16);
  addField(form, 'team_id', 'Team', {
    type: 'select',
    required: true,
    value: fixture?.team_id || teams[0]?.id || '',
    options: teams.map((team) => ({ value: team.id, label: team.name }))
  });
  addField(form, 'type', 'Type', {
    type: 'select',
    required: true,
    value: fixture?.type || 'match',
    options: ['match', 'training', 'event'].map((value) => ({ value, label: value }))
  });
  addField(form, 'title', 'Title', { value: fixture?.title || '', required: true, maxLength: 120 });
  addField(form, 'opponent', 'Opponent (optional)', { value: fixture?.opponent || '', maxLength: 120 });
  addField(form, 'venue', 'Venue (optional)', { value: fixture?.venue || '', maxLength: 160 });
  addField(form, 'starts_at', 'Date and time', { type: 'datetime-local', value: startsAt, required: true });
  addField(form, 'status', 'Status', {
    type: 'select',
    value: fixture?.status || 'scheduled',
    options: ['scheduled', 'completed', 'cancelled'].map((value) => ({ value, label: value }))
  });
  addField(form, 'our_score', 'Our score (text)', { value: fixture?.our_score || '', maxLength: 80 });
  addField(form, 'their_score', 'Other score (text)', { value: fixture?.their_score || '', maxLength: 80 });
  addField(form, 'notes', 'Notes', { type: 'textarea', value: fixture?.notes || '', maxLength: 3000 });
  const save = makeElement('button', fixture ? 'Save fixture' : 'Create fixture');
  save.type = 'submit';
  form.append(save);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    await runTask(async () => {
      await api(fixture ? `/api/fixtures/${encodeURIComponent(fixture.id)}` : '/api/fixtures', {
        method: fixture ? 'PUT' : 'POST',
        body: formValues(form)
      });
      setMessage(fixture ? 'Fixture saved.' : 'Fixture created.');
      await refreshPage();
    });
  });
  return form;
}

export function buildNewsForm(item = null) {
  const form = makeElement('form', undefined, 'form-card');
  addField(form, 'title', 'Title', { value: item?.title || '', required: true, maxLength: 160 });
  addField(form, 'body', 'News text', { type: 'textarea', value: item?.body || '', required: true, maxLength: 10000 });
  const save = makeElement('button', item ? 'Save news' : 'Publish news');
  save.type = 'submit';
  form.append(save);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    await runTask(async () => {
      await api(item ? `/api/news/${encodeURIComponent(item.id)}` : '/api/news', {
        method: item ? 'PUT' : 'POST',
        body: formValues(form)
      });
      setMessage(item ? 'News saved.' : 'News published.');
      await refreshPage();
    });
  });
  return form;
}

function buildManagedList(target, items, makeEditor, emptyText) {
  target.replaceChildren(...items.map(makeEditor));
  if (!items.length) emptyMessage(target, emptyText);
}

export async function renderCoachPage() {
  if (!canManage()) {
    setMessage('The coach dashboard is for coaches and administrators.');
    return;
  }

  const [teams, content] = await Promise.all([refreshTeams(), loadPublicContent()]);
  const managedTeams = state.user.role === 'admin'
    ? teams
    : teams.filter((team) => team.coach_username === state.user.username);
  const teamIds = new Set(managedTeams.map((team) => team.id));

  document.querySelector('#create-team-form').hidden = state.user.role === 'admin';
  document.querySelector('#create-team-form').onsubmit = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    await runTask(async () => {
      await api('/api/teams', { method: 'POST', body: formValues(form) });
      form.reset();
      setMessage('Team created.');
      await renderCoachPage();
    });
  };

  const teamTarget = document.querySelector('#coach-teams');
  teamTarget.replaceChildren(...managedTeams.map((team) => buildTeamEditor(team, { admin: state.user.role === 'admin' })));
  if (!managedTeams.length) emptyMessage(teamTarget, 'No teams are assigned to you yet.');

  const fixtureForm = document.querySelector('#create-fixture-form');
  fixtureForm.replaceChildren();
  fixtureForm.append(buildFixtureForm(managedTeams));
  document.querySelector('#create-news-form').onsubmit = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    await runTask(async () => {
      await api('/api/news', { method: 'POST', body: formValues(form) });
      form.reset();
      setMessage('News published.');
      await renderCoachPage();
    });
  };

  const fixtures = content.fixtures.filter((item) => teamIds.has(item.team_id));
  buildManagedList(
    document.querySelector('#coach-fixtures'),
    fixtures,
    (fixture) => {
      const card = makeElement('article', undefined, 'admin-card');
      card.append(buildFixtureForm(managedTeams, fixture));
      const remove = addButton(card, 'Delete fixture', 'danger');
      remove.addEventListener('click', async () => {
        if (!window.confirm(`Delete ${fixture.title}?`)) return;
        await runTask(async () => {
          await api(`/api/fixtures/${encodeURIComponent(fixture.id)}`, { method: 'DELETE' });
          await renderCoachPage();
        });
      });
      return card;
    },
    'No fixtures have been added for your teams.'
  );

  const news = state.user.role === 'admin'
    ? content.news
    : content.news.filter((item) => item.author_username === state.user.username);
  buildManagedList(
    document.querySelector('#coach-news'),
    news,
    (item) => newsEditor(item),
    'You have not published any news.'
  );
}

export function newsEditor(item) {
  const card = makeElement('article', undefined, 'admin-card');
  card.append(buildNewsForm(item));
  addImageUpload(card, `/api/images/news/${encodeURIComponent(item.id)}`, 'News image');
  const remove = addButton(card, 'Delete news', 'danger');
  remove.addEventListener('click', async () => {
    if (!window.confirm(`Delete "${item.title}"?`)) return;
    await runTask(async () => {
      await api(`/api/news/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      await refreshPage();
    });
  });
  return card;
}
