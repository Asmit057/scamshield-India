/**
 * Entry point for a long-running server (local dev, Docker, Cloud Run).
 * On Vercel, `api/index.js` serves the same app as a serverless function.
 */
import { buildAppFromEnv } from './bootstrap.js';
import { logger } from './services/logger.js';

const port = Number(process.env.PORT) || 8080;
const { app, model } = buildAppFromEnv();

const server = app.listen(port, () => {
  logger.info('server_started', { port, model });
});

// Cloud Run sends SIGTERM before stopping an instance; finish in-flight requests.
process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
});
