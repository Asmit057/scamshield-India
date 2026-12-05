/**
 * Deterministic scam detector. It needs no network, answers instantly, powers
 * the "I'm on a call right now" mode and is the fallback when the AI is unavailable.
 */
import { VERDICT, SAFE_REPLY_SCRIPT, SCAM_STAGE } from '../config/constants.js';
import { MULTILINGUAL_FLAGS, detectLanguage } from '../config/languages.js';
import { inspectLinks, inspectSender } from './signals.js';

/** Score at or above which a message is treated as a scam. */
const SCAM_THRESHOLD = 6;
/** Score at or above which a message is treated as suspicious. */
const SUSPICIOUS_THRESHOLD = 3;
const MAX_QUOTE_LENGTH = 80;
const LINK_FLAG = 'Contains a link — do not open links from unknown senders';

/**
 * Red-flag patterns. `type` links a flag to a scam category; flags without a
 * type are generic pressure signals that raise the score but never name the scam.
 */
const RED_FLAGS = Object.freeze([
  {
    type: 'digitalArrest',
    weight: 6,
    flag: 'Mentions "digital arrest", which does not exist in Indian law',
    pattern: /digital(ly)?\s*arrest/i,
  },
  {
    type: 'digitalArrest',
    weight: 3,
    flag: 'Threatens arrest, a warrant or a criminal case',
    pattern:
      /\b(arrest(ed)?|warrant|fir\b|money laundering|case (has been |is )?(registered|filed)|legal action)/i,
  },
  {
    type: 'digitalArrest',
    weight: 2,
    flag: 'Claims to be police, CBI, ED, customs or another authority',
    pattern:
      /\b(cbi|police|enforcement directorate|\bed\b officer|narcotics|ncb|customs|cyber ?(cell|crime)|crime branch|trai|rbi officer|income tax officer)\b/i,
  },
  {
    type: 'digitalArrest',
    weight: 3,
    flag: 'Asks you to stay on a video call or keep it secret',
    pattern:
      /(stay|remain|be) on (the )?(video )?call|do not (disconnect|cut)|don'?t (tell|inform)|keep (this|it) (secret|confidential)|tell no ?one/i,
  },
  {
    type: 'bankKyc',
    weight: 5,
    flag: 'Asks for your OTP, PIN, CVV or password',
    // The lookbehind ignores genuine bank warnings such as "never share your OTP".
    pattern:
      /(?<!\b(not|never|don'?t|do not)\s)\b(share|send|tell|give|provide|enter|read out)\b.{0,30}\b(otp|pin|cvv|password|passcode)\b/i,
  },
  {
    type: 'bankKyc',
    weight: 3,
    flag: 'Says your KYC, PAN, Aadhaar or account will be blocked',
    pattern:
      /((kyc|pan|aadhaa?r).{0,40}(update|expir|block|suspend|verify|pending))|(account|card|sim).{0,20}(will be |is |has been )?(blocked|suspended|frozen|deactivated|closed)/i,
  },
  {
    type: 'remoteAccess',
    weight: 6,
    flag: 'Asks you to install a screen-share or remote-access app',
    pattern: /\b(anydesk|any desk|teamviewer|quick ?support|rustdesk|screen ?shar(e|ing))\b/i,
  },
  {
    type: 'remoteAccess',
    weight: 4,
    flag: 'Asks you to install an APK file',
    pattern: /\.apk\b/i,
  },
  {
    type: 'courier',
    weight: 4,
    flag: 'Says a parcel in your name has drugs or illegal items',
    pattern:
      /(parcel|package|courier|shipment|fedex|dhl).{0,80}(drugs|illegal|seized|contraband|passports|customs)/i,
  },
  {
    type: 'job',
    weight: 4,
    flag: 'Asks for a fee to get a job or task',
    pattern: /(registration|joining|training|security|processing) (fee|deposit|charges?)/i,
  },
  {
    type: 'job',
    weight: 2,
    flag: 'Offers easy money for simple online tasks',
    pattern:
      /(work from home|part[- ]time|like (videos|youtube)|rate (hotels|products)|daily (income|earning)|earn .{0,20}(per day|daily|from home))/i,
  },
  {
    type: 'investment',
    weight: 4,
    flag: 'Promises guaranteed or very high returns',
    pattern:
      /(double (your )?money|guaranteed (returns?|profits?)|\d+\s?% (daily|weekly|per day) (returns?|profits?))/i,
  },
  {
    type: 'investment',
    weight: 2,
    flag: 'Invites you to a trading or crypto tips group',
    pattern:
      /((crypto|stock|share|trading) (tips|group|signals)|ipo allotment|vip (group|channel))/i,
  },
  {
    type: 'lottery',
    weight: 4,
    flag: 'Says you won a prize or lottery you never entered',
    pattern: /(you (have )?won|winner|lottery|lucky draw|kbc|cash prize|gift voucher)/i,
  },
  {
    type: 'familyEmergency',
    weight: 3,
    flag: 'Describes a family emergency and asks for money fast',
    pattern:
      /(accident|hospital|in trouble|police station|emergency).{0,80}(send|transfer|need) .{0,20}(money|rs|₹|amount)/i,
  },
  {
    weight: 2,
    flag: 'Creates urgency or gives a deadline',
    pattern:
      /(urgent(ly)?|immediately|within \d+ ?(min|minutes|hours|hrs)|today itself|right now|last (chance|warning)|or else|failing which)/i,
  },
  {
    type: 'utility',
    weight: 4,
    flag: 'Threatens to cut your electricity, gas or SIM',
    pattern:
      /(electricity|power|light|gas|connection|sim|mobile number).{0,40}(will be |is being |to be )?(disconnect|cut|deactivat|block)/i,
  },
  {
    type: 'utility',
    weight: 2,
    flag: 'Asks you to call a personal mobile number',
    pattern: /(call|contact|whatsapp)\b.{0,40}\b[6-9]\d{9}\b/i,
  },
  {
    weight: 2,
    flag: 'Asks you to pay or transfer money',
    pattern: /(pay|transfer|send|deposit)\b.{0,30}(₹|rs\.?|inr|money|amount|fees?|upi)/i,
  },
  {
    weight: 1,
    flag: LINK_FLAG,
    pattern: /(https?:\/\/|www\.)\S+|\b(bit\.ly|tinyurl\.com)\/\S+/i,
  },
]);

/** English and Indian-language patterns, checked together. */
const ALL_FLAGS = Object.freeze([...RED_FLAGS, ...MULTILINGUAL_FLAGS]);

/** Human labels and specific advice for each scam category. */
const SCAM_TYPES = Object.freeze({
  digitalArrest: {
    label: 'Digital arrest / fake police or CBI',
    doNow: [
      'Hang up the call now. Real police never arrest anyone on a video call.',
      'Do not transfer any money to "verify" or "clear" your name.',
      'Tell a family member what happened.',
      'Report the number on Sanchar Saathi (Chakshu) or call 1930.',
    ],
  },
  bankKyc: {
    label: 'Bank / KYC impersonation',
    doNow: [
      'Do not share any OTP, PIN, CVV or password.',
      'Call your bank on the number printed on your card or passbook.',
      'If you shared details, call your bank to block the card, then call 1930.',
    ],
  },
  remoteAccess: {
    label: 'Remote-access / fake app scam',
    doNow: [
      'Do not install the app. If you did, uninstall it and switch off mobile data.',
      'Call your bank to block online banking, then call 1930.',
    ],
  },
  courier: {
    label: 'Courier / parcel scam',
    doNow: [
      'Hang up. Courier companies never ask you to pay to clear a parcel with "drugs".',
      'Do not share Aadhaar or bank details.',
      'Report the number on Sanchar Saathi (Chakshu).',
    ],
  },
  job: {
    label: 'Fake job / task scam',
    doNow: [
      'Do not pay any fee. Real employers never charge to hire you.',
      'Leave the WhatsApp or Telegram group and block the sender.',
    ],
  },
  investment: {
    label: 'Investment / trading scam',
    doNow: [
      'Do not invest. Guaranteed high returns are always a lie.',
      'Check if the company is registered on the SEBI website before any investment.',
    ],
  },
  phishing: {
    label: 'Fake website / phishing link',
    doNow: [
      'Do not open the link. If you opened it, do not type any details.',
      'Open your bank or company app yourself instead of using links in messages.',
      'If you entered card or bank details, call your bank to block them, then call 1930.',
    ],
  },
  utility: {
    label: 'Electricity / utility bill scam',
    doNow: [
      'Do not call the number in the message. Officials do not text personal mobile numbers.',
      'Check your bill on the official app or website of your electricity or gas provider.',
      'Report the message on Sanchar Saathi (Chakshu).',
    ],
  },
  lottery: {
    label: 'Lottery / prize scam',
    doNow: [
      'Ignore it. You cannot win a contest you never entered.',
      'Never pay "tax" or "fees" to receive a prize.',
    ],
  },
  familyEmergency: {
    label: 'Family emergency / cloned voice scam',
    doNow: [
      'Hang up and call your family member on the number you already have.',
      'Ask a question only the real person would know.',
    ],
  },
});

const GENERIC_DO_NOW = Object.freeze([
  'Do not reply, click links or send money yet.',
  'Contact the person or company on an official number you already know.',
  'Ask a family member or friend before you act.',
]);

const WHAT_NOT_TO_DO = Object.freeze([
  'Do not share OTP, PIN, CVV, passwords or Aadhaar details.',
  'Do not install apps or open links sent by strangers.',
  'Do not stay on a call because someone tells you to.',
]);

/**
 * Shortens a matched snippet so it can be shown as evidence.
 * @param {string} text
 * @returns {string}
 */
function toQuote(text) {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > MAX_QUOTE_LENGTH ? `${clean.slice(0, MAX_QUOTE_LENGTH - 1)}…` : clean;
}

/**
 * Finds every red flag in a message.
 * @param {string} text Message to inspect.
 * @returns {{flag: string, quote: string, weight: number, type?: string}[]}
 */
export function detectRedFlags(text) {
  if (typeof text !== 'string' || text.trim() === '') return [];
  return ALL_FLAGS.flatMap(({ pattern, flag, weight, type }) => {
    const match = text.match(pattern);
    return match ? [{ flag, quote: toQuote(match[0]), weight, type }] : [];
  });
}

/**
 * Picks the scam category with the highest combined weight.
 * @param {{weight: number, type?: string}[]} flags
 * @returns {string|null} Category key or null when no category matched.
 */
function primaryType(flags) {
  const totals = {};
  for (const { type, weight } of flags) {
    if (type) totals[type] = (totals[type] ?? 0) + weight;
  }
  const ranked = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  return ranked.length > 0 ? ranked[0][0] : null;
}

/**
 * Maps a numeric risk score to a verdict.
 * @param {number} score
 * @returns {string}
 */
export function verdictForScore(score) {
  if (score >= SCAM_THRESHOLD) return VERDICT.SCAM;
  if (score >= SUSPICIOUS_THRESHOLD) return VERDICT.SUSPICIOUS;
  return VERDICT.LIKELY_SAFE;
}

/**
 * Turns a verdict and score into a 0-100 confidence value.
 * @param {string} verdict
 * @param {number} score
 * @returns {number}
 */
function confidenceFor(verdict, score) {
  if (verdict === VERDICT.SCAM) return Math.min(95, 60 + score * 3);
  if (verdict === VERDICT.SUSPICIOUS) return 55 + score * 3;
  return Math.max(50, 75 - score * 10);
}

/**
 * Builds the plain-English explanation for a verdict.
 * @param {string} verdict
 * @param {string} label
 * @returns {string}
 */
function explain(verdict, label) {
  if (verdict === VERDICT.SCAM) {
    return `This looks like a scam (${label}). Stop talking to them and do not send money or share any details.`;
  }
  if (verdict === VERDICT.SUSPICIOUS) {
    return 'Some signs here are common in scams. Check with the real company or person on a number you already know before you do anything.';
  }
  return 'We did not find common scam signs. Still, never share OTPs or send money to someone you have not verified.';
}

/** Red flags that mean the scammer has reached the "ask": money, codes, apps or links. */
const PAYMENT_STAGE_HINT = /OTP|PIN|pay|money|fee|transfer|install|APK|remote|Unsafe link/i;

/**
 * Places a result on the scam cycle: approach, hook (pressure) or payment.
 * @param {string} verdict
 * @param {{flag: string}[]} flags
 * @returns {string} One of SCAM_STAGE.
 */
export function stageFor(verdict, flags) {
  if (verdict === VERDICT.LIKELY_SAFE) return SCAM_STAGE.NONE;
  if (flags.some(({ flag }) => PAYMENT_STAGE_HINT.test(flag))) return SCAM_STAGE.PAYMENT;
  if (flags.length > 0) return SCAM_STAGE.HOOK;
  return SCAM_STAGE.APPROACH;
}

/**
 * Questions that settle an unclear (SUSPICIOUS) rule-based result. Answering
 * "yes" adds the flag; these are used when the AI is not available.
 */
export const FOLLOW_UP_QUESTIONS = Object.freeze([
  {
    question: 'Did they ask for money, an OTP, PIN, card details or to install an app?',
    flag: 'You said they asked for money, an OTP or an app install',
    weight: 6,
  },
  {
    question: 'Did they threaten you with arrest, a fine, or your account or SIM being blocked?',
    flag: 'You said they threatened you',
    weight: 4,
  },
]);

/**
 * Converts "yes" answers to the rule engine's own follow-up questions into flags.
 * @param {{question: string, answer: string}[]} followUp
 * @returns {object[]}
 */
function followUpFlags(followUp) {
  return FOLLOW_UP_QUESTIONS.filter(({ question }) =>
    followUp.some((item) => item.question === question && item.answer === 'yes'),
  ).map(({ flag, weight }) => ({ flag, quote: '', weight }));
}

/**
 * Assembles a complete result in the same shape the AI returns.
 * @param {string} verdict
 * @param {number} score
 * @param {string|null} typeKey
 * @param {{flag: string, quote: string}[]} flags
 * @returns {object}
 */
function buildResult(verdict, score, typeKey, flags) {
  const type = typeKey ? SCAM_TYPES[typeKey] : null;
  const label = type
    ? type.label
    : verdict === VERDICT.LIKELY_SAFE
      ? 'None detected'
      : 'Possible scam';
  return {
    verdict,
    confidence: confidenceFor(verdict, score),
    scamType: label,
    redFlags: flags.map(({ flag, quote }) => ({ flag, quote })),
    whatToDoNow:
      verdict === VERDICT.LIKELY_SAFE
        ? [...GENERIC_DO_NOW.slice(1)]
        : [...(type?.doNow ?? GENERIC_DO_NOW)],
    whatNotToDo: [...WHAT_NOT_TO_DO],
    explainSimply: explain(verdict, label),
    saySafely: verdict === VERDICT.LIKELY_SAFE ? null : SAFE_REPLY_SCRIPT,
    stage: stageFor(verdict, flags),
    followUpQuestions: [],
    source: 'rules',
  };
}

/**
 * Analyses a message with the rule engine: wording in English and Indian
 * languages, link inspection and sender checks.
 * @param {string} text Message, SMS or call description.
 * @param {{sender?: string, followUp?: {question: string, answer: string}[]}} [options]
 *   Sender (phone number or SMS header) and answers to earlier follow-up questions.
 * @returns {object} Analysis result with links, sender check and language.
 */
export function analyzeWithRules(text, { sender, followUp = [] } = {}) {
  const linkReport = inspectLinks(text);
  const senderCheck = inspectSender(sender, text);
  const flags = [
    // A link to an official website is not a warning sign on its own.
    ...detectRedFlags(text).filter(({ flag }) => !(linkReport.allOfficial && flag === LINK_FLAG)),
    ...linkReport.flags,
    ...(senderCheck?.flags ?? []),
    ...followUpFlags(followUp),
  ];
  const score = flags.reduce((sum, { weight }) => sum + weight, 0);
  const verdict = verdictForScore(score);
  const { language, speechLang } = detectLanguage(text);
  return {
    ...buildResult(verdict, score, primaryType(flags), flags),
    links: linkReport.links,
    senderCheck: senderCheck ? { kind: senderCheck.kind, note: senderCheck.note } : null,
    detectedLanguage: language,
    speechLang,
    // Ask once when unsure; never ask again after the user has answered.
    followUpQuestions:
      verdict === VERDICT.SUSPICIOUS && followUp.length === 0
        ? FOLLOW_UP_QUESTIONS.map(({ question }) => question)
        : [],
  };
}

/** Questions asked in "I'm on a call right now" mode. */
export const QUICK_QUESTIONS = Object.freeze([
  {
    id: 'arrestThreat',
    question: 'Are they saying you are under arrest, or will be arrested?',
    flag: 'Threat of arrest on a call',
    weight: 6,
    type: 'digitalArrest',
  },
  {
    id: 'moneyOrOtp',
    question: 'Are they asking for money, an OTP, PIN, UPI approval or to install an app?',
    flag: 'Asking for money, OTP or an app install',
    weight: 6,
    type: 'bankKyc',
  },
  {
    id: 'secrecy',
    question: 'Are they telling you to stay on the call or not to tell anyone?',
    flag: 'Pressure to stay on the call and keep it secret',
    weight: 3,
    type: 'digitalArrest',
  },
  {
    id: 'deadline',
    question: 'Are they rushing you with a deadline, threat or emergency?',
    flag: 'Rushing you with a deadline or emergency',
    weight: 3,
  },
]);

/**
 * Gives an instant verdict from yes/no answers while the user is on a call.
 * @param {Record<string, boolean>} answers Answer per QUICK_QUESTIONS id.
 * @returns {object} Analysis result.
 */
export function quickCheck(answers) {
  const yes = QUICK_QUESTIONS.filter(({ id }) => answers?.[id] === true);
  const flags = yes.map(({ flag, weight, type }) => ({ flag, quote: '', weight, type }));
  const score = flags.reduce((sum, { weight }) => sum + weight, 0);
  const verdict = verdictForScore(score);
  return { ...buildResult(verdict, score, primaryType(flags), flags), source: 'quick-check' };
}
