/**
 * Indian-language support: script detection, speech codes and scam phrases in
 * native scripts and romanised Hindi (Hinglish). The UI stays in English; these
 * let users check messages written in their own language.
 */

/** BCP-47 speech codes for the 22 scheduled languages of India, plus English. */
export const SPEECH_CODES = Object.freeze({
  English: 'en-IN',
  Assamese: 'as-IN',
  Bengali: 'bn-IN',
  Bodo: 'brx-IN',
  Dogri: 'doi-IN',
  Gujarati: 'gu-IN',
  Hindi: 'hi-IN',
  Hinglish: 'hi-IN',
  Kannada: 'kn-IN',
  Kashmiri: 'ks-IN',
  Konkani: 'kok-IN',
  Maithili: 'mai-IN',
  Malayalam: 'ml-IN',
  Manipuri: 'mni-IN',
  Marathi: 'mr-IN',
  Nepali: 'ne-IN',
  Odia: 'or-IN',
  Punjabi: 'pa-IN',
  Sanskrit: 'sa-IN',
  Santali: 'sat-IN',
  Sindhi: 'sd-IN',
  Tamil: 'ta-IN',
  Telugu: 'te-IN',
  Urdu: 'ur-IN',
});

/** Unicode script ranges mapped to the most common language written in each. */
const SCRIPTS = Object.freeze([
  { language: 'Hindi', pattern: /[ऀ-ॿ]/gu },
  { language: 'Bengali', pattern: /[ঀ-৿]/gu },
  { language: 'Punjabi', pattern: /[਀-੿]/gu },
  { language: 'Gujarati', pattern: /[઀-૿]/gu },
  { language: 'Odia', pattern: /[଀-୿]/gu },
  { language: 'Tamil', pattern: /[஀-௿]/gu },
  { language: 'Telugu', pattern: /[ఀ-౿]/gu },
  { language: 'Kannada', pattern: /[ಀ-೿]/gu },
  { language: 'Malayalam', pattern: /[ഀ-ൿ]/gu },
  { language: 'Urdu', pattern: /[؀-ۿ]/gu },
  { language: 'Santali', pattern: /[᱐-᱿]/gu },
  { language: 'Manipuri', pattern: /[ꯀ-꯿]/gu },
]);

/** Common romanised Hindi words; two or more hits mean the message is Hinglish. */
const HINGLISH_WORDS =
  /\b(aap|aapka|aapke|hai|hain|nahi|nahin|karo|kijiye|bhejo|turant|jaldi|abhi|paise|kya|mat|kisi|ko|ho|gaya|jayega)\b/gi;

/**
 * Guesses the language of a message from its script (or Hinglish words).
 * Devanagari is reported as Hindi; Gemini refines Marathi, Nepali and others.
 * @param {string} text
 * @returns {{language: string, speechLang: string}}
 */
export function detectLanguage(text) {
  const source = typeof text === 'string' ? text : '';
  let best = { language: 'English', count: 0 };
  for (const { language, pattern } of SCRIPTS) {
    const count = source.match(pattern)?.length ?? 0;
    if (count > best.count) best = { language, count };
  }
  if (best.count === 0 && (source.match(HINGLISH_WORDS)?.length ?? 0) >= 2) {
    best = { language: 'Hinglish', count: 1 };
  }
  return { language: best.language, speechLang: SPEECH_CODES[best.language] };
}

/**
 * Scam phrases in Indian languages. Same shape as the English red flags in
 * rules.js. Native scripts don't use \b word boundaries, so patterns match substrings.
 */
export const MULTILINGUAL_FLAGS = Object.freeze([
  {
    type: 'digitalArrest',
    weight: 6,
    flag: 'Mentions "digital arrest" (in an Indian language), which does not exist in law',
    pattern:
      /डिजिटल\s*(अरेस्ट|गिरफ्तार|गिरफ़्तार|अटक)|ডিজিটাল\s*(অ্যারেস্ট|গ্রেপ্তার)|டிஜிட்டல்\s*அரெஸ்ட்|డిజిటల్\s*అరెస్ట్|ಡಿಜಿಟಲ್\s*ಅರೆಸ್ಟ್|ഡിജിറ്റൽ\s*അറസ്റ്റ്|ડિજિટલ\s*અરેસ્ટ|ਡਿਜੀਟਲ\s*ਅਰੈਸਟ|ଡିଜିଟାଲ\s*ଆରେଷ୍ଟ/u,
  },
  {
    type: 'digitalArrest',
    weight: 3,
    flag: 'Threatens arrest (in an Indian language)',
    pattern:
      /गिरफ्तार|गिरफ़्तार|अरेस्ट|अटक\s*(होईल|केली|करू|वॉरंट)|গ্রেপ্তার|গ্রেফতার|கைது|అరెస్ట్|అరెస్టు|ಬಂಧನ|ಬಂಧಿಸ|അറസ്റ്റ്|ધરપકડ|ਗ੍ਰਿਫ਼ਤਾਰ|ਗ੍ਰਿਫਤਾਰ|ଗିରଫ|گرفتار|\b(giraftar|girftar|arrest ho jaoge|arrest kar)/iu,
  },
  {
    type: 'digitalArrest',
    weight: 2,
    flag: 'Claims to be police or CBI (in an Indian language)',
    pattern:
      /पुलिस|पोलीस|सीबीआई|পুলিশ|காவல்|போலீஸ்|పోలీస్|పోలీసు|ಪೊಲೀಸ್|പോലീസ്|પોલીસ|ਪੁਲਿਸ|ପୋଲିସ|پولیس|\b(police wale|cbi wale|thane se)\b/iu,
  },
  {
    type: 'digitalArrest',
    weight: 3,
    flag: 'Tells you to keep it secret or stay on the call (in an Indian language)',
    pattern:
      /किसी\s*को\s*(मत|ना|नहीं)\s*(बता|कह)|(फोन|कॉल)\s*(मत|ना)\s*काट|कोणालाही\s*सांगू\s*नका|কাউকে\s*বলবেন\s*না|யாரிடமும்\s*சொல்ல|ఎవరికీ\s*చెప్ప|ಯಾರಿಗೂ\s*ಹೇಳ|ആരോടും\s*പറയ|કોઈને\s*કહેશો\s*નહીં|ਕਿਸੇ\s*ਨੂੰ\s*ਨਾ\s*ਦੱਸ|\b(kisi ko (mat|na|nahi) (batana|batao|bataye|bataiye)|call (mat|na) kaat(o|na)?|phone (mat|na) kaat(o|na)?)/iu,
  },
  {
    type: 'bankKyc',
    weight: 5,
    flag: 'Asks for your OTP or PIN (in an Indian language)',
    pattern:
      /(ओटीपी|ओ\.टी\.पी|पिन|otp|pin)\s*.{0,20}(भेजो|भेजें|भेजिए|बताओ|बताइए|बताएं|शेयर\s*कर|दीजिए|पाठवा|सांगा|\bbhejo\b|\bbhejiye\b|\bbatao\b|\bbataiye\b|\bbatayen\b|share karo|share kijiye|de do)/iu,
  },
  {
    type: 'bankKyc',
    weight: 3,
    flag: 'Says your account or KYC will be blocked (in an Indian language)',
    pattern:
      /(खाता|अकाउंट|खाते)\s*(बंद|ब्लॉक|फ्रीज|सस्पेंड)|केवाईसी|অ্যাকাউন্ট\s*বন্ধ|கணக்கு\s*முடக்க|ఖాతా\s*(బ్లాక్|నిలిపి)|ಖಾತೆ\s*ಬ್ಲಾಕ್|അക്കൗണ്ട്\s*ബ്ലോക്ക്|ખાતું\s*બંધ|\b(account (band|block) (ho|kar)|kyc (update )?(karo|kare|kijiye|karwa))/iu,
  },
  {
    type: 'lottery',
    weight: 4,
    flag: 'Says you won a lottery or prize (in an Indian language)',
    pattern:
      /लॉटरी|इनाम\s*जीत|লটারি|லாட்டரி|లాటరీ|ಲಾಟರಿ|ലോട്ടറി|લોટરી|ਲਾਟਰੀ|\b(lottery lagi|aapne jeeta|inaam jeet)/iu,
  },
  {
    type: 'job',
    weight: 4,
    flag: 'Offers work-from-home money for a fee (in an Indian language)',
    pattern:
      /घर\s*बैठे\s*(कमाएं|कमाई|पैसे)|रजिस्ट्रेशन\s*(फीस|शुल्क)|\b(ghar baithe (kamaye|kamaiye|paise)|registration fees? (do|dena|bharo))/iu,
  },
  {
    weight: 2,
    flag: 'Creates urgency (in an Indian language)',
    pattern:
      /तुरंत|फौरन|अभी\s*के\s*अभी|ताबडतोब|তাড়াতাড়ি|এখনই|உடனடியாக|వెంటనే|ತಕ್ಷಣ|ഉടനെ|તાત્કાલિક|ਤੁਰੰਤ|ତୁରନ୍ତ|فوراً|\b(turant|fauran|jaldi karo|abhi ke abhi)\b/iu,
  },
  {
    weight: 2,
    flag: 'Asks you to send money (in an Indian language)',
    pattern:
      /पैसे\s*(भेज|ट्रांसफर|जमा)|पेमेंट\s*कर|পয়সা\s*পাঠান|টাকা\s*পাঠান|பணம்\s*அனுப்ப|డబ్బు\s*పంప|ಹಣ\s*ಕಳುಹಿಸ|പണം\s*അയ|પૈસા\s*મોકલ|ਪੈਸੇ\s*ਭੇਜ|\b(paise (bhejo|bhejiye|transfer|jama)|payment karo)\b/iu,
  },
]);
