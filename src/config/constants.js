/**
 * Single source of truth for verdicts, limits, helplines and the safety facts
 * shown to users and given to the AI model.
 */

/** Possible verdicts, ordered from most to least dangerous. */
export const VERDICT = Object.freeze({
  SCAM: 'SCAM',
  SUSPICIOUS: 'SUSPICIOUS',
  LIKELY_SAFE: 'LIKELY_SAFE',
});

/** Input limits enforced by the validation middleware. */
export const LIMITS = Object.freeze({
  MAX_TEXT_CHARS: 5000,
  MAX_IMAGE_BYTES: 2 * 1024 * 1024,
  JSON_BODY_LIMIT: '3mb',
  RATE_LIMIT_WINDOW_MS: 60 * 1000,
  RATE_LIMIT_MAX: 30,
  AI_TIMEOUT_MS: 15000,
});

/**
 * The three stages of a scam, from the organisers' "scam cycle":
 * contact (approach), pressure (hook) and the ask for money or details.
 */
export const SCAM_STAGE = Object.freeze({
  NONE: 'NONE',
  APPROACH: 'APPROACH',
  HOOK: 'HOOK',
  PAYMENT: 'PAYMENT',
});

/** Allowed answers to follow-up questions. */
export const FOLLOW_UP_ANSWERS = Object.freeze(['yes', 'no', 'unsure']);

/** Image types accepted for screenshot analysis. */
export const ALLOWED_IMAGE_TYPES = Object.freeze(['image/png', 'image/jpeg', 'image/webp']);

/** Official Indian help channels. */
export const HELPLINES = Object.freeze([
  Object.freeze({
    id: 'call1930',
    label: 'Call 1930 — National Cyber Crime Helpline',
    href: 'tel:1930',
  }),
  Object.freeze({
    id: 'cybercrime',
    label: 'Report online at cybercrime.gov.in',
    href: 'https://cybercrime.gov.in/',
  }),
  Object.freeze({
    id: 'chakshu',
    label: 'Report a fraud call or SMS on Sanchar Saathi (Chakshu)',
    href: 'https://sancharsaathi.gov.in/sfc/',
  }),
]);

/** Facts every user should know. Also included in the AI system prompt. */
export const SAFETY_FACTS = Object.freeze([
  '"Digital arrest" does not exist in Indian law. Police, CBI, ED or customs never arrest or question anyone over a video call.',
  'Banks and RBI never ask for your OTP, PIN, CVV or password, and never ask you to install AnyDesk, TeamViewer or any screen-share app.',
  'No courier company asks you to pay money to release a parcel that "contains drugs" or illegal items.',
  'Real jobs never ask for a registration, training or deposit fee.',
  'No real investment guarantees doubled money or fixed high daily returns.',
  'If a family member calls asking for urgent money, hang up and call them back on the number you already have — voices can be cloned with AI.',
  'If you already sent money, call 1930 immediately. The first hours matter most.',
]);

/** The script the user can read out to end a pressure call safely. */
export const SAFE_REPLY_SCRIPT =
  'I will not share any details on this call. I will call back on the official number myself.';
