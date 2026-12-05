/**
 * Hard evidence checks that don't depend on wording: who sent the message
 * (Indian SMS sender IDs and phone-number series) and where its links really go.
 */

/** Official domains. A brand name in any other domain is treated as a lookalike. */
const OFFICIAL_DOMAINS = Object.freeze([
  'sbi.co.in',
  'onlinesbi.sbi',
  'sbi.bank.in',
  'hdfcbank.com',
  'icicibank.com',
  'axisbank.com',
  'kotak.com',
  'pnbindia.in',
  'bankofbaroda.in',
  'canarabank.com',
  'unionbankofindia.co.in',
  'rbi.org.in',
  'npci.org.in',
  'paytm.com',
  'phonepe.com',
  'pay.google.com',
  'amazon.in',
  'amazon.com',
  'sbicard.com',
  'sbilife.co.in',
  'sbimf.com',
  'hdfclife.com',
  'icicidirect.com',
  'iciciprulife.com',
  'kotaksecurities.com',
  'flipkart.com',
  'irctc.co.in',
  'indiapost.gov.in',
  'uidai.gov.in',
  'incometax.gov.in',
  'cybercrime.gov.in',
  'sancharsaathi.gov.in',
  'bluedart.com',
  'dhl.com',
  'fedex.com',
]);

/** Government domains are official by suffix. */
const OFFICIAL_SUFFIXES = Object.freeze(['.gov.in', '.nic.in', '.bank.in']);

/** Brand words scammers put inside fake domains. */
const BRAND_WORDS = Object.freeze([
  'sbi',
  'hdfc',
  'icici',
  'axis',
  'kotak',
  'pnb',
  'baroda',
  'canara',
  'rbi',
  'npci',
  'paytm',
  'phonepe',
  'gpay',
  'amazon',
  'flipkart',
  'irctc',
  'indiapost',
  'uidai',
  'aadhaar',
  'aadhar',
  'incometax',
  'kyc',
  'customs',
  'fedex',
  'bluedart',
  'electricity',
]);

const SHORTENERS = Object.freeze([
  'bit.ly',
  'tinyurl.com',
  't.ly',
  'cutt.ly',
  'is.gd',
  'rb.gy',
  'shorturl.at',
  'tiny.cc',
  'goo.su',
  's.id',
]);

const RISKY_TLDS = Object.freeze([
  'xyz',
  'top',
  'click',
  'link',
  'live',
  'online',
  'site',
  'shop',
  'vip',
  'icu',
  'buzz',
  'cc',
  'ru',
  'cn',
  'tk',
  'rest',
  'cfd',
  'sbs',
]);

/** Matches URLs with a scheme, www. links and bare domains with common endings. */
const URL_PATTERN =
  /\b(?:https?:\/\/[^\s<>"']+|www\.[^\s<>"']+|(?:[a-z0-9-]+\.)+(?:com|in|net|org|co|info|io|me|app|xyz|top|click|link|live|online|site|shop|vip|icu|buzz|cc|ru|cn|tk|rest|cfd|sbs|ly|gd|at|id|sbi)(?:\/[^\s<>"']*)?)/gi;

const MAX_LINKS = 5;

/**
 * Finds the hostnames of every link in a message.
 * @param {string} text
 * @returns {{url: string, host: string}[]}
 */
export function extractLinks(text) {
  if (typeof text !== 'string') return [];
  const seen = new Set();
  const links = [];
  for (const raw of text.match(URL_PATTERN) ?? []) {
    const url = raw.replace(/[).,;!?]+$/, '');
    try {
      const host = new URL(
        /^https?:\/\//i.test(url) ? url : `http://${url}`,
      ).hostname.toLowerCase();
      if (!seen.has(host)) {
        seen.add(host);
        links.push({ url, host });
      }
    } catch {
      /* not a valid URL: ignore */
    }
    if (links.length >= MAX_LINKS) break;
  }
  return links;
}

/**
 * @param {string} host
 * @returns {boolean} True for an official domain or one of its subdomains.
 */
export function isOfficialHost(host) {
  return (
    OFFICIAL_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`)) ||
    OFFICIAL_SUFFIXES.some((suffix) => host.endsWith(suffix))
  );
}

/**
 * Checks one hostname for phishing signs.
 * @param {string} host
 * @returns {{status: 'official'|'fake'|'risky'|'unknown', reasons: string[], weight: number}}
 */
export function inspectHost(host) {
  if (isOfficialHost(host)) return { status: 'official', reasons: ['Official website'], weight: 0 };

  const reasons = [];
  let weight = 0;
  const brand = BRAND_WORDS.find((word) => host.includes(word));
  if (brand) {
    reasons.push(`Pretends to be "${brand}" but is not the official website`);
    weight += 6;
  }
  if (host.startsWith('xn--') || host.includes('.xn--')) {
    reasons.push('Uses look-alike letters to copy a real website');
    weight += 4;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    reasons.push('Uses a raw number address instead of a website name');
    weight += 3;
  }
  if (SHORTENERS.includes(host)) {
    reasons.push('Short link that hides the real website');
    weight += 2;
  }
  if (RISKY_TLDS.includes(host.split('.').pop())) {
    reasons.push('Cheap web address ending often used by scammers');
    weight += 2;
  }
  if (weight >= 6) return { status: 'fake', reasons, weight };
  if (weight > 0) return { status: 'risky', reasons, weight };
  return {
    status: 'unknown',
    reasons: ['Not a website we know. Do not enter any details.'],
    weight: 0,
  };
}

/**
 * Inspects all links in a message.
 * @param {string} text
 * @returns {{links: object[], flags: object[], allOfficial: boolean}}
 */
export function inspectLinks(text) {
  const links = extractLinks(text).map(({ url, host }) => ({ url, host, ...inspectHost(host) }));
  const flags = links
    .filter(({ weight }) => weight > 0)
    .map(({ host, reasons, weight }) => ({
      type: 'phishing',
      weight,
      flag: `Unsafe link: ${reasons[0]}`,
      quote: host,
    }));
  return {
    links: links.map(({ url, host, status, reasons }) => ({ url, host, status, reasons })),
    flags,
    allOfficial: links.length > 0 && links.every(({ status }) => status === 'official'),
  };
}

/** Words that mean the message claims to come from a bank or official body. */
const CLAIMS_OFFICIAL =
  /\b(bank|sbi|hdfc|icici|axis|kyc|rbi|police|cbi|customs|income tax|uidai|aadhaa?r|electricity|courier|fedex|government|govt)\b|बैंक|पुलिस|बिजली/i;

/**
 * Checks the sender against Indian telecom rules (TRAI / DLT).
 * - Real business SMS use registered headers like "VM-SBIBNK-S".
 * - Banks and government call from the 1600 series; telemarketers from 140.
 * @param {string} sender Phone number or SMS header the user typed.
 * @param {string} text The message, to see if it claims to be official.
 * @returns {{kind: string, note: string, flags: object[]}|null}
 */
export function inspectSender(sender, text = '') {
  if (typeof sender !== 'string' || sender.trim() === '') return null;
  const raw = sender.trim();
  const digits = raw.replace(/[^\d+]/g, '');
  const claimsOfficial = CLAIMS_OFFICIAL.test(text);

  if (/^[A-Z]{2}-[A-Z0-9]{6}(-[PSTGA])?$/i.test(raw)) {
    return {
      kind: 'registered',
      note: 'Registered business SMS sender. Still never share OTPs or click unknown links.',
      flags: [],
    };
  }
  if (/^\+(?!91)\d{6,}/.test(digits)) {
    return {
      kind: 'international',
      note: 'International number. Indian banks, police and government do not call from foreign numbers.',
      flags: [{ weight: 4, flag: 'Comes from an international number', quote: raw }],
    };
  }
  const local = digits.replace(/^\+?91/, '').replace(/^0/, '');
  if (/^1600\d{6}$/.test(local)) {
    return {
      kind: 'official-series',
      note: 'The 1600 series is reserved for banks and government in India. Still verify before acting.',
      flags: [],
    };
  }
  if (/^140\d{7}$/.test(local)) {
    return {
      kind: 'telemarketing',
      note: 'The 140 series is for promotional calls. Banks and police do not use it for urgent matters.',
      flags: [{ weight: 1, flag: 'Promotional (140 series) caller', quote: raw }],
    };
  }
  if (/^[6-9]\d{9}$/.test(local)) {
    return {
      kind: 'personal-mobile',
      note: claimsOfficial
        ? 'A personal mobile number pretending to be official. Real banks and police use registered numbers.'
        : 'A personal mobile number. Make sure you know this person.',
      flags: claimsOfficial
        ? [
            {
              type: 'bankKyc',
              weight: 5,
              flag: 'Claims to be a bank or official body but uses a personal mobile number',
              quote: raw,
            },
          ]
        : [],
    };
  }
  return { kind: 'unknown', note: 'We could not recognise this sender.', flags: [] };
}
