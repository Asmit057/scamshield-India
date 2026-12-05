/**
 * JSON API routes. Handlers stay thin: validate, call a service, respond.
 */
import { Router } from 'express';
import { HELPLINES, LIMITS, SAFE_REPLY_SCRIPT, SAFETY_FACTS } from '../config/constants.js';
import { validateAnalyze, validateQuickCheck } from '../middleware/validate.js';
import { QUICK_QUESTIONS, quickCheck } from '../services/rules.js';

/**
 * @param {{analysisService: {analyze: Function, aiEnabled: boolean}}} deps
 * @returns {import('express').Router}
 */
export function createApiRouter({ analysisService }) {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', ai: analysisService.aiEnabled });
  });

  router.get('/config', (_req, res) => {
    res.set('Cache-Control', 'public, max-age=300');
    res.json({
      helplines: HELPLINES,
      facts: SAFETY_FACTS,
      safeReply: SAFE_REPLY_SCRIPT,
      questions: QUICK_QUESTIONS.map(({ id, question }) => ({ id, question })),
      limits: { maxTextChars: LIMITS.MAX_TEXT_CHARS, maxImageBytes: LIMITS.MAX_IMAGE_BYTES },
      aiEnabled: analysisService.aiEnabled,
    });
  });

  router.post('/analyze', validateAnalyze, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await analysisService.analyze(req.validated));
  });

  router.post('/quick-check', validateQuickCheck, (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(quickCheck(req.validated.answers));
  });

  return router;
}
