import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import request from 'supertest';
import vercelHandler from '../api/index.js';
import { createApp } from '../src/app.js';
import { createAnalysisService } from '../src/services/analysis.js';

const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));

describe('Vercel deployment', () => {
  it('exports the Express app as the serverless handler', async () => {
    assert.equal(typeof vercelHandler, 'function');
    const res = await request(vercelHandler).get('/api/health').expect(200);
    assert.equal(res.body.status, 'ok');
  });

  it('serves the page from public/ and sends every other path to the function', () => {
    assert.equal(config.outputDirectory, 'public');
    assert.deepEqual(config.rewrites, [{ source: '/(.*)', destination: '/api' }]);
    assert.ok(config.functions['api/index.js'].maxDuration >= 30, 'room for AI + backup models');
  });

  it('gives CDN-served files the same Content-Security-Policy as the Express app', async () => {
    const res = await request(
      createApp({ analysisService: createAnalysisService({ aiAnalyzer: null }) }),
    ).get('/');
    const cdnHeaders = config.headers.find((rule) => rule.source === '/(.*)').headers;
    const cdnCsp = cdnHeaders.find((h) => h.key === 'Content-Security-Policy').value;
    assert.equal(cdnCsp, res.headers['content-security-policy']);
  });
});
