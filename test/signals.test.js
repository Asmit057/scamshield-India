import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractLinks,
  inspectHost,
  inspectLinks,
  inspectSender,
  isOfficialHost,
} from '../src/services/signals.js';
import { detectLanguage, SPEECH_CODES } from '../src/config/languages.js';
import { analyzeWithRules } from '../src/services/rules.js';
import { VERDICT } from '../src/config/constants.js';

describe('extractLinks', () => {
  it('finds links with and without a scheme and removes duplicates', () => {
    const links = extractLinks(
      'Go to https://sbi-kyc.xyz/login, or www.sbi-kyc.xyz or sbi-kyc-update.in now.',
    );
    assert.deepEqual(
      links.map((l) => l.host),
      ['sbi-kyc.xyz', 'www.sbi-kyc.xyz', 'sbi-kyc-update.in'],
    );
  });

  it('ignores ordinary text and non-strings', () => {
    assert.deepEqual(extractLinks('Pay Rs.500 to Mr.Sharma today'), []);
    assert.deepEqual(extractLinks(undefined), []);
  });
});

describe('inspectHost', () => {
  it('trusts official domains, their subdomains and .gov.in', () => {
    assert.equal(isOfficialHost('onlinesbi.sbi'), true);
    assert.equal(isOfficialHost('www.hdfcbank.com'), true);
    assert.equal(isOfficialHost('services.india.gov.in'), true);
    assert.equal(inspectHost('www.irctc.co.in').status, 'official');
  });

  it('flags a brand name inside an unofficial domain as fake', () => {
    const result = inspectHost('sbi-kyc-update.in');
    assert.equal(result.status, 'fake');
    assert.match(result.reasons[0], /sbi/);
  });

  it('does not treat a domain that only ends like an official one as official', () => {
    assert.equal(isOfficialHost('fakehdfcbank.com'), false);
    assert.equal(inspectHost('fakehdfcbank.com').status, 'fake');
  });

  it('marks shorteners, risky endings, raw IPs and punycode as risky', () => {
    assert.equal(inspectHost('bit.ly').status, 'risky');
    assert.equal(inspectHost('prize-claim.top').status, 'risky');
    assert.equal(inspectHost('192.168.10.5').status, 'risky');
    assert.equal(inspectHost('xn--pple-43d.com').status, 'risky');
  });

  it('marks unknown websites as unknown with no score', () => {
    assert.deepEqual(inspectHost('example.com').weight, 0);
    assert.equal(inspectHost('example.com').status, 'unknown');
  });
});

describe('inspectLinks', () => {
  it('reports allOfficial only when every link is official', () => {
    assert.equal(inspectLinks('Visit https://www.onlinesbi.sbi').allOfficial, true);
    assert.equal(inspectLinks('Visit https://www.onlinesbi.sbi or bit.ly/x').allOfficial, false);
    assert.equal(inspectLinks('no links').allOfficial, false);
  });

  it('turns fake links into phishing red flags', () => {
    const { flags } = inspectLinks('Update KYC at http://hdfc-netbanking-secure.xyz');
    assert.equal(flags[0].type, 'phishing');
    assert.ok(flags[0].weight >= 6);
  });
});

describe('inspectSender', () => {
  const bankText = 'Your SBI account KYC is pending.';

  it('returns null when no sender is given', () => {
    assert.equal(inspectSender('', bankText), null);
    assert.equal(inspectSender(undefined), null);
  });

  it('recognises registered DLT SMS headers', () => {
    assert.equal(inspectSender('VM-SBIBNK-S', bankText).kind, 'registered');
    assert.equal(inspectSender('AX-HDFCBK', bankText).flags.length, 0);
  });

  it('flags a personal mobile that claims to be a bank', () => {
    const result = inspectSender('+91 98765 43210', bankText);
    assert.equal(result.kind, 'personal-mobile');
    assert.equal(result.flags[0].weight, 5);
  });

  it('does not flag a personal mobile for a personal message', () => {
    assert.equal(inspectSender('9876543210', 'See you at lunch').flags.length, 0);
  });

  it('flags international numbers', () => {
    const result = inspectSender('+92 300 1234567', 'hello');
    assert.equal(result.kind, 'international');
    assert.equal(result.flags.length, 1);
  });

  it('recognises the 1600 official series and 140 telemarketing series', () => {
    assert.equal(inspectSender('1600123456', bankText).kind, 'official-series');
    assert.equal(inspectSender('1401234567', bankText).kind, 'telemarketing');
  });

  it('reports unknown senders', () => {
    assert.equal(inspectSender('Amit', bankText).kind, 'unknown');
  });
});

describe('detectLanguage', () => {
  const cases = [
    ['Your account is blocked', 'English'],
    ['आप डिजिटल अरेस्ट में हैं', 'Hindi'],
    ['আপনাকে গ্রেপ্তার করা হবে', 'Bengali'],
    ['நீங்கள் கைது செய்யப்படுவீர்கள்', 'Tamil'],
    ['మీరు అరెస్ట్ అవుతారు', 'Telugu'],
    ['ನಿಮ್ಮ ಖಾತೆ ಬ್ಲಾಕ್ ಆಗಿದೆ', 'Kannada'],
    ['നിങ്ങളെ അറസ്റ്റ് ചെയ്യും', 'Malayalam'],
    ['તમારી ધરપકડ થશે', 'Gujarati'],
    ['ਤੁਹਾਨੂੰ ਗ੍ਰਿਫ਼ਤਾਰ ਕੀਤਾ ਜਾਵੇਗਾ', 'Punjabi'],
    ['aapka account band ho jayega, turant otp bhejo', 'Hinglish'],
  ];
  for (const [text, language] of cases) {
    it(`detects ${language}`, () => {
      const result = detectLanguage(text);
      assert.equal(result.language, language);
      assert.equal(result.speechLang, SPEECH_CODES[language]);
    });
  }

  it('has a speech code for all 22 scheduled languages plus English and Hinglish', () => {
    assert.equal(Object.keys(SPEECH_CODES).length, 24);
  });
});

describe('multilingual rule detection', () => {
  const scams = {
    Hindi: 'मैं मुंबई पुलिस से बोल रहा हूँ। आप डिजिटल अरेस्ट में हैं। किसी को मत बताना और तुरंत पैसे भेजो।',
    Hinglish:
      'Main CBI se bol raha hoon. Aap giraftar honge. Kisi ko mat batana, turant OTP bhejo.',
    Tamil: 'நான் சிபிஐ அதிகாரி. நீங்கள் கைது செய்யப்படுவீர்கள். யாரிடமும் சொல்லாதீர்கள். உடனடியாக பணம் அனுப்புங்கள்.',
    Bengali: 'আপনাকে গ্রেপ্তার করা হবে। কাউকে বলবেন না। এখনই টাকা পাঠান।',
    Telugu: 'మీరు అరెస్ట్ అవుతారు. ఎవరికీ చెప్పకండి. వెంటనే డబ్బు పంపండి.',
  };

  for (const [language, text] of Object.entries(scams)) {
    it(`flags a ${language} digital-arrest scam`, () => {
      const result = analyzeWithRules(text);
      assert.equal(result.verdict, VERDICT.SCAM, JSON.stringify(result.redFlags));
      assert.ok(result.scamType.startsWith('Digital arrest'), result.scamType);
    });
  }

  it('marks an ordinary Hindi message as likely safe', () => {
    const result = analyzeWithRules('कल शाम को खाने पर मिलते हैं। माँ को मेरा प्रणाम कहना।');
    assert.equal(result.verdict, VERDICT.LIKELY_SAFE);
    assert.equal(result.detectedLanguage, 'Hindi');
  });

  it('flags a Hinglish OTP request as a bank scam', () => {
    const result = analyzeWithRules('Sir aapka account band ho jayega, otp bhejo jaldi');
    assert.equal(result.verdict, VERDICT.SCAM);
    assert.ok(result.scamType.startsWith('Bank'), result.scamType);
  });
});

describe('analyzeWithRules with evidence', () => {
  it('catches a short phishing SMS by its fake link alone', () => {
    const result = analyzeWithRules('Dear user, update now: http://sbi-rewards-points.top');
    assert.equal(result.verdict, VERDICT.SCAM);
    assert.equal(result.scamType, 'Fake website / phishing link');
    assert.equal(result.links[0].status, 'fake');
  });

  it('does not penalise a message whose only link is official', () => {
    const result = analyzeWithRules('Your ticket is booked. Details at https://www.irctc.co.in');
    assert.equal(result.verdict, VERDICT.LIKELY_SAFE);
    assert.deepEqual(result.redFlags, []);
    assert.equal(result.links[0].status, 'official');
  });

  it('uses the sender to catch a bank message from a personal number', () => {
    const text = 'SBI: your KYC is pending, please update.';
    assert.equal(analyzeWithRules(text).verdict, VERDICT.SUSPICIOUS);
    const withSender = analyzeWithRules(text, { sender: '9876543210' });
    assert.equal(withSender.verdict, VERDICT.SCAM);
    assert.equal(withSender.senderCheck.kind, 'personal-mobile');
  });
});
