# Community Sports Club — a full-stack club website you can own in an afternoon

**Live demo:** <https://community-sports-club.vercel.app/>

Fixtures, results, news, teams and rosters for any school or community sport — cricket, football, basketball, swimming, tennis, netball and more. Installable on phones, tablets and laptops. Built with plain HTML, CSS and JavaScript on the front end and Express + [EasyDB](https://easy-db.cloud) on the back end, so a first-year student can read every line and an AI coding agent can safely extend it.

> Fork it, add your EasyDB key, run one seed command, deploy to Vercel. Your club is online.

## Why clubs and classrooms pick this

| You get | Why it matters |
| --- | --- |
| **Works everywhere** — responsive layout plus a Progressive Web App (installable, offline-readable public pages) | Players check the next fixture from a phone at the ground; coaches update results from a tablet; admins manage the club from a laptop. |
| **Your sport, your brand — no code** | Admins change the name, sport, tagline, colour, logo and hero image from the browser. The theme, hero photo and app icon colour follow automatically. |
| **Safe by design** | Nicknames only. No real names, emails, phone numbers, addresses, birthdays, locations, chat, comments, payments, adverts, analytics, tracking or third-party scripts. Uploads are resized and stripped of hidden metadata. |
| **Three real roles, enforced on the server** | Players join teams. Coaches own their teams, fixtures and news. Admins run the club. Hiding a button is never the security boundary. |
| **Secrets never reach the browser** | Only the server talks to EasyDB. The API key lives in environment variables and nowhere else. |
| **Fast on cheap hosting** | Short-lived server and browser caches, prefetching on hover, instant client-side navigation, lazy images. Runs on Vercel's free tier. |
| **Tested without touching your data** | `npm test` runs 16 permission, caching, seed and PWA tests against an in-memory fake EasyDB. |
| **Agent-ready** | Ships with `SKILL.md` files that teach GitHub Copilot or any AI coding agent the project's rules, so students can add features without breaking safety. |

## What is inside

- **Public pages** — Home with hero, latest-result strip and next-match countdown; News; Fixtures and results; Privacy.
- **Accounts** — Registration with a class join code, login, forced password change for temporary passwords, rate-limited sign-in.
- **Teams** — Nickname-only rosters; players join and leave themselves; coaches and admins manage membership.
- **Coach dashboard** — Create teams, add fixtures/training/events, record scores, publish news with images.
- **Admin panel** — Users and roles, password resets, all teams, players, fixtures, news, and Site settings.
- **Twelve sport themes** — soccer, cricket, American football, tennis, basketball, volleyball and swimming ship with their own hero photo; rugby, AFL, hockey, netball and baseball use the generic stadium image until you drop in your own. Type the sport name in Site settings and the theme switches.
- **Progressive Web App** — Web manifest generated from your Site settings, "Install app" button, service worker that keeps public pages readable offline, home-screen icons.

## Try the live demo

Open <https://community-sports-club.vercel.app/> on your phone and your laptop. Browse the home page, news and fixtures as a visitor. On a phone, use your browser's **Add to Home Screen** (or the **Install app** button where supported) to see it run as an app. Registration needs the class join code, which the demo's teacher shares privately.

## Quick start (local)

Requirements: **Node.js 24+**, npm, and your own registered **EasyDB API key**.

1. **Get an EasyDB key.** Sign in with GitHub at <https://easy-db.cloud/api/v1/auth/github/login> and copy the key when it is shown. It is a private credential — keep it only in `.env`. Each student uses their own key and tenant; never use the shared `demo_store` sandbox for accounts.

2. **Install and configure.**

   ```sh
   npm install
   cp .env.example .env
   ```

   Fill in every value in `.env`:

   ```dotenv
   EASYDB_API_KEY=your_registered_key
   EASYDB_BASE_URL=https://easy-db.cloud
   SESSION_SECRET=your_private_random_secret
   JOIN_CODE=your_class_join_code
   SITE_TIMEZONE=UTC
   ADMIN_USERNAME=admin
   ADMIN_PASSWORD=your_strong_admin_password
   ```

   Generate a session secret:

   ```sh
   node --input-type=module -e "import { randomBytes } from 'node:crypto'; console.log(randomBytes(32).toString('hex'))"
   ```

3. **Seed and run.**

   ```sh
   npm run seed   # creates the 5 tables, default settings and the first admin (safe to re-run)
   npm start      # http://localhost:3000
   ```

   Sign in with `ADMIN_USERNAME` / `ADMIN_PASSWORD`, open **Admin → Site settings**, and make it your club. To reset the admin password to the value in `.env`: `npm run seed -- --reset-admin` (this signs out existing sessions).

## Deploy your own copy to Vercel

1. Fork or import this repository into Vercel. Framework preset: **Express**. Vercel picks a Node.js version compatible with `package.json` (24+).
2. In **Project → Settings → Environment Variables**, add every variable from `.env.example` for each environment. Use private, unique values. Never commit `.env`.
3. Run `npm run seed` **locally** with the same EasyDB credentials before the first deploy — deploying does not run the seed.
4. Deploy, then check `/api/health`, `/manifest.webmanifest`, `/login` and `/register` on your new URL. Redeploy after changing environment variables.

Notes for production: changing `ADMIN_PASSWORD` in Vercel does not change an existing admin's password (use the site or the seed reset). Use separate EasyDB credentials for preview deployments. Login/registration rate limits are per function instance; add Vercel Firewall rules or a shared limiter before relying on them. Set the function region near your EasyDB region for the fastest responses.

## Make it your sport (no code required)

1. Sign in as admin → **Admin → Site settings**.
2. Set site name, sport name, tagline, about text, contact note and primary colour. The primary colour should be dark enough for white text.
3. Upload a logo and hero image (JPEG/PNG/WebP up to 2 MB; resized to ≤1600 px and re-encoded). Use logos, equipment, grounds or drawings — never people or names.
4. Create teams, assign coaches, add fixtures, publish news.

Want a different app icon? Edit `scripts/make-icons.js` (or set `ICON_COLOUR`) and run `npm run icons`.

## Build on it with an AI coding agent

This repository ships agent skills in [`.github/skills/`](.github/skills/):

- [`community-sports-site/SKILL.md`](.github/skills/community-sports-site/SKILL.md) — how the project is structured, the safety rules every change must keep, step-by-step recipes for adding pages, fields, tables, admin tabs, sport themes and PWA assets, how to test, and how to deploy to **your own** Vercel project.
- [`easydb/SKILL.md`](.github/skills/easydb/SKILL.md) — the EasyDB REST API reference.

GitHub Copilot discovers these automatically. For other agents, paste the skill file into your first prompt. Example prompts that work well:

- "Add a Sponsors page that admins can edit, following the project skill."
- "Add a `location_note` field to fixtures and show it on the Fixtures page."
- "Add a 'badminton' sport theme with a new hero image."
- "Deploy this to my own Vercel project and walk me through the environment variables."

## Roles at a glance

| Role | Can |
| --- | --- |
| Visitor | Read home, news, fixtures, results and privacy. |
| Player | Everything above, plus see teams and rosters, join or leave teams. |
| Coach | Everything above, plus manage their own teams, members, fixtures and news. |
| Admin | Everything, plus users, roles, password resets, all content and Site settings. |

Every permission is checked on the server.

## Privacy and safety

See `/privacy` on the site for the exact list of stored data. Accounts store a nickname and a password hash. Rosters show nicknames only. Registration always creates a player and requires the join code. All data-changing requests carry a custom safety header; sessions use a signed, HttpOnly, SameSite=Lax cookie (Secure in production). Passwords and request bodies are never logged. The service worker caches only public pages and public data — never the signed-in user or rosters.

## Tests

```sh
npm test
```

Uses `node:test` and an in-memory fake EasyDB. Nothing reads `.env` or contacts EasyDB. Covers visitor/player/coach restrictions, registration role handling, duplicate usernames, password reset sessions, the last-admin rule, cache freshness, seed idempotency and the PWA manifest.

## Project layout

```text
server.js                   Start the Express server
server/app.js               Build the app: sessions, safety header, routes, manifest, static files
server/easydb.js            The only module that calls EasyDB
server/cache.js             Short-lived read cache, cleared on every write
server/routes-*.js          Auth, teams, content (news/fixtures), admin, images
server/site-settings.js     Editable Site settings document and defaults
scripts/seed.js             Create tables, settings and the initial admin
scripts/make-icons.js       Generate the PWA icons (npm run icons)
public/index.html           All pages and forms (one HTML file, client-side routing)
public/styles.css           Stadium theme, sport packs, responsive and PWA styles
public/app.js               Startup, routing, forms, service worker registration
public/shared.js            API client with GET cache, state, safe DOM helpers
public/content.js           Public pages and coach dashboard
public/admin.js             Admin panel tabs
public/match-widgets.js     Latest-result strip and next-match countdown
public/sw.js                Service worker (offline public pages, image cache)
public/icons/               App icons (generated)
public/images/sports/       Hero images per sport theme
test/                       Permission, performance, PWA and seed tests
test-support/               In-memory fake EasyDB
.github/skills/             Skills for AI coding agents
vercel.json                 SPA rewrites and cache headers
PERFORMANCE.md              Notes on the caching and speed work
```

## Credits

Built for bootcamp and classroom use. Hero images live in `public/images/sports/`; replace them with your own club photos (no people, no names) from Site settings.
