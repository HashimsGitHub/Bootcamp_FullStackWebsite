// Starts the Community Sports Website server.

import 'dotenv/config';
import { createApp } from './server/app.js';
import { readConfig } from './server/config.js';
import { createEasyDB } from './server/easydb.js';

const config = readConfig();
const db = createEasyDB({
  EASYDB_API_KEY: config.apiKey,
  EASYDB_BASE_URL: config.baseUrl
});
const app = createApp({ db, config });
const port = Number(process.env.PORT || 3000);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a valid TCP port number.');
}

app.listen(port, () => {
  console.log(`Community Sports Website server listening on port ${port}.`);
});
