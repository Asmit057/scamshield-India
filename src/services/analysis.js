/**
 * Orchestrates one analysis: AI first, rule engine as a fallback and as a
 * safety net so a confident rule-based warning is never silently dropped.
 */
import { VERDICT } from '../config/constants.js';
import { analyzeWithRules } from './rules.js';
import { silentLogger } from './logger.js';

const SEVERITY = Object.freeze({
  [VERDICT.LIKELY_SAFE]: 0,
  [VERDICT.SUSPICIOUS]: 1,
  [VERDICT.SCAM]: 2,
});

/** Thrown when a request cannot be served without the AI (e.g. screenshot only). */
export class ServiceUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ServiceUnavailableError';
    this.status = 503;
  }
}

/**
 * If the rules found a scam the AI called safe, raise the verdict to SUSPICIOUS
 * and add the rule-based red flags so the user still sees the warning signs.
 * @param {object} aiResult
 * @param {object} ruleResult
 * @returns {object}
 */
export function applySafetyNet(aiResult, ruleResult) {
  const gap = SEVERITY[ruleResult.verdict] - SEVERITY[aiResult.verdict];
  if (ruleResult.verdict !== VERDICT.SCAM || gap < 2) return aiResult;
  return {
    ...aiResult,
    verdict: VERDICT.SUSPICIOUS,
    redFlags: [...aiResult.redFlags, ...ruleResult.redFlags],
    whatToDoNow: ruleResult.whatToDoNow,
    saySafely: ruleResult.saySafely,
    explainSimply:
      'Some words here are often used by scammers. Please check with the real person or company on a number you already know before you act.',
    source: 'ai+rules',
  };
}

/**
 * @param {object} options
 * @param {{analyze: Function}|null} options.aiAnalyzer Gemini analyzer, or null when no key is set.
 * @param {{info: Function, warn: Function, error: Function}} [options.logger]
 */
export function createAnalysisService({ aiAnalyzer, logger = silentLogger }) {
  return {
    aiEnabled: Boolean(aiAnalyzer),

    /**
     * @param {{text: string, image: {mimeType: string, data: string}|null}} input
     * @returns {Promise<object>} Analysis result.
     */
    async analyze({ text, image, sender, followUp = [] }) {
      const ruleResult = text ? analyzeWithRules(text, { sender, followUp }) : null;
      if (!aiAnalyzer) {
        if (ruleResult) return ruleResult;
        throw new ServiceUnavailableError(
          'Screenshot checks are not available right now. Please type or paste the message instead.',
        );
      }
      const started = Date.now();
      try {
        const aiResult = await aiAnalyzer.analyze({ text, image, sender, followUp });
        // Ask follow-up questions at most once.
        if (followUp.length > 0) aiResult.followUpQuestions = [];
        logger.info('ai_analysis_ok', { ms: Date.now() - started, verdict: aiResult.verdict });
        if (!ruleResult) return { ...aiResult, links: [], senderCheck: null };
        // Link and sender checks are hard evidence: always show them alongside the AI's view.
        return {
          ...applySafetyNet(aiResult, ruleResult),
          links: ruleResult.links,
          senderCheck: ruleResult.senderCheck,
        };
      } catch (error) {
        logger.warn('ai_analysis_failed', {
          ms: Date.now() - started,
          reason: error.name,
          status: error.status,
        });
        if (ruleResult)
          return { ...ruleResult, notice: 'AI is busy, so this is a quick rule-based check.' };
        throw new ServiceUnavailableError(
          'We could not read the screenshot right now. Please type or paste the message instead.',
        );
      }
    },
  };
}
