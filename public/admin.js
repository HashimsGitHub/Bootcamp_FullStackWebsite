// Builds the administrator tabs using the shared, server-checked APIs.

import { state, api, makeElement, addField, addButton, formValues, formatDate, setMessage, runTask } from './shared.js';
import { refreshTeams, buildTeamEditor, buildFixtureForm, buildNewsForm, newsEditor, addImageUpload, loadSite } from './content.js';

async function renderAdminUsers(panel) {
  const result = await api('/api/admin/users');
  const create = makeElement('form', undefined, 'form-card');
  create.append(makeElement('h2', 'Create an account'));
  addField(create, 'username', 'Username', { required: true, minLength: 3, maxLength: 20, pattern: '[A-Za-z0-9_]{3,20}' });
  addField(create, 'temporary_password', 'Temporary password', { type: 'password', required: true, minLength: 8 });
  addField(create, 'role', 'Role', {
    type: 'select',
    value: 'player',
    options: ['player', 'coach', 'admin'].map((value) => ({ value, label: value }))
  });
  const createButton = makeElement('button', 'Create account');
  createButton.type = 'submit';
  create.append(createButton);
  create.addEventListener('submit', async (event) => {
    event.preventDefault();
    await runTask(async () => {
      await api('/api/admin/users', { method: 'POST', body: formValues(create) });
      create.reset();
      setMessage('Account created. Give the temporary password to the student privately.');
      await renderAdmin('users');
    });
  });
  panel.append(create);

  for (const user of result.users) {
    const card = makeElement('article', undefined, 'admin-card');
    card.append(makeElement('h3', user.username));
    card.append(makeElement('p', `Role: ${user.role}${user.must_change_password ? ' · must change temporary password' : ''}`));
    const roleForm = makeElement('form', undefined, 'form-card');
    addField(roleForm, 'role', 'Change role', {
      type: 'select',
      value: user.role,
      options: ['player', 'coach', 'admin'].map((value) => ({ value, label: value }))
    });
    const roleButton = makeElement('button', 'Save role');
    roleButton.type = 'submit';
    roleForm.append(roleButton);
    roleForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      await runTask(async () => {
        await api(`/api/admin/users/${encodeURIComponent(user.username)}/role`, {
          method: 'PUT',
          body: formValues(roleForm)
        });
        setMessage('User role saved.');
        await renderAdmin('users');
      });
    });
    card.append(roleForm);

    const resetForm = makeElement('form', undefined, 'form-card');
    addField(resetForm, 'temporary_password', 'Set temporary password', { type: 'password', required: true, minLength: 8 });
    const resetButton = makeElement('button', 'Reset password');
    resetButton.type = 'submit';
    resetForm.append(resetButton);
    resetForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      await runTask(async () => {
        await api(`/api/admin/users/${encodeURIComponent(user.username)}/reset-password`, {
          method: 'POST',
          body: formValues(resetForm)
        });
        resetForm.reset();
        setMessage('Password reset. Give the temporary password to the student privately.');
      });
    });
    card.append(resetForm);

    const remove = addButton(card, 'Delete account', 'danger');
    remove.addEventListener('click', async () => {
      if (!window.confirm(`Delete the account for ${user.username} and remove their team memberships?`)) return;
      await runTask(async () => {
        await api(`/api/admin/users/${encodeURIComponent(user.username)}`, { method: 'DELETE' });
        await renderAdmin('users');
      });
    });
    panel.append(card);
  }
  if (!result.users.length) panel.append(makeElement('p', 'No accounts have been created.'));
}

async function renderAdminTeams(panel) {
  const [teams, users] = await Promise.all([refreshTeams(), api('/api/admin/users')]);
  const coaches = users.users.filter((user) => user.role === 'coach');
  const create = makeElement('form', undefined, 'form-card');
  create.append(makeElement('h2', 'Create a team'));
  addField(create, 'name', 'Team name', { required: true, maxLength: 100 });
  addField(create, 'description', 'Description', { type: 'textarea', maxLength: 3000 });
  addField(create, 'coach_username', 'Coach username', {
    type: 'select',
    options: [
      { value: '', label: 'No coach assigned' },
      ...coaches.map((coach) => ({ value: coach.username, label: coach.username }))
    ]
  });
  const button = makeElement('button', 'Create team');
  button.type = 'submit';
  create.append(button);
  create.addEventListener('submit', async (event) => {
    event.preventDefault();
    await runTask(async () => {
      await api('/api/teams', { method: 'POST', body: formValues(create) });
      setMessage('Team created.');
      await renderAdmin('teams');
    });
  });
  panel.append(create);
  for (const team of teams) {
    panel.append(buildTeamEditor(team, { admin: true, coaches }));
  }
  if (!teams.length) panel.append(makeElement('p', 'No teams have been created.'));
}

async function renderAdminPlayers(panel) {
  const [result, teams] = await Promise.all([api('/api/admin/players'), refreshTeams()]);
  const teamNames = new Map(teams.map((team) => [team.id, team.name]));

  const createPlayer = makeElement('form', undefined, 'form-card');
  createPlayer.append(makeElement('h2', 'Create player account'));
  addField(createPlayer, 'username', 'Player nickname', {
    required: true,
    minLength: 3,
    maxLength: 20,
    pattern: '[A-Za-z0-9_]{3,20}'
  });
  addField(createPlayer, 'temporary_password', 'Temporary password', {
    type: 'password',
    required: true,
    minLength: 8
  });
  const createPlayerButton = makeElement('button', 'Create player');
  createPlayerButton.type = 'submit';
  createPlayer.append(createPlayerButton);
  createPlayer.addEventListener('submit', async (event) => {
    event.preventDefault();
    await runTask(async () => {
      await api('/api/admin/users', {
        method: 'POST',
        body: { ...formValues(createPlayer), role: 'player' }
      });
      setMessage('Player created. Give the temporary password to the student privately.');
      await renderAdmin('players');
    });
  });
  panel.append(createPlayer);

  const addForm = makeElement('form', undefined, 'form-card');
  addForm.append(makeElement('h2', 'Add a player to a team'));
  addField(addForm, 'username', 'Player username', { required: true, maxLength: 20 });
  addField(addForm, 'team_id', 'Team', {
    type: 'select',
    required: true,
    options: teams.map((team) => ({ value: team.id, label: team.name }))
  });
  const add = makeElement('button', 'Add player');
  add.type = 'submit';
  addForm.append(add);
  addForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    await runTask(async () => {
      const values = formValues(addForm);
      await api(`/api/teams/${encodeURIComponent(values.team_id)}/members`, {
        method: 'POST',
        body: { username: values.username }
      });
      setMessage('Player added to the team.');
      await renderAdmin('players');
    });
  });
  panel.append(addForm);

  const table = makeElement('table');
  const header = makeElement('tr');
  for (const title of ['Player nickname', 'Team', 'Joined', 'Action']) {
    header.append(makeElement('th', title));
  }
  const head = makeElement('thead');
  head.append(header);
  const body = makeElement('tbody');
  const players = new Set(result.players.map((player) => player.username));
  for (const member of result.memberships) {
    if (!players.has(member.username)) continue;
    const row = makeElement('tr');
    row.append(makeElement('td', member.username));
    row.append(makeElement('td', teamNames.get(member.team_id) || 'Unknown team'));
    row.append(makeElement('td', formatDate(member.joined_at)));
    const action = makeElement('td');
    const remove = addButton(action, 'Remove', 'danger');
    remove.addEventListener('click', async () => {
      if (!window.confirm(`Remove ${member.username} from ${teamNames.get(member.team_id) || 'this team'}?`)) return;
      await runTask(async () => {
        await api(`/api/teams/${encodeURIComponent(member.team_id)}/members/${encodeURIComponent(member.username)}`, {
          method: 'DELETE'
        });
        await renderAdmin('players');
      });
    });
    row.append(action);
    body.append(row);
  }
  table.append(head, body);
  const wrap = makeElement('div', undefined, 'table-wrap');
  wrap.append(table);
  panel.append(makeElement('h2', 'Team rosters'), wrap);

  panel.append(makeElement('h2', 'Player accounts'));
  for (const player of result.players) {
    const card = makeElement('article', undefined, 'admin-card');
    card.append(makeElement('h3', player.username));
    const memberships = result.memberships
      .filter((member) => member.username === player.username)
      .map((member) => teamNames.get(member.team_id) || 'Unknown team');
    card.append(makeElement('p', memberships.length ? `Teams: ${memberships.join(', ')}` : 'No team memberships.'));

    const resetForm = makeElement('form', undefined, 'form-card');
    addField(resetForm, 'temporary_password', 'Set temporary password', {
      type: 'password',
      required: true,
      minLength: 8
    });
    const resetButton = makeElement('button', 'Reset password');
    resetButton.type = 'submit';
    resetForm.append(resetButton);
    resetForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      await runTask(async () => {
        await api(`/api/admin/users/${encodeURIComponent(player.username)}/reset-password`, {
          method: 'POST',
          body: formValues(resetForm)
        });
        setMessage('Password reset. Give the temporary password to the student privately.');
        resetForm.reset();
      });
    });
    card.append(resetForm);

    const remove = addButton(card, 'Delete player account', 'danger');
    remove.addEventListener('click', async () => {
      if (!window.confirm(`Delete ${player.username} and remove all team memberships?`)) return;
      await runTask(async () => {
        await api(`/api/admin/users/${encodeURIComponent(player.username)}`, { method: 'DELETE' });
        await renderAdmin('players');
      });
    });
    panel.append(card);
  }
  if (!result.players.length) panel.append(makeElement('p', 'No player accounts have been created.'));
}

async function renderAdminFixtures(panel) {
  const [teams, result] = await Promise.all([refreshTeams(), api('/api/fixtures')]);
  panel.append(makeElement('h2', 'Create a fixture or event'));
  panel.append(buildFixtureForm(teams));
  for (const fixture of result.fixtures) {
    const card = makeElement('article', undefined, 'admin-card');
    card.append(buildFixtureForm(teams, fixture));
    const remove = addButton(card, 'Delete fixture', 'danger');
    remove.addEventListener('click', async () => {
      if (!window.confirm(`Delete ${fixture.title}?`)) return;
      await runTask(async () => {
        await api(`/api/fixtures/${encodeURIComponent(fixture.id)}`, { method: 'DELETE' });
        await renderAdmin('fixtures');
      });
    });
    panel.append(card);
  }
  if (!result.fixtures.length) panel.append(makeElement('p', 'No fixtures have been added.'));
}

async function renderAdminNews(panel) {
  panel.append(makeElement('h2', 'Publish news'));
  panel.append(buildNewsForm());
  const result = await api('/api/news');
  for (const item of result.news) panel.append(newsEditor(item));
  if (!result.news.length) panel.append(makeElement('p', 'No news has been published.'));
}

async function renderAdminSettings(panel) {
  const result = await api('/api/admin/settings');
  const settings = result.settings;
  const form = makeElement('form', undefined, 'form-card');
  for (const [name, label, maxLength] of [
    ['site_name', 'Site name', 100],
    ['tagline', 'Tagline', 180],
    ['about_text', 'About text', 3000],
    ['contact_note', 'Contact note (no personal details)', 500]
  ]) {
    addField(form, name, label, {
      type: name === 'about_text' || name === 'contact_note' ? 'textarea' : 'text',
      value: settings[name],
      required: true,
      maxLength
    });
  }
  
  // Theme selector dropdown
  addField(form, 'sport_name', 'Sport / Theme', {
    type: 'select',
    value: settings.sport_name,
    required: true,
    options: [
      { value: 'Soccer', label: '⚽ Soccer' },
      { value: 'Cricket', label: '🏏 Cricket' },
      { value: 'American Football', label: '🏈 American Football' },
      { value: 'Tennis', label: '🎾 Tennis' },
      { value: 'Basketball', label: '🏀 Basketball' },
      { value: 'Swimming', label: '🏊 Swimming' },
      { value: 'Volleyball', label: '🏐 Volleyball' },
      { value: 'Rugby', label: '🏉 Rugby' },
      { value: 'AFL', label: '🏐 Australian Football' },
      { value: 'Hockey', label: '🏒 Hockey' },
      { value: 'Netball', label: '🏀 Netball' },
      { value: 'Baseball', label: '⚾ Baseball' },
      { value: 'Community sport', label: '🏟️ Community sport (Generic)' }
    ]
  });
  
  addField(form, 'primary_colour', 'Primary colour', { type: 'color', value: settings.primary_colour });
  const save = makeElement('button', 'Save site settings');
  save.type = 'submit';
  form.append(save);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    await runTask(async () => {
      await api('/api/admin/settings', { method: 'PUT', body: formValues(form) });
      setMessage('Site settings saved. Theme updated.');
      await loadSite({ fresh: true });
    });
  });
  panel.append(form);
  addImageUpload(panel, '/api/images/site/logo_image_name', 'Logo image');
  addImageUpload(panel, '/api/images/site/hero_image_name', 'Hero image');
}

export async function renderAdmin(tab = state.adminTab) {
  if (state.user?.role !== 'admin') {
    setMessage('The admin panel is for administrators only.');
    return;
  }
  state.adminTab = tab;
  const panel = document.querySelector('#admin-panel');
  panel.replaceChildren();
  document.querySelectorAll('[data-admin-tab]').forEach((button) => {
    const selected = button.dataset.adminTab === tab;
    button.setAttribute('aria-selected', String(selected));
  });

  const renderers = {
    users: renderAdminUsers,
    teams: renderAdminTeams,
    players: renderAdminPlayers,
    fixtures: renderAdminFixtures,
    news: renderAdminNews,
    settings: renderAdminSettings
  };
  await renderers[tab](panel);
}
