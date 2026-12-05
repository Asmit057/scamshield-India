/**
 * Vercel serverless entry. Vercel serves `public/` from its CDN and rewrites
 * every other path (all of /api/*) to this function, which runs the same
 * Express app as the Docker / Cloud Run server. Set GEMINI_API_KEY in the
 * Vercel project's Environment Variables.
 */
import { buildAppFromEnv } from '../src/bootstrap.js';

const { app } = buildAppFromEnv();

export default app;
