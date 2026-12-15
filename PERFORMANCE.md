# Performance changes

Menu clicks were slow because every click waited for several trips to EasyDB
(a remote cloud database), and the same data was fetched again on every page.

## Browser
- `shared.js`: GET responses are remembered for 30 seconds. Any save, edit or
  delete clears them, so you always see your own changes.
- `app.js`: every internal link (logo, hero buttons, "All news") switches page
  without reloading. Data starts loading when the pointer rests on a link.
  On first load, the session, site settings and page data load at the same time.
  A thin bar shows at the top if a page takes longer than 0.12 seconds.
- `content.js`, `admin.js`: requests that used to run one after another now run
  together (Fixtures page, admin Fixtures tab).
- News and team images load lazily.

## Server
- `server/cache.js` (new): 20-second in-memory cache for site settings, news,
  fixtures and teams. Every database write on that server clears it.
- `server/app.js`: public read-only routes (`/api/site`, `/api/news`,
  `/api/fixtures`, `/api/images/<name>`) skip the per-request user lookup.
- `server/routes-teams.js`: team rosters load in 2 queries instead of 2 per team.
- `server/routes-images.js`: images are kept in memory (up to 50 MB) and cached
  by browsers for a year (names are random and never reused). The `sharp` image
  library only loads on first upload, so the server starts faster.
- Sport hero images are cached by browsers for 7 days (`vercel.json` and Express).

## Bug fix
- `admin.js` used `formatDate` without importing it, which broke the admin
  Players tab when any player was on a team.

## Trade-offs
- On Vercel, each server instance has its own cache. A change made through one
  instance can take up to 20 seconds to show through another.
- Team rosters across all teams are capped at 1,000 memberships in one query
  (was 1,000 per team).
- User accounts, roles and sessions are never cached, so permission changes
  take effect immediately.

## Not changed in code
- If the site runs on Vercel, set the function region close to the EasyDB
  region. Distance to the database is still the biggest delay per request.
