import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import {
  analyzeWithRules,
  FOLLOW_UP_QUESTIONS,
  quickCheck,
  stageFor,
} from '../src/services/rules.js';
import { buildParts, normalizeResult } from '../src/services/gemini.js';
import { parseFollowUp, ValidationError } from '../src/middleware/validate.js';
import { createApp } from '../src/app.js';
import { createAnalysisService } from '../src/services/analysis.js';
import { SCAM_STAGE, VERDICT } from '../src/config/constants.js';

describe('scam stage', () => {
  it('is NONE for safe results', () => {
    assert.equal(stageFor(VERDICT.LIKELY_SAFE, [{ flag: 'anything' }]), SCAM_STAGE.NONE);
  });

  it('is PAYMENT once money, OTP, apps or unsafe links are involved', () => {
    assert.equal(analyzeWithRules('Share the OTP now, account will be blocked').stage, 'PAYMENT');
    assert.equal(quickCheck({ moneyOrOtp: true }).stage, 'PAYMENT');
  });

  it('is HOOK when there is pressure but no ask yet', () => {
    assert.equal(quickCheck({ arrestThreat: true }).stage, 'HOOK');
  });

  it('is APPROACH for an unsafe verdict without specific flags', () => {
    assert.equal(stageFor(VERDICT.SUSPICIOUS, []), SCAM_STAGE.APPROACH);
  });
});

describe('rule-based follow-up questions', () => {
  const unclear = 'Dear customer, your KYC is pending. Please update.';

  it('asks follow-up questions only when the verdict is suspicious', () => {
    const result = analyzeWithRules(unclear);
    assert.equal(result.verdict, VERDICT.SUSPICIOUS);
    assert.equal(result.followUpQuestions.length, FOLLOW_UP_QUESTIONS.length);
    assert.deepEqual(analyzeWithRules('See you at lunch').followUpQuestions, []);
  });

  it('turns a "yes" answer into a scam verdict and stops asking', () => {
    const followUp = [{ question: FOLLOW_UP_QUESTIONS[0].question, answer: 'yes' }];
    const result = analyzeWithRules(unclear, { followUp });
    assert.equal(result.verdict, VERDICT.SCAM);
    assert.equal(result.stage, 'PAYMENT');
    assert.deepEqual(result.followUpQuestions, []);
  });

  it('keeps the verdict when the answers are "no"', () => {
    const followUp = FOLLOW_UP_QUESTIONS.map(({ question }) => ({ question, answer: 'no' }));
    const result = analyzeWithRules(unclear, { followUp });
    assert.equal(result.verdict, VERDICT.SUSPICIOUS);
    assert.deepEqual(result.followUpQuestions, []);
  });
});

describe('AI stage and follow-up fields', () => {
  const base = {
    verdict: 'SUSPICIOUS',
    confidence: 60,
    scamType: 'Unclear',
    redFlags: [],
    whatToDoNow: [],
    whatNotToDo: [],
    explainSimply: 'Not sure.',
  };

  it('keeps up to two follow-up questions for suspicious results', () => {
    const result = normalizeResult({
      ...base,
      stage: 'HOOK',
      followUpQuestions: ['Q1?', 'Q2?', 'Q3?'],
    });
    assert.deepEqual(result.followUpQuestions, ['Q1?', 'Q2?']);
    assert.equal(result.stage, 'HOOK');
  });

  it('drops follow-up questions for confident verdicts and fixes invalid stages', () => {
    const scam = normalizeResult({
      ...base,
      verdict: 'SCAM',
      stage: 'BOGUS',
      followUpQuestions: ['Q?'],
    });
    assert.deepEqual(scam.followUpQuestions, []);
    assert.equal(scam.stage, 'HOOK');
    assert.equal(
      normalizeResult({ ...base, verdict: 'LIKELY_SAFE', stage: 'PAYMENT' }).stage,
      'NONE',
    );
  });

  it('sends the user answers to the model', () => {
    const parts = buildParts({
      text: 'hi',
      followUp: [{ question: 'Asked for OTP?', answer: 'yes' }],
    });
    assert.match(parts.at(-1).text, /Q: Asked for OTP\?\nA: yes/);
  });
});

describe('parseFollowUp', () => {
  it('accepts valid answers and defaults to an empty list', () => {
    assert.deepEqual(parseFollowUp(undefined), []);
    assert.deepEqual(parseFollowUp([{ question: ' Q? ', answer: 'unsure' }]), [
      { question: 'Q?', answer: 'unsure' },
    ]);
  });

  it('rejects bad shapes, answers and lengths', () => {
    assert.throws(() => parseFollowUp('yes'), ValidationError);
    assert.throws(() => parseFollowUp([{ question: 'Q?', answer: 'maybe' }]), ValidationError);
    assert.throws(() => parseFollowUp([{ question: '', answer: 'yes' }]), ValidationError);
    assert.throws(
      () => parseFollowUp([{ question: 'Q', answer: 'yes', extra: 1 }]),
      ValidationError,
    );
    assert.throws(
      () => parseFollowUp(Array(4).fill({ question: 'Q', answer: 'no' })),
      ValidationError,
    );
  });
});

describe('POST /api/analyze with follow-up answers', () => {
  it('re-checks with answers and does not ask again (AI path)', async () => {
    let received;
    const aiAnalyzer = {
      analyze: async (input) => {
        received = input;
        return normalizeResult({
          verdict: 'SUSPICIOUS',
          confidence: 60,
          scamType: 'Unclear',
          redFlags: [],
          whatToDoNow: [],
          whatNotToDo: [],
          explainSimply: 'x',
          followUpQuestions: ['Again?'],
        });
      },
    };
    const app = createApp({ analysisService: createAnalysisService({ aiAnalyzer }) });
    const res = await request(app)
      .post('/api/analyze')
      .send({ text: 'hello', followUp: [{ question: 'Asked for money?', answer: 'no' }] });
    assert.equal(res.status, 200);
    assert.deepEqual(received.followUp, [{ question: 'Asked for money?', answer: 'no' }]);
    assert.deepEqual(res.body.followUpQuestions, []);
  });
});
