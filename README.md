# 🛡️ ScamShield India — _Is this a scam? Ask before you act._

ScamShield is a free, AI-powered scam checker for people in India who are **not tech-savvy**: elderly
parents, first-time smartphone users, students and job seekers. It helps them **spot a scam and stop it
in the moment, before any money or data is lost.**

> Built solo for **PromptWars x Quad Bengaluru — "Fraud Shield: Fighting AI-Powered Scams"**.

**Live demo:** https://scamshield-india-nine.vercel.app

---

## The problem

Scams in India no longer look like scams. A call from "the CBI" saying you are under **digital arrest**.
An SMS from "your bank" saying your **KYC** expires today. A cloned voice of your son asking for money.

Every one of these scams works at **the hook** stage by using three levers:

| Scammer's lever | Example                                                  | How ScamShield breaks it                                                                                           |
| --------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **Fear**        | "A money-laundering case is registered on your Aadhaar." | A clear verdict in plain English: _"⛔ This is a SCAM. Digital arrest does not exist in Indian law."_              |
| **Isolation**   | "Stay on the video call. Tell no one."                   | A second opinion that's always there, plus a one-tap **Tell my family** button (WhatsApp / share).                 |
| **Urgency**     | "Pay within 30 minutes or be arrested."                  | An answer in **one second** and a line to say to end the call: _"I will call back on the official number myself."_ |

We chose **the hook** stage and went deep on **digital arrest / fake police-CBI** and **bank-KYC impersonation**,
while still handling courier, job, investment, lottery, remote-access-app and cloned-voice scams.

## Features

1. **📞 "I'm on a call right now" mode** — one big button, four yes/no questions, an instant verdict from a
   deterministic rule engine (no AI or typing needed), a line to say, and the next steps.
2. **🔎 Check a message or call** — paste, **speak** (voice input, `en-IN`) or **upload a screenshot**.
   Google **Gemini** returns a verdict (`SCAM` / `SUSPICIOUS` / `LIKELY_SAFE`), the scam type, red flags
   **quoting the exact words**, what to do now, what never to do, and a 2-sentence plain-English explanation.
3. **🌐 Every Indian language.** Messages can be in any of the **22 scheduled languages**: native script (हिन्दी,
   தமிழ், বাংলা, తెలుగు, ಕನ್ನಡ, മലയാളം, ગુજરાતી, ਪੰਜਾਬੀ, ଓଡ଼ିଆ, اردو …), romanised (Hinglish) or mixed. Gemini
   understands the message and also returns a **summary in the user's own language** with **read-aloud in that
   language**. The rule engine has native-script scam phrases (arrest, "tell no one", OTP, money) for offline and
   fallback detection. Voice input works in 13 Indian languages. The app's own screens stay in English, as the brief asks.
4. **📱 Sender check (TRAI / DLT rules).** An optional "Who sent it?" field. Real bank and government SMS come from
   registered headers like `VM-SBIBNK-S`, and official calls use the **1600** series. A "bank" message from a
   personal 10-digit mobile or a foreign number (+92, +855 …) is flagged as hard evidence.
5. **🔗 Link inspector.** Every link is checked against official domains (`onlinesbi.sbi`, `hdfcbank.com`, `*.gov.in` …).
   Lookalikes such as `sbi-kyc-update.in` are marked **⛔ Fake website**, and short links, risky endings (.xyz, .top),
   raw IPs and punycode are flagged. Official links aren't penalised, which reduces false alarms.
6. **📊 Scam-stage meter.** Every result is placed on the scam cycle from the brief: **1. Contact → 2. Pressure → 3. Money or details asked**, with a plain warning such as _"This is the last step before you lose money."_
7. **❓ Follow-up questions when unsure.** If the verdict is SUSPICIOUS, Gemini asks 1–2 targeted yes/no questions
   (_"Did they ask you to install an app?"_). The answers are sent back for a final verdict, asked once only. The rule
   engine has its own questions for when the AI is unavailable. Fewer false alarms, fewer missed scams.
8. **🔑 Family safe word against cloned voices.** Families agree on a secret word, stored **only in the browser**
   (never sent to the server). When a "relative in trouble" scam is detected, the app tells the user to ask for the
   word, because a cloned AI voice won't know it.
9. **🆘 Act now** — one-tap **call 1930** (National Cyber Crime Helpline), report on **cybercrime.gov.in**, report
   the number on **Sanchar Saathi (Chakshu)**.
10. **👪 Tell my family** — share the verdict to WhatsApp or any app in one tap.
11. **♿ Built for elderly users** — 18px base text, **Larger text** and **High contrast** modes, **Read aloud**,
    big touch targets (≥ 44px), simple words, works on a 320px-wide phone.
12. **Never fails silently** — if the main Gemini model hits its quota or is overloaded, a backup Gemini model
    (`gemini-3.5-flash-lite`, then `gemini-3.1-flash-lite`) answers. If all are down, the rule engine answers instead,
    and the page says so.

## How it works

```
                 ┌──────────────── Browser (vanilla HTML/CSS/JS, no build) ────────────────┐
                 │  On-call quick check   │   Message / voice / screenshot   │  Help links │
                 └──────────┬─────────────┴───────────────┬─────────────────┴─────────────┘
                            │ POST /api/quick-check       │ POST /api/analyze
                            ▼                             ▼
                    ┌──────────────┐        ┌───────────────────────────────┐
                    │ Rule engine  │◄──────►│ Analysis service              │
                    │ (pure funcs) │fallback│  1. Gemini (structured JSON)  │
                    └──────────────┘ +      │  2. Fallback to rules on error│
                                safety net  │  3. Safety net: rules can     │
                                            │     escalate an AI "safe"     │
                                            └──────────────┬────────────────┘
                                                           ▼
                                             Google Gemini API (gemini-3.5-flash)
```

- **Structured output:** Gemini is called with `responseMimeType: application/json` and a JSON Schema, and the
  response is validated again on the server before it reaches the user.
- **Grounded in Indian facts:** the system prompt carries verified facts (no "digital arrest" in law, banks never
  ask for an OTP, 1930 helpline, etc.) kept in one place, [`src/config/constants.js`](src/config/constants.js).
- **Hard evidence beats wording:** sender and link checks are deterministic. They're shown next to the AI's verdict and feed the safety net.
- **Safety net:** if the rule engine sees a clear scam but the AI says "safe", the verdict is raised to
  `SUSPICIOUS` and the rule-based red flags are shown, so a confident warning is never dropped.

## Google services used

| Service                          | Use                                                                                                  |
| -------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **Gemini API** (`@google/genai`) | Multimodal (text + screenshot) scam analysis with structured JSON output                             |
| **Google Cloud Run** (ready)     | Included `Dockerfile` deploys with one command (see below)                                           |
| **Cloud Logging** (ready)        | Structured JSON logs with `severity`, read automatically by Cloud Run (no message content is logged) |

## Security

- The Gemini API key stays **only on the server** (environment variable). It is never sent to the browser.
- **Prompt-injection defence:** user content is wrapped in `<<<MESSAGE>>> … <<<END>>>` markers. The model is told it
  is untrusted evidence and never to follow instructions inside it.
- **helmet** with a strict Content-Security-Policy (`default-src 'self'`, no inline scripts), `frame-ancestors 'none'`,
  `nosniff` and HSTS.
- **Rate limiting** on `/api/*` (30 requests per minute per IP), JSON body limit, and strict validation: unknown fields
  rejected, text ≤ 5,000 chars, only PNG/JPEG/WebP images ≤ 2 MB, quick-check answers must be booleans.
- All AI text is rendered with `textContent`, **never `innerHTML`**, so it cannot run as code (XSS).
- Errors never leak stack traces, and **user messages are never logged or stored**.
- The Docker image runs as the non-root `node` user and installs production dependencies only.

## Accessibility

Semantic landmarks and one `<h1>`, a skip link, a label for every input, `aria-live` results that receive focus,
`aria-pressed` / `aria-expanded` on toggles, visible 4px focus rings, colour never the only signal (icon + word +
colour), WCAG AA contrast, `prefers-reduced-motion` support, and keyboard-only use throughout.

## Efficiency

No frontend framework and no build step. gzip compression, HTML, JS and CSS revalidated with ETags (no stale assets after a deploy), icons cached for a day, screenshots shrunk
in the browser (max 1600px, JPEG) before upload, a 15s AI timeout with instant fallback, and a small Alpine image.

## Testing

```bash
npm test     # 128 tests: scam stages, follow-up flow, rule engine, 10 Indian languages, sender + link checks, validation, Gemini (mocked), API, security, rate limiting
npm run lint
```

A manual test guide with step-by-step checks and expected results for all 18 features is in
[`docs/ScamShield-Feature-Test-Guide.pdf`](docs/ScamShield-Feature-Test-Guide.pdf).

Tests never call the real Gemini API. The client is injected and mocked, including failure and timeout paths.

## Run locally

```bash
git clone https://github.com/Asmit057/scamshield-India.git
cd scamshield-India
npm install
cp .env.example .env      # add your GEMINI_API_KEY from https://aistudio.google.com/apikey
npm run dev               # http://localhost:8080
```

Without a key, the app still runs on the rule engine alone (screenshots need the AI).

## Deploy

The same Express app runs as a long-lived server (`src/index.js`) or as a serverless function
(`api/index.js`). `src/bootstrap.js` builds it from environment variables for both.

### Vercel (live demo)

1. On [vercel.com/new](https://vercel.com/new), import this GitHub repository. No build settings are needed:
   `vercel.json` serves `public/` from the CDN (with the same security headers as the server) and sends
   `/api/*` to the function, in the Mumbai region (`bom1`).
2. Under **Environment Variables**, add `GEMINI_API_KEY`. Optional: `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`.
3. Click **Deploy**.

### Google Cloud Run

```bash
gcloud run deploy scamshield \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --set-env-vars GEMINI_API_KEY=YOUR_KEY
```

## Project structure

```
src/
  index.js               # starts a long-running server (local, Docker, Cloud Run)
  bootstrap.js           # builds the app from environment variables
  app.js                 # Express app: security middleware, routes, error handling
  config/constants.js    # verdicts, limits, helplines, safety facts (single source of truth)
  middleware/validate.js # strict request validation
  routes/api.js          # /api/health, /api/config, /api/analyze, /api/quick-check
  services/gemini.js     # Gemini prompt, JSON schema, response validation
  services/analysis.js   # AI → fallback → safety net orchestration
  services/rules.js      # deterministic scam detector + on-call quick check
  services/logger.js     # structured logs for Cloud Logging
api/index.js             # Vercel serverless entry (same app)
public/                  # index.html, styles.css, app.js (no build step)
test/                    # node:test + supertest
```

## Disclaimer

ScamShield gives safety guidance, not legal advice. When in doubt, hang up and call the official number
yourself. If you have lost money, call **1930** immediately.

## License

[MIT](LICENSE)
