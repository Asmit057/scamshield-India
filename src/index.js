/**
 * Entry point: reads configuration from the environment and starts the server.
 */
import { createApp } from './app.js';
import { createAnalysisService } from './services/analysis.js';
import { createGeminiAnalyzer, DEFAULT_FALLBACK_MODEL, DEFAULT_MODEL } from './services/gemini.js';
import { logger } from './services/logger.js';

const port = Number(process.env.PORT) || 8080;
const apiKey = process.env.GEMINI_API_KEY?.trim();
const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
const fallbackModel = process.env.GEMINI_FALLBACK_MODEL?.trim() || DEFAULT_FALLBACK_MODEL;

if (!apiKey) {
  logger.warn('gemini_key_missing', { detail: 'Running with the rule engine only.' });
}

const aiAnalyzer = apiKey ? createGeminiAnalyzer({ apiKey, model, fallbackModel }) : null;
const analysisService = createAnalysisService({ aiAnalyzer, logger });
const app = createApp({ analysisService, logger });

const server = app.listen(port, () => {
  logger.info('server_started', { port, model: aiAnalyzer ? model : 'rules-only' });
});

// Cloud Run sends SIGTERM before stopping an instance; finish in-flight requests.
process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
});
