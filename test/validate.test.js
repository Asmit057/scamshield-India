import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseImage, parseSender, parseText, ValidationError } from '../src/middleware/validate.js';
import { LIMITS } from '../src/config/constants.js';

describe('parseText', () => {
  it('returns an empty string for missing text', () => {
    assert.equal(parseText(undefined), '');
    assert.equal(parseText(null), '');
  });

  it('trims and strips control characters but keeps newlines', () => {
    assert.equal(parseText('  hello\u0000\u0007\nworld  '), 'hello\nworld');
  });

  it('rejects non-string text', () => {
    assert.throws(() => parseText(123), ValidationError);
  });

  it('rejects text over the limit with status 413', () => {
    assert.throws(
      () => parseText('a'.repeat(LIMITS.MAX_TEXT_CHARS + 1)),
      (err) => err instanceof ValidationError && err.status === 413,
    );
  });
});

describe('parseImage', () => {
  const tinyPng = 'data:image/png;base64,iVBORw0KGgo=';

  it('returns null for an empty image', () => {
    assert.equal(parseImage(undefined), null);
    assert.equal(parseImage(''), null);
  });

  it('accepts a PNG data URL and splits mime type and data', () => {
    assert.deepEqual(parseImage(tinyPng), { mimeType: 'image/png', data: 'iVBORw0KGgo=' });
  });

  it('rejects unsupported types such as SVG', () => {
    assert.throws(() => parseImage('data:image/svg+xml;base64,PHN2Zz4='), ValidationError);
  });

  it('rejects strings that are not data URLs', () => {
    assert.throws(() => parseImage('https://example.com/a.png'), ValidationError);
    assert.throws(() => parseImage({}), ValidationError);
  });

  it('rejects images over the size limit with status 413', () => {
    const big = `data:image/jpeg;base64,${'A'.repeat(Math.ceil((LIMITS.MAX_IMAGE_BYTES * 4) / 3) + 8)}`;
    assert.throws(
      () => parseImage(big),
      (err) => err instanceof ValidationError && err.status === 413,
    );
  });
});

describe('parseSender', () => {
  it('accepts phone numbers and SMS headers', () => {
    assert.equal(parseSender(' +91 98765-43210 '), '+91 98765-43210');
    assert.equal(parseSender('VM-SBIBNK-S'), 'VM-SBIBNK-S');
    assert.equal(parseSender(undefined), '');
  });

  it('rejects markup, symbols, long values and non-strings', () => {
    assert.throws(() => parseSender('<script>'), ValidationError);
    assert.throws(() => parseSender('x'.repeat(41)), ValidationError);
    assert.throws(() => parseSender(42), ValidationError);
  });
});
