/**
 * Builds the Express application. Kept separate from `index.js` so tests can
 * create an app with a mocked analysis service and no open port.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { LIMITS } from './config/constants.js';
import { createApiRouter } from './routes/api.js';
import { silentLogger } from './services/logger.js';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

/** Content Security Policy: only our own scripts, styles and API. */
const CSP_DIRECTIVES = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'"],
  imgSrc: ["'self'", 'data:', 'blob:'],
  connectSrc: ["'self'"],
  objectSrc: ["'none'"],
  baseUri: ["'self'"],
  formAction: ["'self'"],
  frameAncestors: ["'none'"],
};

/**
 * @param {object} deps
 * @param {{analyze: Function, aiEnabled: boolean}} deps.analysisService
 * @param {{info: Function, warn: Function, error: Function}} [deps.logger]
 * @param {number} [deps.rateLimitMax] Requests per minute per IP on /api.
 * @returns {import('express').Express}
 */
export function createApp({
  analysisService,
  logger = silentLogger,
  rateLimitMax = LIMITS.RATE_LIMIT_MAX,
}) {
  const app = express();
  app.disable('x-powered-by');
  // Cloud Run sits behind one proxy; needed for correct client IPs in rate limiting.
  app.set('trust proxy', 1);

  app.use(helmet({ contentSecurityPolicy: { directives: CSP_DIRECTIVES } }));
  app.use(compression());

  app.use(
    '/api',
    rateLimit({
      windowMs: LIMITS.RATE_LIMIT_WINDOW_MS,
      limit: rateLimitMax,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { error: 'Too many checks. Please wait a minute and try again.' },
    }),
    express.json({ limit: LIMITS.JSON_BODY_LIMIT }),
    createApiRouter({ analysisService }),
  );

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

  app.use(express.static(PUBLIC_DIR, { maxAge: '1h', index: 'index.html' }));

  // Final error handler: known errors get their own status, everything else is a safe 500.
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'That is too large. Use a shorter message or smaller image.' });
    }
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Request body must be valid JSON.' });
    }
    if (err.status && err.status < 500 && err.expose !== false) {
      return res.status(err.status).json({ error: err.message });
    }
    if (err.status === 503) return res.status(503).json({ error: err.message });
    logger.error('unhandled_error', { name: err.name });
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  return app;
}
