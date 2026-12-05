/**
 * ScamShield front end. All AI text is rendered with textContent (never innerHTML)
 * so nothing from a message or a model response can run as code.
 */

const VERDICT_UI = {
  SCAM: { icon: '⛔', title: 'This is a SCAM', sub: 'Stop now. Do not pay or share anything.' },
  SUSPICIOUS: {
    icon: '⚠️',
    title: 'Be careful',
    sub: 'This looks suspicious. Check before you act.',
  },
  LIKELY_SAFE: { icon: '✅', title: 'Looks safe', sub: 'No common scam signs found.' },
};

/** Demo messages. Some include a sender to show the sender check. */
const EXAMPLES = {
  arrest:
    'A man on WhatsApp video call says he is a CBI officer. He says a parcel with drugs was sent using my Aadhaar and I am under digital arrest. He says I must stay on the video call, not tell my family, and transfer money to an RBI account to prove I am innocent.',
  kyc: 'Dear Customer, your SBI account KYC is pending and your account will be blocked today. Update immediately at http://sbi-kyc-update.in and share the OTP to verify.',
  job: 'Hello! Part-time job from home. Like YouTube videos and earn Rs 3000 per day. Pay a registration fee of Rs 499 to join our Telegram task group.',
  hindi:
    'मैं मुंबई पुलिस से बोल रहा हूँ। आपके आधार पर ड्रग्स वाला पार्सल पकड़ा गया है। आप डिजिटल अरेस्ट में हैं। किसी को मत बताना और तुरंत पैसे भेजो।',
  tamil:
    'நான் சிபிஐ அதிகாரி. உங்கள் பெயரில் வழக்கு உள்ளது, நீங்கள் கைது செய்யப்படுவீர்கள். யாரிடமும் சொல்லாதீர்கள். உடனடியாக பணம் அனுப்புங்கள்.',
  safe: 'Hi beta, are we still meeting for lunch on Sunday at 1 pm? Call me when you are free.',
};

const EXAMPLE_SENDERS = { kyc: '+91 98765 43210', arrest: '+92 300 1234567' };

const LINK_UI = {
  official: { icon: '✅', label: 'Official website' },
  fake: { icon: '⛔', label: 'Fake website' },
  risky: { icon: '⚠️', label: 'Risky link' },
  unknown: { icon: '❔', label: 'Unknown website' },
};

const MAX_IMAGE_SIDE = 1600;
const STORAGE_KEYS = {
  textSize: 'ss-text-size',
  contrast: 'ss-high-contrast',
  safeWord: 'ss-family-safe-word',
};

/** The scam cycle, shown as a three-step meter. */
const STAGES = [
  { id: 'APPROACH', label: 'Contact', help: 'They have just reached you. Do not reply or engage.' },
  {
    id: 'HOOK',
    label: 'Pressure',
    help: 'They are scaring or rushing you. Next they will ask for money. Stop here.',
  },
  {
    id: 'PAYMENT',
    label: 'Money or details asked',
    help: 'This is the last step before you lose money. Do not pay, share or install anything.',
  },
];

/** Scam types where a cloned family voice is likely. */
const FAMILY_SCAM_HINT =
  /\b(family|relatives?|voice|cloned?|son|daughter|grand(son|daughter|child|mother|father)|nephew|niece)\b/i;

const $ = (id) => document.getElementById(id);
const els = {
  form: $('check-form'),
  message: $('message'),
  sender: $('sender'),
  speechLang: $('speech-lang'),
  count: $('message-count'),
  checkBtn: $('check-btn'),
  formError: $('form-error'),
  file: $('screenshot'),
  preview: $('preview'),
  previewImg: $('preview-img'),
  removeImage: $('remove-image'),
  mic: $('mic-btn'),
  micStatus: $('mic-status'),
  result: $('result'),
  resultBody: $('result-body'),
  panicOpen: $('panic-open'),
  panicForm: $('panic-form'),
  panicQuestions: $('panic-questions'),
  helplines: $('helplines'),
  facts: $('facts'),
  displayOpen: $('display-open'),
  displayPanel: $('display-panel'),
  displayDone: $('display-done'),
  contrastSwitch: $('contrast-switch'),
};

const state = { image: null, config: null, lastResult: null, lastRequest: null };

/**
 * Creates an element with optional class and text content.
 * @param {string} tag
 * @param {{className?: string, text?: string}} [options]
 * @returns {HTMLElement}
 */
function el(tag, { className, text } = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Posts JSON and returns the parsed body, throwing a friendly error on failure.
 * @param {string} url
 * @param {object} body
 * @returns {Promise<object>}
 */
async function postJson(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

/* ---------- Display settings ---------- */

/** Text sizes offered in the "Easy reading" menu, mapped to <html> classes. */
const TEXT_SIZES = { normal: null, large: 'large-text', xlarge: 'xlarge-text' };

/**
 * Applies and remembers a text size.
 * @param {string} size One of the TEXT_SIZES keys.
 */
function applyTextSize(size) {
  const chosen = size in TEXT_SIZES ? size : 'normal';
  for (const className of Object.values(TEXT_SIZES)) {
    if (className) document.documentElement.classList.remove(className);
  }
  if (TEXT_SIZES[chosen]) document.documentElement.classList.add(TEXT_SIZES[chosen]);
  for (const button of els.displayPanel.querySelectorAll('[data-size]')) {
    button.setAttribute('aria-pressed', String(button.dataset.size === chosen));
  }
  localStorage.setItem(STORAGE_KEYS.textSize, chosen);
}

/**
 * Applies and remembers high-contrast mode.
 * @param {boolean} on
 */
function applyContrast(on) {
  document.documentElement.classList.toggle('high-contrast', on);
  els.contrastSwitch.setAttribute('aria-checked', String(on));
  localStorage.setItem(STORAGE_KEYS.contrast, on ? '1' : '0');
}

/**
 * Opens or closes the "Easy reading" menu.
 * @param {boolean} open
 * @param {{returnFocus?: boolean}} [options]
 */
function setDisplayMenu(open, { returnFocus = false } = {}) {
  els.displayPanel.hidden = !open;
  els.displayOpen.setAttribute('aria-expanded', String(open));
  if (open) els.displayPanel.querySelector('[aria-pressed="true"]')?.focus();
  else if (returnFocus) els.displayOpen.focus();
}

function initDisplaySettings() {
  applyTextSize(localStorage.getItem(STORAGE_KEYS.textSize) ?? 'normal');
  applyContrast(localStorage.getItem(STORAGE_KEYS.contrast) === '1');

  els.displayOpen.addEventListener('click', () => setDisplayMenu(els.displayPanel.hidden));
  els.displayDone.addEventListener('click', () => setDisplayMenu(false, { returnFocus: true }));
  for (const button of els.displayPanel.querySelectorAll('[data-size]')) {
    button.addEventListener('click', () => applyTextSize(button.dataset.size));
  }
  els.contrastSwitch.addEventListener('click', () =>
    applyContrast(els.contrastSwitch.getAttribute('aria-checked') !== 'true'),
  );
  // Close with Escape or by clicking anywhere outside the menu.
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !els.displayPanel.hidden) {
      setDisplayMenu(false, { returnFocus: true });
    }
  });
  document.addEventListener('click', (event) => {
    if (!els.displayPanel.hidden && !event.target.closest('.display')) setDisplayMenu(false);
  });
}

/* ---------- Config: helplines, facts, panic questions ---------- */

function renderConfig(config) {
  els.helplines.replaceChildren(
    ...config.helplines.map(({ label, href }, index) => {
      const li = el('li');
      const link = el('a', {
        className: `btn btn-wide ${index === 0 ? 'btn-danger' : 'btn-secondary'}`,
        text: label,
      });
      link.href = href;
      if (href.startsWith('http')) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
      li.append(link);
      return li;
    }),
  );

  els.facts.replaceChildren(...config.facts.map((fact) => el('li', { text: fact })));

  els.panicQuestions.replaceChildren(
    ...config.questions.map(({ id, question }) => {
      const fieldset = el('fieldset');
      fieldset.append(el('legend', { text: question }));
      const row = el('div', { className: 'yes-no' });
      for (const [value, label] of [
        ['yes', 'Yes'],
        ['no', 'No'],
      ]) {
        const wrapper = el('label');
        const input = el('input');
        input.type = 'radio';
        input.name = id;
        input.value = value;
        wrapper.append(input, document.createTextNode(label));
        row.append(wrapper);
      }
      fieldset.append(row);
      return fieldset;
    }),
  );
}

async function loadConfig() {
  try {
    const response = await fetch('/api/config');
    if (!response.ok) throw new Error('config');
    state.config = await response.json();
    renderConfig(state.config);
  } catch {
    els.facts.replaceChildren(
      el('li', { text: 'Could not load tips. You can still call 1930 for help.' }),
    );
  }
}

/* ---------- Result rendering ---------- */

function listSection(title, items, ordered = false) {
  const section = el('div');
  section.append(el('h3', { text: title }));
  const list = el(ordered ? 'ol' : 'ul', { className: 'steps' });
  list.append(...items.map((item) => el('li', { text: item })));
  section.append(list);
  return section;
}

function renderResult(result) {
  state.lastResult = result;
  const ui = VERDICT_UI[result.verdict] ?? VERDICT_UI.SUSPICIOUS;
  const nodes = [];

  const verdict = el('div', { className: `verdict verdict-${result.verdict}` });
  verdict.append(el('span', { className: 'verdict-icon', text: ui.icon }));
  verdict.firstChild.setAttribute('aria-hidden', 'true');
  const verdictText = el('div');
  verdictText.append(
    el('p', { className: 'verdict-title', text: ui.title }),
    el('p', { className: 'verdict-sub', text: ui.sub }),
  );
  verdict.append(verdictText);
  nodes.push(verdict);

  if (result.scamType && result.verdict !== 'LIKELY_SAFE') {
    nodes.push(el('p', { text: `Type: ${result.scamType} · Confidence: ${result.confidence}%` }));
  }
  if (result.explainSimply)
    nodes.push(el('p', { className: 'explain', text: result.explainSimply }));
  if (result.localSummary) nodes.push(renderLocalSummary(result));
  if (result.followUpQuestions?.length) nodes.push(renderFollowUp(result.followUpQuestions));
  if (result.stage && result.stage !== 'NONE') nodes.push(renderStage(result.stage));
  if (isFamilyScam(result)) nodes.push(renderSafeWordReminder());
  if (result.senderCheck) {
    nodes.push(
      el('p', { className: 'sender-note', text: `About the sender: ${result.senderCheck.note}` }),
    );
  }
  if (result.links?.length) nodes.push(renderLinks(result.links));

  if (result.saySafely) {
    const say = el('div');
    say.append(el('h3', { text: 'If they call, say this and hang up:' }));
    say.append(el('p', { className: 'say-this', text: `“${result.saySafely}”` }));
    nodes.push(say);
  }

  if (result.whatToDoNow?.length)
    nodes.push(listSection('What to do now', result.whatToDoNow, true));

  if (result.redFlags?.length) {
    const flags = el('div');
    flags.append(el('h3', { text: 'Warning signs we found' }));
    const list = el('ul', { className: 'flags' });
    for (const { flag, quote } of result.redFlags) {
      const li = el('li', { text: flag });
      if (quote) li.append(el('span', { className: 'flag-quote', text: `“${quote}”` }));
      list.append(li);
    }
    flags.append(list);
    nodes.push(flags);
  }

  if (result.whatNotToDo?.length) nodes.push(listSection('Never do this', result.whatNotToDo));
  if (result.notice) nodes.push(el('p', { className: 'notice', text: result.notice }));

  const actions = el('div', { className: 'result-actions' });
  const read = el('button', { className: 'btn btn-secondary', text: '🔊 Read aloud' });
  read.type = 'button';
  read.addEventListener('click', () => speak(resultToText(result)));
  const share = el('button', { className: 'btn btn-secondary', text: '👪 Tell my family' });
  share.type = 'button';
  share.addEventListener('click', () => shareResult(result));
  const again = el('button', { className: 'btn btn-link', text: 'Check something else' });
  again.type = 'button';
  again.addEventListener('click', resetForm);
  if ('speechSynthesis' in window) actions.append(read);
  actions.append(share, again);
  nodes.push(actions);

  els.resultBody.replaceChildren(...nodes);
  els.result.hidden = false;
  els.result.focus();
  els.result.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/**
 * Shows the summary in the user's own language, marked with its lang attribute
 * so screen readers and read-aloud pronounce it correctly.
 * @param {object} result
 * @returns {HTMLElement}
 */
function renderLocalSummary(result) {
  const box = el('div', { className: 'local-summary' });
  box.append(el('h3', { text: `In ${result.detectedLanguage}` }));
  const text = el('p', { text: result.localSummary });
  if (result.speechLang) text.lang = result.speechLang;
  box.append(text);
  if ('speechSynthesis' in window && result.speechLang) {
    const button = el('button', {
      className: 'btn btn-secondary',
      text: `🔊 Read in ${result.detectedLanguage}`,
    });
    button.type = 'button';
    button.addEventListener('click', () => speak(result.localSummary, result.speechLang));
    box.append(button);
  }
  return box;
}

/**
 * Lists each link with a verdict: official, fake, risky or unknown.
 * @param {{host: string, status: string, reasons: string[]}[]} links
 * @returns {HTMLElement}
 */
function renderLinks(links) {
  const section = el('div');
  section.append(el('h3', { text: 'Links in this message' }));
  const list = el('ul', { className: 'link-list' });
  for (const { host, status, reasons } of links) {
    const ui = LINK_UI[status] ?? LINK_UI.unknown;
    const li = el('li', { className: `link-${status}` });
    const icon = el('span', { text: ui.icon });
    icon.setAttribute('aria-hidden', 'true');
    li.append(icon, el('strong', { text: ` ${ui.label}: ` }), el('code', { text: host }));
    li.append(el('span', { className: 'flag-quote', text: reasons.join('. ') }));
    list.append(li);
  }
  section.append(list);
  return section;
}

/**
 * Three-step meter showing how close the user is to losing money.
 * @param {string} stage APPROACH, HOOK or PAYMENT.
 * @returns {HTMLElement}
 */
function renderStage(stage) {
  const current = STAGES.findIndex(({ id }) => id === stage);
  const box = el('div', { className: 'stage' });
  box.append(el('h3', { text: 'How far has this scam gone?' }));
  const steps = el('ol', { className: 'stage-steps' });
  STAGES.forEach(({ label }, index) => {
    const li = el('li', {
      className: index < current ? 'done' : index === current ? 'current' : '',
      text: label,
    });
    if (index === current) li.setAttribute('aria-current', 'step');
    steps.append(li);
  });
  box.append(steps, el('p', { className: 'stage-help', text: STAGES[current]?.help ?? '' }));
  return box;
}

/**
 * Yes / No / Not sure questions that let the user settle an unclear verdict.
 * @param {string[]} questions
 * @returns {HTMLElement}
 */
function renderFollowUp(questions) {
  const form = el('form', { className: 'follow-up' });
  form.append(el('h3', { text: 'Answer to get a clearer answer' }));
  questions.forEach((question, index) => {
    const fieldset = el('fieldset');
    fieldset.append(el('legend', { text: question }));
    const row = el('div', { className: 'yes-no' });
    for (const [value, label] of [
      ['yes', 'Yes'],
      ['no', 'No'],
      ['unsure', 'Not sure'],
    ]) {
      const wrapper = el('label');
      const input = el('input');
      input.type = 'radio';
      input.name = `follow-up-${index}`;
      input.value = value;
      input.required = true;
      wrapper.append(input, document.createTextNode(label));
      row.append(wrapper);
    }
    fieldset.append(row);
    form.append(fieldset);
  });
  const submit = el('button', {
    className: 'btn btn-primary btn-wide',
    text: 'Check again with my answers',
  });
  submit.type = 'submit';
  form.append(submit);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const followUp = questions.map((question, index) => ({
      question,
      answer: form.querySelector(`input[name="follow-up-${index}"]:checked`)?.value ?? 'unsure',
    }));
    setBusy(submit, true, 'Checking again…');
    try {
      renderResult(await postJson('/api/analyze', { ...state.lastRequest, followUp }));
    } catch (error) {
      setBusy(submit, false);
      form.append(el('p', { className: 'error', text: error.message }));
    }
  });
  return form;
}

/**
 * @param {object} result
 * @returns {boolean} True when the scam looks like a fake relative or cloned voice.
 */
function isFamilyScam(result) {
  if (result.verdict === 'LIKELY_SAFE') return false;
  return [result.scamType, ...(result.redFlags ?? []).map(({ flag }) => flag)].some((text) =>
    FAMILY_SCAM_HINT.test(text ?? ''),
  );
}

function renderSafeWordReminder() {
  const box = el('div', { className: 'callout' });
  const hasWord = Boolean(localStorage.getItem(STORAGE_KEYS.safeWord));
  box.append(el('strong', { text: '🔑 Ask for your family safe word. ' }));
  box.append(
    document.createTextNode(
      hasWord
        ? 'A cloned AI voice will not know it. If they cannot say it, hang up and call your relative yourself.'
        : 'Hang up and call your relative on the number you already have. Then set a family safe word below for next time.',
    ),
  );
  return box;
}

/* ---------- Family safe word (stored only in this browser) ---------- */

function initSafeWord() {
  const form = $('safeword-form');
  const input = $('safeword');
  const status = $('safeword-status');
  const show = $('safeword-show');
  const refresh = () => {
    status.textContent = localStorage.getItem(STORAGE_KEYS.safeWord)
      ? '✓ A safe word is saved on this device.'
      : 'No safe word saved yet.';
  };
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const word = input.value.trim();
    if (!word) {
      status.textContent = 'Type a word first.';
      input.focus();
      return;
    }
    localStorage.setItem(STORAGE_KEYS.safeWord, word);
    input.value = '';
    refresh();
  });
  show.addEventListener('click', () => {
    const visible = input.type === 'text';
    input.type = visible ? 'password' : 'text';
    show.setAttribute('aria-pressed', String(!visible));
    show.textContent = visible ? 'Show' : 'Hide';
  });
  $('safeword-clear').addEventListener('click', () => {
    localStorage.removeItem(STORAGE_KEYS.safeWord);
    refresh();
  });
  refresh();
}

function resultToText(result) {
  const ui = VERDICT_UI[result.verdict] ?? VERDICT_UI.SUSPICIOUS;
  return [ui.title + '.', result.explainSimply, ...(result.whatToDoNow ?? [])]
    .filter(Boolean)
    .join(' ');
}

/* ---------- Voice: read aloud and dictation ---------- */

function speak(text, lang = 'en-IN') {
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  utterance.rate = 0.9;
  window.speechSynthesis.speak(utterance);
}

function initMic() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) return;
  const recognition = new Recognition();
  recognition.lang = els.speechLang.value;
  els.speechLang.addEventListener('change', () => {
    recognition.lang = els.speechLang.value;
  });
  recognition.interimResults = false;
  recognition.continuous = true;
  let listening = false;

  const setListening = (on) => {
    listening = on;
    els.mic.setAttribute('aria-pressed', String(on));
    els.mic.textContent = on ? '⏹ Stop listening' : '🎤 Speak instead';
    els.micStatus.textContent = on ? 'Listening… speak now.' : '';
  };

  recognition.addEventListener('result', (event) => {
    const spoken = Array.from(event.results)
      .slice(event.resultIndex)
      .map((r) => r[0].transcript)
      .join(' ');
    els.message.value = `${els.message.value} ${spoken}`.trim();
    updateCount();
  });
  recognition.addEventListener('end', () => setListening(false));
  recognition.addEventListener('error', () => {
    setListening(false);
    els.micStatus.textContent = 'Could not hear you. Please allow the microphone or type instead.';
  });

  els.mic.hidden = false;
  els.speechLang.hidden = false;
  els.mic.addEventListener('click', () => {
    if (listening) recognition.stop();
    else {
      recognition.start();
      setListening(true);
    }
  });
}

/* ---------- Sharing ---------- */

async function shareResult(result) {
  const ui = VERDICT_UI[result.verdict] ?? VERDICT_UI.SUSPICIOUS;
  const text = `ScamShield check: ${ui.title}. ${result.explainSimply ?? ''} If money was sent, call 1930.`;
  if (navigator.share) {
    try {
      await navigator.share({ title: 'ScamShield', text, url: location.origin });
      return;
    } catch {
      /* user cancelled: fall through to WhatsApp */
    }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}

/* ---------- Screenshot handling ---------- */

/**
 * Shrinks large screenshots in the browser so uploads stay small and fast.
 * @param {File} file
 * @returns {Promise<string>} JPEG or original data URL.
 */
async function fileToDataUrl(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}

async function onFileChosen() {
  const file = els.file.files?.[0];
  els.formError.textContent = '';
  if (!file) return;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    els.formError.textContent = 'Please choose a PNG, JPEG or WebP screenshot.';
    els.file.value = '';
    return;
  }
  try {
    state.image = await fileToDataUrl(file);
    els.previewImg.src = state.image;
    els.preview.hidden = false;
  } catch {
    els.formError.textContent = 'Could not open that image. Please try another screenshot.';
  }
}

function clearImage() {
  state.image = null;
  els.file.value = '';
  els.preview.hidden = true;
  els.previewImg.removeAttribute('src');
}

/* ---------- Forms ---------- */

function updateCount() {
  els.count.textContent = `${els.message.value.length} / 5000`;
}

function setBusy(button, busy, busyText) {
  button.disabled = busy;
  button.setAttribute('aria-busy', String(busy));
  if (busy) {
    button.dataset.label = button.textContent;
    button.textContent = busyText;
  } else if (button.dataset.label) {
    button.textContent = button.dataset.label;
  }
}

async function onCheck(event) {
  event.preventDefault();
  const text = els.message.value.trim();
  els.formError.textContent = '';
  if (!text && !state.image) {
    els.formError.textContent = 'Please paste a message, speak, or add a screenshot first.';
    els.message.focus();
    return;
  }
  setBusy(els.checkBtn, true, 'Checking… please wait');
  try {
    const body = { text };
    const sender = els.sender.value.trim();
    if (sender) body.sender = sender;
    if (state.image) body.image = state.image;
    state.lastRequest = body;
    renderResult(await postJson('/api/analyze', body));
  } catch (error) {
    els.formError.textContent = error.message;
  } finally {
    setBusy(els.checkBtn, false);
  }
}

async function onPanicSubmit(event) {
  event.preventDefault();
  const answers = {};
  for (const { id } of state.config?.questions ?? []) {
    const chosen = els.panicForm.querySelector(`input[name="${id}"]:checked`);
    if (chosen) answers[id] = chosen.value === 'yes';
  }
  const button = els.panicForm.querySelector('button[type="submit"]');
  setBusy(button, true, 'Checking…');
  try {
    renderResult(await postJson('/api/quick-check', { answers }));
  } catch (error) {
    els.resultBody.replaceChildren(el('p', { className: 'error', text: error.message }));
    els.result.hidden = false;
  } finally {
    setBusy(button, false);
  }
}

function resetForm() {
  els.form.reset();
  els.panicForm.reset();
  clearImage();
  updateCount();
  els.result.hidden = true;
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  els.message.focus();
}

function initEvents() {
  els.form.addEventListener('submit', onCheck);
  els.message.addEventListener('input', updateCount);
  els.file.addEventListener('change', onFileChosen);
  els.removeImage.addEventListener('click', clearImage);
  els.panicForm.addEventListener('submit', onPanicSubmit);
  els.panicOpen.addEventListener('click', () => {
    const open = els.panicForm.hidden;
    els.panicForm.hidden = !open;
    els.panicOpen.setAttribute('aria-expanded', String(open));
    if (open) els.panicForm.querySelector('input')?.focus();
  });
  for (const chip of document.querySelectorAll('[data-example]')) {
    chip.addEventListener('click', () => {
      els.message.value = EXAMPLES[chip.dataset.example] ?? '';
      els.sender.value = EXAMPLE_SENDERS[chip.dataset.example] ?? '';
      updateCount();
      els.message.focus();
    });
  }
}

initDisplaySettings();
initSafeWord();
initEvents();
initMic();
updateCount();
loadConfig();
