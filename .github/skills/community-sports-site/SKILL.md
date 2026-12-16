---
name: community-sports-site
description: Use when a student asks an AI coding agent to set up, understand, enhance, add features to, test, re-theme, or deploy this Community Sports Club website to their own Vercel account (Express + EasyDB + plain HTML/CSS/JS, PWA). Covers a guided setup-and-deploy walkthrough, the architecture, the non-negotiable safety rules, step-by-step recipes for common features, the test harness, and Vercel deployment by dashboard or CLI.
---

# Community Sports Club — agent guide

Live reference deployment: <https://community-sports-club.vercel.app/>

This is a classroom full-stack project. Students fork it, make it their own club, extend it with an AI agent, and deploy it to **their own** Vercel project with **their own** EasyDB key. Keep every change readable by a beginner: plain JavaScript (ES modules), no frameworks, no build step, no new runtime dependencies unless the task truly needs one.

The README is written for non-technical students and links here for every technical detail. When you add a feature that students will see, add one plain-English line to the README "Why you'll love it" or "Ideas" sections if it fits; keep commands, file paths and jargon in this file, not the README.

## 0. Guided setup and deploy (follow this when a student says "set it up and deploy it for me")

Talk to the student in plain, friendly language. Do one step at a time and confirm each one works before moving on.

1. **Check the copy.** Confirm the workspace is the student's own fork (`git remote -v` should show their GitHub username, not the teacher's). If not, ask them to click **Fork** on GitHub and open their fork.
2. **Install.** `npm install` (Node.js 24+ required: `node -v`).
3. **Collect values.** Ask the student for these, and **never print or repeat secrets back**:
   - `EASYDB_API_KEY`: they get it from <https://easy-db.cloud/api/v1/auth/github/login>. You cannot create it. Ask them to paste it into `.env` themselves, or into the secure prompt if the tool offers one.
   - `JOIN_CODE`: a word they will share with their players in person.
   - `ADMIN_USERNAME`: 3–20 lowercase letters, numbers or `_` (default `admin`).
   - `ADMIN_PASSWORD`: 8+ characters, at most 72 bytes.
   - `SITE_TIMEZONE`: an IANA zone such as `Australia/Brisbane`, `Europe/London` or `UTC`.
   Generate `SESSION_SECRET` yourself (see §5). Keep `EASYDB_BASE_URL=https://easy-db.cloud`.
4. **Write `.env`.** Run `cp .env.example .env` and fill it in. Confirm `.env` is git-ignored (`git check-ignore .env`).
5. **Seed.** Run `npm run seed`. It should say the initial administrator was created, or that existing data was kept.
6. **Test locally.** Run `npm test` (all pass, no network). Then `npm start`, open <http://localhost:3000>, and check that the student can sign in as admin.
7. **Deploy to their own Vercel account.** Follow §7, using either the dashboard or the CLI. The Vercel project must belong to the **student**.
8. **Verify live.** Check `/api/health` → `{"status":"ok"}`, `/manifest.webmanifest`, `/login`, and a deep link like `/fixtures`.
9. **Hand over.** Give the student their live URL. Tell them to sign in, open **Admin → Site settings** to brand the club, share the join code privately with players, and use **Add to Home Screen** on their phone.

## 1. Rules that must never be broken

1. **Only the server talks to EasyDB.** All EasyDB calls go through `server/easydb.js`. Browser code calls `/api/...` only. Never put `EASYDB_API_KEY` or any secret in `public/`, in HTML, in logs, in tests or in Git.
2. **No personal data.** Never add fields or forms for real names, email, phone, address, date of birth, school, GPS/location, photos of people, chat, comments, payments, adverts, analytics or tracking. Usernames are nicknames (`/^[a-z0-9_]{3,20}$/`).
3. **No third-party scripts, fonts or CDNs.** Everything is served from this origin. The service worker ignores other origins on purpose.
4. **Permissions are enforced on the server.** Use `requireUser` / `requireRoles('coach', 'admin')` from `server/auth.js` and `requireManagedTeam` from `server/permissions.js`. Hiding a button in the browser is not access control.
5. **Every data-changing request needs the `X-Community-Request: 1` header.** The browser's `api()` helper in `public/shared.js` adds it automatically — always use `api()`, never raw `fetch` for writes.
6. **Never use `innerHTML` with data.** Build DOM with `makeElement`, `addField`, `addButton`, `imageCard` from `public/shared.js`; set `textContent`.
7. **Validate on the server.** Use `requiredText(value, label, max)` and throw `InputError` from `server/data.js`. `updateRows`/`deleteRows` require a `where` clause.
8. **Keep `npm test` green** and add a focused test for new behaviour (see §6). Tests never read `.env` or contact EasyDB.
9. **Keep it fast.** Public read routes are cached for 20 s on the server (`server/cache.js`) and 30 s in the browser; every write clears both automatically as long as writes go through the `db` object passed into routers and `api()` in the browser.
10. **Never commit `.env`.** `.env.example` holds placeholders only.

## 2. Architecture map

```
server.js                 → readConfig() + createEasyDB() + createApp().listen(3000)
server/config.js          → validates the 7 required env vars (fails fast with a clear message)
server/easydb.js          → createEasyDB(): select/insertRows/updateRows/deleteRows/sqlBatch,
                            findDocument/insertDocument/updateDocument/deleteDocument,
                            uploadMedia/downloadMedia/deleteMedia, listTables/createTable
server/app.js             → cookie-session, JSON limit 100 kB, safety-header check, session
                            resolution, must-change-password gate, routers, /manifest.webmanifest,
                            static files, SPA fallback, friendly error handler
server/cache.js           → createCache() + withWriteInvalidation(db, cache)
server/auth.js            → resolveSession, requireUser, requireRoles
server/permissions.js     → findTeam, canManageTeam, requireManagedTeam
server/data.js            → rowsFrom, oneRow, documentsFrom, requiredText, InputError, newId
server/site-settings.js   → DEFAULT_SETTINGS, getSettings, updateSettings (one NoSQL document)
server/routes-auth.js     → /api/auth/{me,register,login,logout,change-password}
server/routes-teams.js    → /api/teams (+ /:id/join, /leave, /members)
server/routes-content.js  → /api/news, /api/fixtures (public GET; coach/admin writes)
server/routes-admin.js    → /api/admin/{users,players,settings}
server/routes-images.js   → /api/images/:name (stream) + uploads for site/teams/news
scripts/seed.js           → TABLES schema, default settings, first admin (idempotent)
scripts/make-icons.js     → regenerates public/icons (npm run icons)

public/index.html         → ONE page; each route is <section class="page" data-page="/path">
public/app.js             → selectCurrentPage(), routeRenderers, pageData() prefetch list,
                            forms, mobile menu, service worker + install button
public/shared.js          → state, api(), prefetch(), DOM helpers, formatDate, runTask
public/content.js         → loadSite (theme + colour), home/news/fixtures/teams/coach pages,
                            sportKey() name → theme mapping, shared editors/forms
public/admin.js           → renderAdmin(tab) and one renderAdmin<Tab>(panel) per tab
public/match-widgets.js   → latest result strip + next match countdown
public/styles.css         → sections 1–18; sport packs in §1, responsive/PWA in §17–18
public/sw.js              → service worker (APP_SHELL list, CACHE_VERSION)
vercel.json               → rewrites for each page path + cache headers
test/*.test.js            → node:test + test-support/fake-easydb.js
```

### Data model (created by `npm run seed`)

SQL tables (all columns `TEXT` unless noted):

- `users`: username (PK), uid, password_hash, role (`player|coach|admin`), must_change_password INT, session_version INT, created_at
- `teams`: id (PK), name, description, coach_username, image_name
- `team_members`: id (PK), team_id, username, joined_at
- `fixtures`: id (PK), team_id, type (`match|training|event`), title, opponent, venue, starts_at (ISO), status (`scheduled|completed|cancelled`), our_score, their_score, notes
- `news`: id (PK), title, body, image_name, author_username, published_at

NoSQL document `site/settings`: site_name, sport_name, tagline, about_text, contact_note, primary_colour, logo_image_name, hero_image_name (defaults in `server/site-settings.js`).

Images: stored in EasyDB media under random names, streamed via `/api/images/:name`.

### Request flow for a page

`index.html` loads → `app.js start()` → `/api/auth/me` → `loadSite()` (`/api/site`, sets theme, colour, manifest colour) → `renderCurrentPage()` picks the renderer in `routeRenderers` → renderer calls `api('/api/...')` → DOM built with helpers.

## 3. Recipes

### 3.1 Add a public page (e.g. `/sponsors`)

1. `public/index.html`: add `<section class="page" data-page="/sponsors" hidden>…</section>` inside `<main>` and a `<a href="/sponsors">Sponsors</a>` in `<nav>` (add `data-signed-in`, `data-coach` or `data-admin` to restrict visibility — the server still enforces access).
2. `public/app.js`: add `'/sponsors': renderSponsorsPage` to `routeRenderers` and the URLs it needs to `pageData()` so hover-prefetch works.
3. `public/content.js` (or a new `public/sponsors.js` imported by `app.js`): export `renderSponsorsPage()` that fetches with `api()` and fills the section using `makeElement`.
4. `vercel.json`: add `{ "source": "/sponsors", "destination": "/index.html" }` to `rewrites` — without this a direct visit to the URL on Vercel 404s.
5. `public/sw.js`: if you added a new JS/CSS file, add it to `APP_SHELL` and bump `CACHE_VERSION`.

### 3.2 Add a field to an existing record (e.g. `fixtures.location_note`)

1. `scripts/seed.js` `TABLES`: add the column. `createTable` only runs when a table is missing, so for **existing** tenants also add it with one SQL statement run once, e.g. in a tiny script using `db.sqlBatch(['ALTER TABLE fixtures ADD COLUMN location_note TEXT NOT NULL DEFAULT \'\''])`. Tell the student to run it against their tenant.
2. `server/routes-content.js`: read and validate it in `fixtureValues()` with `optionalText`/`requiredText`; add it to every `select` column list that returns fixtures (`findFixture`, the public `/fixtures` route).
3. `test-support/fake-easydb.js` needs no schema change (rows are plain objects).
4. `public/content.js`: add `addField(form, 'location_note', 'Location note', { maxLength: 160 })` in `buildFixtureForm()` and show it in `fixtureCard()`.
5. Add a test (see §6) that a coach can save the field and a player cannot.

### 3.3 Add a new table + feature (e.g. sponsors)

1. `scripts/seed.js`: add `sponsors` to `TABLES` with an `id` TEXT primary key.
2. `test-support/fake-easydb.js`: add `this.sponsors = [];` in the constructor.
3. `server/routes-sponsors.js`: `export function createSponsorsRouter({ db, cache, ttl })` with `router.get('/')` (public, wrap in `cache.get('sponsors', ttl, …)`), and `requireRoles('admin')` on POST/PUT/DELETE. Validate with `requiredText`; generate ids with `newId()`.
4. `server/app.js`: `app.use('/api/sponsors', createSponsorsRouter({ db, cache, ttl: READ_CACHE_MS }))`. If visitors must read it without a session lookup, add `sponsors` to the `PUBLIC_READS` regex.
5. Browser: page (§3.1) and, if admins edit it, an admin tab (§3.4).
6. Tests: one permission test (player gets 403) and one "appears after write despite cache" test modelled on `test/performance.test.js`.
7. Update the `/privacy` section in `index.html` if the table stores anything new about users.

### 3.4 Add an admin tab

1. `public/index.html`: add `<button type="button" role="tab" data-admin-tab="sponsors" aria-selected="false">Sponsors</button>` inside `.tabs`.
2. `public/admin.js`: write `async function renderAdminSponsors(panel)` and register it in the `renderers` map inside `renderAdmin()`.

### 3.5 Add or change a sport theme

1. `public/styles.css` §1: copy a `:root[data-sport="…"]` block, set `--hero-image` and `--sport-icon`.
2. Put `hero.jpg` in `public/images/sports/<sport>/` (no people, no names). Match the existing set: **1344×768 JPEG (7:4), ~100–200 KB**, night-time empty floodlit venue, low ground-level centred camera, one piece of equipment in the foreground, cool blue/teal grading. Missing images fall back to the generic stadium photo.
3. `public/content.js` `sportKey()`: map the sport names the admin might type to the new key.
4. Optional: add labels in `public/match-widgets.js` `LABELS` (e.g. "Next meet").
The admin switches themes by typing the sport name in **Admin → Site settings**; no code change is needed for existing themes.

### 3.6 Change branding without code

Site name, sport, tagline, about, contact note, colour, logo and hero image: **Admin → Site settings**. The PWA manifest (`/manifest.webmanifest`) and the browser theme colour follow these settings automatically. App icon: edit `scripts/make-icons.js` (or run with `ICON_COLOUR=#hex`) and `npm run icons`.

### 3.7 Add a new server-side setting

Add a default to `DEFAULT_SETTINGS` in `server/site-settings.js`, validate it in `PUT /api/admin/settings` (`server/routes-admin.js`), add a field in `renderAdminSettings` (`public/admin.js`), and use `state.settings.<name>` in the browser. Existing documents merge with defaults, so no migration is needed.

### 3.8 PWA and offline behaviour

- `public/sw.js` precaches `APP_SHELL`, serves navigations network-first with cached `index.html` fallback, caches only **public** data (`/api/site|news|fixtures`) and images, and answers `/api/auth/me` with `{ user: null }` when offline. Never add signed-in or roster endpoints to the service worker caches.
- Bump `CACHE_VERSION` whenever shell files change in a way old caches must drop. `sw.js` itself is served with `Cache-Control: no-cache` (Express and `vercel.json`).
- Manifest is built by `buildManifest()` in `server/app.js`; icons live in `public/icons/`.
- Test on a phone: open the deployed HTTPS URL → browser menu → **Add to Home Screen** / **Install**.

## 4. Responsive layout conventions

- Mobile-first breakpoints already exist: `≤560px` (phones), `561–960px` (tablets), `>960px` (laptops). The header collapses to a menu button at `≤960px`.
- Use the existing grids: `.card-grid` (auto-fill cards), `.stack` (vertical list), `.form-card` (forms), `.button-row`, `.member-row`, `.table-wrap` (horizontal scroll for tables).
- Touch targets are 44 px on `pointer: coarse`; keep `font-size ≥ 1rem` on inputs (prevents iOS zoom).
- Do not use fixed pixel widths; prefer `clamp()`, `minmax(0, 1fr)` and `min()`.

## 5. Local setup for a student

Requirements: Node.js 24+, npm, and the student's own registered EasyDB API key. Never use the shared `demo_store` sandbox for accounts or private data.

```sh
npm install
cp .env.example .env     # fill in all 7 values (below)
npm run seed             # creates 5 tables, default settings, first admin (safe to re-run)
npm start                # http://localhost:3000
npm test                 # all tests, in-memory fake EasyDB, no network
```

`.env` values:

```dotenv
EASYDB_API_KEY=your_registered_key
EASYDB_BASE_URL=https://easy-db.cloud
SESSION_SECRET=64_hex_chars_from_the_command_below
JOIN_CODE=your_class_join_code
SITE_TIMEZONE=UTC
ADMIN_USERNAME=admin
ADMIN_PASSWORD=your_strong_admin_password
```

Generate the session secret:

```sh
node --input-type=module -e "import { randomBytes } from 'node:crypto'; console.log(randomBytes(32).toString('hex'))"
```

`readConfig()` fails fast with a readable message when a value is missing or still a placeholder. The student's EasyDB key comes from <https://easy-db.cloud/api/v1/auth/github/login>. An agent cannot create it, so ask the student to paste it into `.env` themselves.

- `npm run seed -- --reset-admin` resets the seeded admin's password to `ADMIN_PASSWORD` and signs out existing sessions.
- Admin-created accounts get a temporary password that must be changed at first login.
- Uploads: JPEG/PNG/WebP up to 2 MB, resized to at most 1600 px and re-encoded (metadata stripped). Pictures must not show people or names.
- The primary colour must be dark enough for white text.
- App icons: edit `scripts/make-icons.js` (or set `ICON_COLOUR=#hex`) and run `npm run icons`.

## 6. Writing a test

Copy the pattern from `test/permissions.test.js`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import bcrypt from 'bcryptjs';
import { createApp } from '../server/app.js';
import { FakeEasyDB } from '../test-support/fake-easydb.js';

const config = { sessionSecret: 'test-secret-with-more-than-thirty-two-characters', joinCode: 'class-code', timezone: 'UTC', production: false };

test('a player cannot create a sponsor', async (t) => {
  const db = new FakeEasyDB();
  db.users.push({ username: 'sam', uid: 'u1', password_hash: await bcrypt.hash('password123', 4), role: 'player', must_change_password: 0, session_version: 0, created_at: '2026-01-01T00:00:00.000Z' });
  const server = createServer(createApp({ db, config }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;

  const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Community-Request': '1' }, body: JSON.stringify({ username: 'sam', password: 'password123' }) });
  const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

  const response = await fetch(`${base}/api/sponsors`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Community-Request': '1', Cookie: cookie }, body: JSON.stringify({ name: 'Local Bakery' }) });
  assert.equal(response.status, 403);
  assert.equal(db.sponsors.length, 0);
});
```

Use `bcrypt` cost 4 in tests. Seed documents with `db.documents.set('site', [{ _id: 'settings', … }])`. Put new tests in an existing file when they fit, otherwise `test/<feature>.test.js`.

## 7. Deploy to the student's own Vercel project

### 7a. Deploy with the Vercel dashboard

1. **Fork** the repository to the student's GitHub account (or push a copy). Each student deploys their own fork; never deploy to the teacher's project.
2. **Seed first, locally**: with the student's `.env`, run `npm run seed`. Deploying never runs the seed.
3. **Import into Vercel**: <https://vercel.com/new> → pick the fork → Framework preset **Express** → root directory `./`. No build command or output directory is needed.
4. **Environment variables** (Project → Settings → Environment Variables), for Production and Preview: `EASYDB_API_KEY`, `EASYDB_BASE_URL`, `SESSION_SECRET`, `JOIN_CODE`, `SITE_TIMEZONE`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`. Use the same values as the local `.env` that was seeded. `NODE_ENV` is set to `production` by Vercel, which turns on the Secure cookie flag.
5. **Deploy** (Vercel deploys on every push to the production branch). Then verify on the new URL: `/api/health` → `{"status":"ok"}`, `/manifest.webmanifest` shows the club name, `/login`, `/register`, and a deep link such as `/fixtures` loads directly.
6. **Install it**: open the URL on a phone → Add to Home Screen. Check the hero, cards and forms at phone, tablet and laptop widths (browser devtools device toolbar is fine).
7. **After changes**: push to GitHub; Vercel redeploys. Changing environment variables needs a redeploy. New page paths need a `vercel.json` rewrite (§3.1). New shell files need an `APP_SHELL` entry and `CACHE_VERSION` bump (§3.8).
8. **Custom domain** (optional): Project → Settings → Domains.

### 7b. Deploy with the Vercel CLI (good from Codespaces)

```sh
npx vercel login                     # the student signs in to THEIR account in the browser
npx vercel link                      # create/link a project under the student's account
# Add each variable from .env without echoing secrets to the terminal:
for name in EASYDB_API_KEY EASYDB_BASE_URL SESSION_SECRET JOIN_CODE SITE_TIMEZONE ADMIN_USERNAME ADMIN_PASSWORD; do
  value=$(grep "^${name}=" .env | cut -d= -f2-)
  printf '%s' "$value" | npx vercel env add "$name" production
done
npx vercel --prod                    # deploy; prints the live URL
```

Connect the project to the student's GitHub fork (Project → Settings → Git) so every push to `main` redeploys automatically.

### 7c. Production notes

- Changing `ADMIN_PASSWORD` in Vercel does **not** change an existing admin's password. Change it in the site, or run `npm run seed -- --reset-admin` locally with the production values.
- Use separate EasyDB credentials for Preview deployments if they must not touch production data.
- Login and registration rate limits are in memory and per function instance. Add Vercel Firewall rules before relying on them for real protection.
- Set the Vercel function region close to the EasyDB region for the fastest pages.
- Each Vercel instance has its own 20 s read cache, so a change can take up to 20 s to show on another device.

## 8. Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| `Missing required environment settings: …` on start | Fill every variable in `.env` (local) or Vercel settings (deployed), then redeploy. |
| `SESSION_SECRET must be a private value…` / `JOIN_CODE must be changed…` | Placeholders starting with `replace-` are rejected; generate real values. |
| `403 This request is missing its required safety header.` | A write used raw `fetch`; use `api()` from `shared.js` (adds `X-Community-Request: 1`). |
| `403 EasyDB rejected the configured API key.` → shown as "data service is temporarily unavailable" | Wrong or revoked `EASYDB_API_KEY`; check `curl https://easy-db.cloud/api/v1/auth/me -H "Authorization: Bearer $EASYDB_API_KEY"`. |
| `429 … reached its data plan limit` | EasyDB quota; wait or upgrade. Tests cover this path. |
| Direct visit to a new page 404s on Vercel but works locally | Add the rewrite to `vercel.json`. |
| New JS file not loading when offline / old code after deploy | Add to `APP_SHELL`, bump `CACHE_VERSION`; hard-reload once to let the new worker activate. |
| Admin password in Vercel changed but login fails | Env var only seeds the *first* admin. Run `npm run seed -- --reset-admin` locally with the production `.env`, or change it in the site. |
| Sport theme not changing | `sportKey()` in `content.js` must map the typed sport name; otherwise the generic theme is used. |
| Image upload rejected | JPEG/PNG/WebP, ≤ 2 MB, sent as multipart field `image`. |
| Changes made on one device take ~20 s to appear on another | Expected: per-instance server cache. Writes clear the cache on the instance that handled them. |

## 9. Definition of done for any change

- [ ] Rules in §1 still hold (no secrets, no PII, no external scripts, server-side permissions).
- [ ] `npm test` passes and a focused test exists for new behaviour.
- [ ] Works at phone, tablet and laptop widths; new UI uses existing helpers and classes.
- [ ] `vercel.json` rewrite added for any new page path; `APP_SHELL`/`CACHE_VERSION` updated for new shell files.
- [ ] `/privacy` text and README updated if stored data or setup steps changed.
- [ ] Deployed to the student's own Vercel project and `/api/health` checked.
