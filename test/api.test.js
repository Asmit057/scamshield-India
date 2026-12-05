import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createAnalysisService } from '../src/services/analysis.js';

const rulesOnlyApp = () =>
  createApp({ analysisService: createAnalysisService({ aiAnalyzer: null }) });

describe('GET endpoints', () => {
  it('reports health and whether AI is enabled', async () => {
    const res = await request(rulesOnlyApp()).get('/api/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { status: 'ok', ai: false });
  });

  it('serves config with helplines, facts and four questions', async () => {
    const res = await request(rulesOnlyApp()).get('/api/config');
    assert.equal(res.status, 200);
    assert.ok(res.body.helplines.some((h) => h.href === 'tel:1930'));
    assert.equal(res.body.questions.length, 4);
    assert.ok(res.body.facts.length > 0);
  });

  it('serves the web page with security headers', async () => {
    const res = await request(rulesOnlyApp()).get('/');
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /html/);
    assert.match(res.headers['content-security-policy'], /default-src 'self'/);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['x-powered-by'], undefined);
  });

  it('returns JSON 404 for unknown API routes', async () => {
    const res = await request(rulesOnlyApp()).get('/api/nope');
    assert.equal(res.status, 404);
    assert.equal(res.body.error, 'Not found.');
  });
});

describe('POST /api/analyze', () => {
  it('returns a scam verdict for a digital-arrest message', async () => {
    const res = await request(rulesOnlyApp())
      .post('/api/analyze')
      .send({ text: 'This is CBI. You are under digital arrest. Do not tell anyone.' });
    assert.equal(res.status, 200);
    assert.equal(res.body.verdict, 'SCAM');
    assert.equal(res.headers['cache-control'], 'no-store');
  });

  it('uses the injected AI analyzer when available', async () => {
    const aiAnalyzer = {
      analyze: async () => ({
        verdict: 'LIKELY_SAFE',
        confidence: 90,
        scamType: 'None detected',
        redFlags: [],
        whatToDoNow: [],
        whatNotToDo: [],
        explainSimply: 'Looks fine.',
        saySafely: null,
        source: 'ai',
      }),
    };
    const app = createApp({ analysisService: createAnalysisService({ aiAnalyzer }) });
    const res = await request(app).post('/api/analyze').send({ text: 'See you at 5 pm' });
    assert.equal(res.status, 200);
    assert.equal(res.body.source, 'ai');
  });

  it('rejects an empty request', async () => {
    const res = await request(rulesOnlyApp()).post('/api/analyze').send({ text: '   ' });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /Paste a message/);
  });

  it('rejects unknown fields', async () => {
    const res = await request(rulesOnlyApp())
      .post('/api/analyze')
      .send({ text: 'hi', admin: true });
    assert.equal(res.status, 400);
  });

  it('rejects malformed JSON', async () => {
    const res = await request(rulesOnlyApp())
      .post('/api/analyze')
      .set('Content-Type', 'application/json')
      .send('{"text":');
    assert.equal(res.status, 400);
    assert.match(res.body.error, /valid JSON/);
  });

  it('rejects text over the limit with 413', async () => {
    const res = await request(rulesOnlyApp())
      .post('/api/analyze')
      .send({ text: 'a'.repeat(6000) });
    assert.equal(res.status, 413);
  });

  it('returns 503 for a screenshot when AI is not configured', async () => {
    const res = await request(rulesOnlyApp())
      .post('/api/analyze')
      .send({ image: 'data:image/png;base64,iVBORw0KGgo=' });
    assert.equal(res.status, 503);
  });

  it('hides internal errors behind a generic 500', async () => {
    const analysisService = {
      aiEnabled: true,
      analyze: async () => {
        throw new Error('secret internal detail');
      },
    };
    const res = await request(createApp({ analysisService }))
      .post('/api/analyze')
      .send({ text: 'hi' });
    assert.equal(res.status, 500);
    assert.doesNotMatch(JSON.stringify(res.body), /secret internal detail/);
  });
});

describe('POST /api/quick-check', () => {
  it('returns a scam verdict when they threaten arrest', async () => {
    const res = await request(rulesOnlyApp())
      .post('/api/quick-check')
      .send({ answers: { arrestThreat: true, moneyOrOtp: false } });
    assert.equal(res.status, 200);
    assert.equal(res.body.verdict, 'SCAM');
  });

  it('rejects non-boolean answers and unknown questions', async () => {
    const app = rulesOnlyApp();
    assert.equal(
      (
        await request(app)
          .post('/api/quick-check')
          .send({ answers: { arrestThreat: 'yes' } })
      ).status,
      400,
    );
    assert.equal(
      (
        await request(app)
          .post('/api/quick-check')
          .send({ answers: { hacker: true } })
      ).status,
      400,
    );
    assert.equal((await request(app).post('/api/quick-check').send({})).status, 400);
  });
});

describe('rate limiting', () => {
  it('returns 429 after the limit is reached', async () => {
    const app = createApp({
      analysisService: createAnalysisService({ aiAnalyzer: null }),
      rateLimitMax: 2,
    });
    await request(app).get('/api/health');
    await request(app).get('/api/health');
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 429);
    assert.match(res.body.error, /Too many checks/);
  });
});

describe('static file caching', () => {
  it('makes browsers revalidate HTML, JS and CSS so deploys are never stale', async () => {
    const app = rulesOnlyApp();
    for (const path of ['/', '/app.js', '/styles.css']) {
      const res = await request(app).get(path);
      assert.equal(res.status, 200);
      assert.equal(res.headers['cache-control'], 'no-cache', path);
      assert.ok(res.headers.etag, path);
    }
    const icon = await request(app).get('/favicon.svg');
    assert.match(icon.headers['cache-control'], /max-age=86400/);
  });
});
