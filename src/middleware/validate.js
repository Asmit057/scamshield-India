/**
 * Request validators. Each one rejects anything unexpected and stores the clean
 * input on `req.validated` so route handlers never touch raw user input.
 */
import { ALLOWED_IMAGE_TYPES, LIMITS } from '../config/constants.js';
import { QUICK_QUESTIONS } from '../services/rules.js';

const DATA_URL_PATTERN = /^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/]+={0,2})$/;
const QUESTION_IDS = new Set(QUICK_QUESTIONS.map(({ id }) => id));
const MAX_SENDER_CHARS = 40;
const SENDER_PATTERN = /^[\w\s+\-().]*$/;

/** An error that carries the HTTP status the client should receive. */
export class ValidationError extends Error {
  /**
   * @param {string} message Safe, user-facing message.
   * @param {number} [status=400]
   */
  constructor(message, status = 400) {
    super(message);
    this.name = 'ValidationError';
    this.status = status;
  }
}

/**
 * Checks that a value is a plain object and has no keys outside the allowed list.
 * @param {unknown} body
 * @param {string[]} allowedKeys
 */
function assertPlainObject(body, allowedKeys) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
  const unknown = Object.keys(body).filter((key) => !allowedKeys.includes(key));
  if (unknown.length > 0) throw new ValidationError(`Unknown field: ${unknown[0]}.`);
}

/**
 * Validates and normalises the message text.
 * @param {unknown} text
 * @returns {string} Trimmed text, or an empty string when absent.
 */
export function parseText(text) {
  if (text === undefined || text === null) return '';
  if (typeof text !== 'string') throw new ValidationError('Text must be a string.');
  // Strip control characters except tab and newlines.
  // eslint-disable-next-line no-control-regex
  const clean = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (clean.length > LIMITS.MAX_TEXT_CHARS) {
    throw new ValidationError(
      `Text is too long. Keep it under ${LIMITS.MAX_TEXT_CHARS} characters.`,
      413,
    );
  }
  return clean;
}

/**
 * Validates the optional sender (phone number or SMS header such as VM-SBIBNK-S).
 * @param {unknown} sender
 * @returns {string} Trimmed sender, or an empty string when absent.
 */
export function parseSender(sender) {
  if (sender === undefined || sender === null) return '';
  if (typeof sender !== 'string') throw new ValidationError('Sender must be a string.');
  const clean = sender.trim();
  if (clean.length > MAX_SENDER_CHARS || !SENDER_PATTERN.test(clean)) {
    throw new ValidationError('Sender should be a phone number or SMS name like VM-SBIBNK-S.');
  }
  return clean;
}

/**
 * Validates a base64 image data URL.
 * @param {unknown} image
 * @returns {{mimeType: string, data: string}|null}
 */
export function parseImage(image) {
  if (image === undefined || image === null || image === '') return null;
  if (typeof image !== 'string') throw new ValidationError('Image must be a data URL string.');
  const match = image.match(DATA_URL_PATTERN);
  if (!match) throw new ValidationError('Image must be a base64 data URL.');
  const [, mimeType, data] = match;
  if (!ALLOWED_IMAGE_TYPES.includes(mimeType)) {
    throw new ValidationError('Only PNG, JPEG or WebP screenshots are supported.');
  }
  const bytes = Math.floor((data.length * 3) / 4);
  if (bytes > LIMITS.MAX_IMAGE_BYTES) {
    throw new ValidationError('Screenshot is too large. Use an image under 2 MB.', 413);
  }
  return { mimeType, data };
}

/**
 * Express middleware for POST /api/analyze.
 * @type {import('express').RequestHandler}
 */
export function validateAnalyze(req, _res, next) {
  assertPlainObject(req.body, ['text', 'image', 'sender']);
  const text = parseText(req.body.text);
  const sender = parseSender(req.body.sender);
  const image = parseImage(req.body.image);
  if (!text && !image) {
    throw new ValidationError('Paste a message or add a screenshot to check.');
  }
  req.validated = { text, image, sender };
  next();
}

/**
 * Express middleware for POST /api/quick-check.
 * @type {import('express').RequestHandler}
 */
export function validateQuickCheck(req, _res, next) {
  assertPlainObject(req.body, ['answers']);
  const { answers } = req.body;
  assertPlainObject(answers, [...QUESTION_IDS]);
  for (const [id, value] of Object.entries(answers)) {
    if (typeof value !== 'boolean')
      throw new ValidationError(`Answer for ${id} must be true or false.`);
  }
  req.validated = { answers };
  next();
}
