/**
 * Builds the production app from environment variables. Shared by the
 * long-running server (`src/index.js`, Docker / Cloud Run) and the Vercel
 * serverless function (`api/index.js`), so both run exactly the same app.
 */
import { createApp } from './app.js';
import { createAnalysisService } from './services/analysis.js';
import { createGeminiAnalyzer, DEFAULT_FALLBACK_MODEL, DEFAULT_MODEL } from './services/gemini.js';
import { logger } from './services/logger.js';

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{app: import('express').Express, model: string}}
 */
export function buildAppFromEnv(env = process.env) {
  const apiKey = env.GEMINI_API_KEY?.trim();
  const model = env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  const fallbackModel = env.GEMINI_FALLBACK_MODEL?.trim() || DEFAULT_FALLBACK_MODEL;

  if (!apiKey) {
    logger.warn('gemini_key_missing', { detail: 'Running with the rule engine only.' });
  }

  const aiAnalyzer = apiKey ? createGeminiAnalyzer({ apiKey, model, fallbackModel }) : null;
  const analysisService = createAnalysisService({ aiAnalyzer, logger });
  const app = createApp({ analysisService, logger });
  return { app, model: aiAnalyzer ? model : 'rules-only' };
}
