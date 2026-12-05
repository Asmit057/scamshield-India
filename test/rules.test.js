import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeWithRules,
  detectRedFlags,
  quickCheck,
  verdictForScore,
  QUICK_QUESTIONS,
} from '../src/services/rules.js';
import { VERDICT } from '../src/config/constants.js';

const SAMPLES = {
  digitalArrest:
    'This is CBI officer Sharma. A money laundering case is registered on your Aadhaar. You are under digital arrest. Stay on the video call and do not tell anyone.',
  bankKyc:
    'Dear customer your SBI KYC is pending, account will be blocked today. Share the OTP sent to your mobile to verify immediately.',
  remoteAccess: 'Sir please install AnyDesk so our bank team can fix your refund.',
  courier:
    'FedEx: your parcel to Taiwan contains drugs and 5 passports. It is seized by customs. Press 1.',
  job: 'Part-time job! Like YouTube videos and earn 3000 per day. Pay registration fee of Rs 500 to start.',
  investment: 'Join our trading group, guaranteed returns, double your money in 30 days!',
  lottery: 'Congratulations, you have won KBC lottery of 25 lakh. Pay tax of Rs 15000 to claim.',
  familyEmergency:
    'Papa I had an accident, I am at the hospital, please send money urgently to this UPI.',
  utility:
    'Your electricity will be disconnected tonight at 9.30 pm because last month bill was not updated. Please immediately call our officer 9876543210.',
  safe: 'Hi, are we still meeting at 5 pm at the park tomorrow?',
  bankOtpNotice: 'Your OTP for login is 482913. Never share your OTP with anyone. - SBI',
};

describe('detectRedFlags', () => {
  it('returns no flags for empty or non-string input', () => {
    assert.deepEqual(detectRedFlags(''), []);
    assert.deepEqual(detectRedFlags('   '), []);
    assert.deepEqual(detectRedFlags(undefined), []);
    assert.deepEqual(detectRedFlags(42), []);
  });

  it('quotes the matching words as evidence', () => {
    const flags = detectRedFlags(SAMPLES.remoteAccess);
    assert.ok(flags.some((f) => f.quote.toLowerCase().includes('anydesk')));
  });

  it('truncates very long quotes', () => {
    const long = `send money ${'x'.repeat(200)} http://example.com/${'a'.repeat(200)}`;
    for (const { quote } of detectRedFlags(long)) assert.ok(quote.length <= 80);
  });

  it('does not flag a genuine bank OTP notice that says never share', () => {
    const flags = detectRedFlags(SAMPLES.bankOtpNotice);
    assert.ok(!flags.some((f) => f.flag.includes('OTP')));
  });
});

describe('analyzeWithRules', () => {
  const expectations = [
    ['digitalArrest', 'Digital arrest'],
    ['bankKyc', 'Bank / KYC'],
    ['remoteAccess', 'Remote-access'],
    ['courier', 'Courier'],
    ['job', 'Fake job'],
    ['investment', 'Investment'],
    ['lottery', 'Lottery'],
    ['familyEmergency', 'Family emergency'],
    ['utility', 'Electricity'],
  ];

  for (const [key, label] of expectations) {
    it(`flags the ${key} sample as a scam of the right type`, () => {
      const result = analyzeWithRules(SAMPLES[key]);
      assert.equal(result.verdict, VERDICT.SCAM, `${key} => ${JSON.stringify(result.redFlags)}`);
      assert.ok(result.scamType.startsWith(label), result.scamType);
      assert.ok(result.redFlags.length > 0);
      assert.ok(result.whatToDoNow.length > 0);
      assert.ok(result.saySafely);
      assert.equal(result.source, 'rules');
    });
  }

  it('marks an ordinary message as likely safe', () => {
    const result = analyzeWithRules(SAMPLES.safe);
    assert.equal(result.verdict, VERDICT.LIKELY_SAFE);
    assert.equal(result.scamType, 'None detected');
    assert.equal(result.saySafely, null);
    assert.ok(result.confidence >= 50 && result.confidence <= 100);
  });

  it('marks a genuine bank OTP notice as likely safe', () => {
    assert.equal(analyzeWithRules(SAMPLES.bankOtpNotice).verdict, VERDICT.LIKELY_SAFE);
  });

  it('marks a message with only pressure signals as suspicious with generic advice', () => {
    const result = analyzeWithRules('Reply urgently, transfer the amount today itself.');
    assert.equal(result.verdict, VERDICT.SUSPICIOUS);
    assert.equal(result.scamType, 'Possible scam');
    assert.ok(result.whatToDoNow[0].includes('Do not reply'));
  });

  it('never returns confidence above 95 for rule results', () => {
    const everything = Object.values(SAMPLES).join(' ');
    assert.ok(analyzeWithRules(everything).confidence <= 95);
  });

  it('returns fresh arrays so callers cannot mutate shared advice', () => {
    const first = analyzeWithRules(SAMPLES.job);
    first.whatNotToDo.push('mutated');
    assert.ok(!analyzeWithRules(SAMPLES.job).whatNotToDo.includes('mutated'));
  });
});

describe('verdictForScore', () => {
  it('uses the scam and suspicious thresholds', () => {
    assert.equal(verdictForScore(0), VERDICT.LIKELY_SAFE);
    assert.equal(verdictForScore(2), VERDICT.LIKELY_SAFE);
    assert.equal(verdictForScore(3), VERDICT.SUSPICIOUS);
    assert.equal(verdictForScore(5), VERDICT.SUSPICIOUS);
    assert.equal(verdictForScore(6), VERDICT.SCAM);
  });
});

describe('quickCheck', () => {
  it('exposes four questions with unique ids', () => {
    const ids = QUICK_QUESTIONS.map((q) => q.id);
    assert.equal(ids.length, 4);
    assert.equal(new Set(ids).size, 4);
  });

  it('treats an arrest threat alone as a scam', () => {
    const result = quickCheck({ arrestThreat: true });
    assert.equal(result.verdict, VERDICT.SCAM);
    assert.ok(result.scamType.startsWith('Digital arrest'));
    assert.equal(result.source, 'quick-check');
  });

  it('treats a request for money or OTP alone as a scam', () => {
    assert.equal(quickCheck({ moneyOrOtp: true }).verdict, VERDICT.SCAM);
  });

  it('treats secrecy plus a deadline as a scam', () => {
    assert.equal(quickCheck({ secrecy: true, deadline: true }).verdict, VERDICT.SCAM);
  });

  it('treats one pressure signal as suspicious', () => {
    assert.equal(quickCheck({ deadline: true }).verdict, VERDICT.SUSPICIOUS);
  });

  it('treats all "no" answers as likely safe', () => {
    const result = quickCheck({ arrestThreat: false, moneyOrOtp: false });
    assert.equal(result.verdict, VERDICT.LIKELY_SAFE);
    assert.deepEqual(result.redFlags, []);
  });

  it('ignores missing answers and non-boolean values', () => {
    assert.equal(quickCheck(undefined).verdict, VERDICT.LIKELY_SAFE);
    assert.equal(quickCheck({ arrestThreat: 'yes' }).verdict, VERDICT.LIKELY_SAFE);
  });
});
