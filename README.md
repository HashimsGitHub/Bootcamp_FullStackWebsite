# Community Sports Website

A beginner-friendly template for a school or community team. Adapt it for cricket, football, chess, tennis, table tennis, or another activity.

The site uses plain HTML, CSS, and browser JavaScript. Express is the server. **Only the server connects to EasyDB**, so the API key is never sent to the browser.

## What is included

- Public home, news, fixtures, and privacy pages.
- Player registration with a class join code, login, and password changes.
- Teams, nickname-only rosters, and player self-joining.
- Coach tools for owned teams, fixtures, and news.
- Admin tools for users, teams, players, fixtures, news, and site settings.
- Safe JPEG, PNG, and WebP uploads that are resized and re-encoded.
- In-memory rate limits for login and registration.
- Permission tests that use a fake EasyDB and never contact your account.

The site does not ask for real names, email addresses, phone numbers, addresses, dates of birth, schools, or locations. It has no chat, comments, payments, adverts, analytics, tracking scripts, external fonts, or CDN code.

## Requirements

- Node.js 24 or newer (current LTS)
- npm
- A registered EasyDB API key

## Get an EasyDB API key

1. Sign in to EasyDB using GitHub at [the EasyDB GitHub login](https://easy-db.cloud/api/v1/auth/github/login).
2. Copy your registered API key when EasyDB shows it. It is a private credential that can read and change that tenant's data.
3. Keep the key only in your local `.env` file. Never paste it into source files, browser code, screenshots, chat, or Git.

Each student should use their **own registered key and tenant**. Do not use the shared `demo_store` sandbox for accounts or private data. Do not share a teacher's `.env` file with students.

## Set up the project

Open a terminal in the project folder:

```sh
npm install
cp .env.example .env
```

Open `.env` in your editor and fill in every value:

```dotenv
EASYDB_API_KEY=your_registered_key
EASYDB_BASE_URL=https://easy-db.cloud
SESSION_SECRET=your_private_random_secret
JOIN_CODE=your_class_join_code
SITE_TIMEZONE=UTC
ADMIN_USERNAME=admin
ADMIN_PASSWORD=your_strong_admin_password
```

Generate a private session secret with Node.js:

```sh
node --input-type=module -e "import { randomBytes } from 'node:crypto'; console.log(randomBytes(32).toString('hex'))"
```

Use the generated text as `SESSION_SECRET`. Choose a strong admin password and a join code that you can share with your class privately. Keep `.env` private; Git ignores it. `.env.example` contains placeholders only.

## Seed and run

Create the five SQL tables, default site settings, and the first admin:

```sh
npm run seed
```

The seed command is safe to run again: it keeps existing users and site settings. To reset the seeded admin password to `ADMIN_PASSWORD` from `.env`:

```sh
npm run seed -- --reset-admin
```

Resetting the password signs out existing sessions. Start the server:

```sh
npm start
```

Open [http://localhost:3000](http://localhost:3000). The first admin signs in with `ADMIN_USERNAME` and `ADMIN_PASSWORD`, then uses `/admin` to manage the site. Admin-created accounts receive a temporary password that must be changed at first login; give that password to the student privately.

## Deploy to Vercel

1. Import the GitHub repository into Vercel with the project root set to this directory. Use the Express framework preset; Vercel selects a Node.js version compatible with `package.json` (24 or newer).
2. Add every variable from `.env.example` in the Vercel project settings for each environment you deploy. Use private, unique values; do not commit `.env`.
3. Run `npm run seed` locally with the same EasyDB credentials before the first deployment. This initializes the database; deploying does not run the seed.
4. Deploy the Git branch, then check `/api/health`, `/login`, and `/register` on the deployed site. Redeploy after changing environment variables.

Changing `ADMIN_PASSWORD` in Vercel does not change an existing admin's password. Change it in the site or use the documented seed reset with the intended EasyDB credentials. Use separate EasyDB credentials for preview deployments if they must not access production data.

Login and registration rate limits use in-memory storage and are not shared across Vercel function instances. Configure a shared rate limiter or Vercel Firewall before relying on them for production protection.

## Make it your sport

1. Sign in as an admin and open **Admin > Site settings**.
2. Change the site name, sport name, tagline, about text, contact note, and primary colour.
3. Upload a logo and hero image. The site accepts JPEG, PNG, and WebP up to 2 MB. Images are renamed, resized to at most 1600 pixels, and re-encoded to remove hidden image metadata.
4. Create teams, assign coaches, add fixtures, and publish news. Coaches can manage only their own teams and news.

Image uploads must not show people or names. Use logos, equipment, grounds, or drawings instead.

The primary colour must be dark enough for readable white text. No code change is needed to change the sport's name, text, colour, or images.

## Roles

- Visitors can read home, about text, news, upcoming fixtures, and results.
- Players can see teams and rosters, then join or leave teams for themselves.
- Coaches can manage their own teams, players, fixtures, and news.
- Admins can manage users, roles, password resets, all teams and content, and site settings.

Every permission is enforced by the server. Hiding a link or button in the browser is not access control.

## Privacy and safety

Read the site's `/privacy` page for the stored data list. Accounts use a nickname and a password hash; the original password is not stored. Team rosters show nicknames only. Registration always creates a player account and requires the class join code.

All data-changing browser requests include a custom safety header. Sessions use a signed, HttpOnly, SameSite=Lax cookie, with Secure enabled in production. Passwords and request bodies are not logged. EasyDB errors, including plan limits, are shown as friendly messages.

The site streams stored images through `/api/images/:name`; the EasyDB key remains on the server.

## Test permissions

Run:

```sh
npm test
```

Tests use `node:test` and an in-memory fake EasyDB. They do not read `.env`, contact EasyDB, or change live data. They cover visitor/player/coach restrictions, registration role handling, duplicate usernames, password reset sessions, the last-admin rule, and seed idempotency.

## Project layout

```text
server.js                  Start the Express server
server/easydb.js           The only module that calls EasyDB
server/routes-*.js         Authentication, teams, content, admin, and images
scripts/seed.js            Create tables, settings, and initial admin
public/index.html          Accessible pages and forms
public/styles.css          Responsive styling
public/app.js              Browser startup, forms, and page selection
public/shared.js            Shared API, state, and safe DOM helpers
public/content.js           Public pages and coach tools
public/admin.js             Admin panel tabs and controls
test/                      Permission and seed tests
test-support/              In-memory fake EasyDB for tests
.env.example               Environment variable template
```
