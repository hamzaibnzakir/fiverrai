// Brainbox Gig AI — popup. Model lists come from models.js and JSON
// schemas from schemas.js, so nothing here can drift out of date on its own.

const $ = id => document.getElementById(id);

document.getElementById('version').textContent = `Brainbox Ecom Lab · v${chrome.runtime.getManifest().version}`;

// ── Tabs ────────────────────────────────────────────────────────────────

document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.setAttribute('aria-selected', String(t === tab)));
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + tab.dataset.tab));
  });
});

// ── Toast ───────────────────────────────────────────────────────────────

let toastTimer;
function toast(msg, err = false) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.toggle('err', err);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

// ── Key show/hide ───────────────────────────────────────────────────────

document.querySelectorAll('.key button').forEach(btn => {
  btn.addEventListener('click', () => {
    const inp = $(btn.dataset.t);
    const hidden = inp.type === 'password';
    inp.type = hidden ? 'text' : 'password';
    btn.textContent = hidden ? 'Hide' : 'Show';
  });
});

// ── Model dropdowns (from models.js) ────────────────────────────────────

function fillModels(selectId, provider) {
  const sel = $(selectId);
  sel.textContent = '';
  for (const m of FAI_MODELS[provider].options) {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = `${m.label} — ${m.note}`;
    sel.appendChild(opt);
  }
  sel.value = FAI_MODELS[provider].default;
}
fillModels('claudeModelSelect', 'claude');
fillModels('groqModelSelect', 'groq');

// ── Segmented controls ──────────────────────────────────────────────────

function setPressed(selector, attr, value) {
  document.querySelectorAll(selector).forEach(b => b.setAttribute('aria-pressed', String(b.dataset[attr] === value)));
}

const SPEED_HINTS = {
  natural: 'Types at a human pace with the odd corrected typo.',
  fast: 'Fills fields almost instantly. Best when you just want it done.',
};
function setSpeed(v) {
  setPressed('[data-speed]', 'speed', v);
  $('speedHint').textContent = SPEED_HINTS[v];
}
document.querySelectorAll('[data-speed]').forEach(b => b.addEventListener('click', () => {
  setSpeed(b.dataset.speed);
  chrome.storage.local.set({ faiTypingSpeed: b.dataset.speed });
}));

document.querySelectorAll('[data-provider]').forEach(b => b.addEventListener('click', () => {
  setPressed('[data-provider]', 'provider', b.dataset.provider);
  chrome.storage.sync.set({ provider: b.dataset.provider }, () => {
    toast(`${b.dataset.provider === 'groq' ? 'Groq' : 'Claude'} will be tried first`);
  });
}));

// ── Readiness strip + usage ─────────────────────────────────────────────

function setReady(id, state, text) {
  const dd = $(id);
  dd.querySelector('.dot').className = 'dot' + (state ? ' ' + state : '');
  dd.querySelector('span:last-child').textContent = text;
}

async function refreshStatus() {
  const sync = await chrome.storage.sync.get(['anthropicKeys', 'groqKeys']);
  const local = await chrome.storage.local.get(['faiResearch', 'faiWebResearch']);
  const c = (sync.anthropicKeys || []).filter(Boolean).length;
  const g = (sync.groqKeys || []).filter(Boolean).length;
  const keysText = c && g ? 'Claude + Groq' : c ? 'Claude' : g ? 'Groq' : 'None';
  setReady('rdKeys', c || g ? 'ok' : 'warn', keysText);

  const research = local.faiResearch !== false;
  const web = local.faiWebResearch !== false && c > 0;
  setReady('rdResearch', research ? 'ok' : '', research ? (web ? 'Fiverr + web' : 'Fiverr') : 'Off');

  const usage = await chrome.runtime.sendMessage({ type: 'GET_USAGE' }).catch(() => null);
  const runs = usage?.requests || 0;
  $('rdRuns').innerHTML = '';
  const b = document.createElement('b');
  b.textContent = runs;
  $('rdRuns').append(b, `run${runs === 1 ? '' : 's'}`);

  if (usage && runs) {
    const tok = n => n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n);
    const parts = [`${runs} request${runs === 1 ? '' : 's'}`, `${tok(usage.inTok)} tokens in, ${tok(usage.outTok)} out`];
    if (usage.searches) parts.push(`${usage.searches} web search${usage.searches === 1 ? '' : 'es'}`);
    const by = Object.entries(usage.byProvider || {}).map(([p, n]) => `${p === 'claude' ? 'Claude' : 'Groq'} ${n}`).join(', ');
    $('usageDetail').textContent = `${parts.join(' · ')}. ${by ? `Served by ${by}.` : ''} Counted on this device only.`;
  }
}

// ── Load saved values ───────────────────────────────────────────────────

const KW_PLACEHOLDERS = [
  'shopify store setup, ecommerce automation, dropshipping',
  'wordpress website, landing page, responsive design',
  'python bot, automation, web scraping, api integration',
  'video editing, youtube shorts, reels, motion graphics',
  'seo articles, blog writing, copywriting',
  'mobile app, react native, flutter',
];

chrome.storage.local.get(['faiKeywords', 'faiEnabled', 'faiResearch', 'faiWebResearch', 'faiTypingSpeed', 'faiName', 'faiYears', 'faiCountry'], (d) => {
  if (d.faiKeywords) $('fai-kw').value = d.faiKeywords;
  else $('fai-kw').placeholder = 'e.g. ' + KW_PLACEHOLDERS[Math.floor(Math.random() * KW_PLACEHOLDERS.length)];
  if (d.faiName) $('fai-name').value = d.faiName;
  if (d.faiYears) $('fai-years').value = d.faiYears;
  if (d.faiCountry) $('fai-country').value = d.faiCountry;
  $('faiEnabled').checked = d.faiEnabled !== false;
  $('faiResearch').checked = d.faiResearch !== false;
  $('faiWebResearch').checked = d.faiWebResearch !== false;
  setSpeed(d.faiTypingSpeed || 'natural');
});

chrome.storage.sync.get(['anthropicKeys', 'groqKeys', 'provider', 'model', 'groqModel', 'temperature'], (s) => {
  (s.anthropicKeys || []).forEach((k, i) => { if (k && $(`ck${i + 1}`)) $(`ck${i + 1}`).value = k; });
  (s.groqKeys || []).forEach((k, i) => { if (k && $(`gk${i + 1}`)) $(`gk${i + 1}`).value = k; });
  if ((s.anthropicKeys || [])[1]) $('ck2').closest('details').open = true;
  if ((s.groqKeys || []).slice(1).some(Boolean)) $('gk2').closest('details').open = true;

  setPressed('[data-provider]', 'provider', s.provider || 'claude');

  const claude = faiResolveModel('claude', s.model);
  const groq = faiResolveModel('groq', s.groqModel);
  $('claudeModelSelect').value = claude;
  $('groqModelSelect').value = groq;
  const fixes = {};
  if (s.model && claude !== s.model) fixes.model = claude;
  if (s.groqModel && groq !== s.groqModel) fixes.groqModel = groq;
  if (Object.keys(fixes).length) chrome.storage.sync.set(fixes);

  if (s.temperature !== undefined) {
    $('tempRange').value = Math.round(s.temperature * 10);
    $('tempVal').textContent = s.temperature.toFixed(1);
  }
});

refreshStatus();

// ── Profile ─────────────────────────────────────────────────────────────

$('saveKw').addEventListener('click', () => {
  const kw = $('fai-kw').value.trim();
  if (!kw) { toast('Add your profile niche first', true); $('fai-kw').focus(); return; }
  const data = { faiKeywords: kw };
  for (const [id, key] of [['fai-name', 'faiName'], ['fai-years', 'faiYears'], ['fai-country', 'faiCountry']]) {
    const v = $(id).value.trim();
    if (v) data[key] = v;
  }
  chrome.storage.local.set(data, () => toast('Profile saved'));
});

for (const [id, key] of [['faiEnabled', 'faiEnabled'], ['faiResearch', 'faiResearch'], ['faiWebResearch', 'faiWebResearch']]) {
  $(id).addEventListener('change', function () {
    chrome.storage.local.set({ [key]: this.checked }, refreshStatus);
  });
}

// ── Keys ────────────────────────────────────────────────────────────────

const readKeys = ids => ids.map(id => $(id).value.trim()).filter(Boolean);

$('saveClaude').addEventListener('click', () => {
  const keys = readKeys(['ck1', 'ck2']);
  chrome.storage.sync.set({ anthropicKeys: keys, model: $('claudeModelSelect').value }, () => {
    toast(keys.length ? 'Claude saved' : 'Claude keys removed');
    refreshStatus();
  });
});

$('saveGroq').addEventListener('click', () => {
  const keys = readKeys(['gk1', 'gk2', 'gk3']);
  chrome.storage.sync.set({ groqKeys: keys, groqModel: $('groqModelSelect').value }, () => {
    toast(keys.length ? 'Groq saved' : 'Groq keys removed');
    refreshStatus();
  });
});

// Tests only the named provider (no fallback), so a passing test means
// that provider really works.
async function testProvider(provider, ids, btn, settings) {
  const keys = readKeys(ids);
  if (!keys.length) { toast(`Add a ${provider === 'claude' ? 'Claude' : 'Groq'} key first`, true); return; }
  await chrome.storage.sync.set({ [provider === 'claude' ? 'anthropicKeys' : 'groqKeys']: keys, ...settings });
  btn.disabled = true; btn.textContent = 'Testing…';
  const started = performance.now();
  const res = await chrome.runtime.sendMessage({
    type: 'AI_REQUEST',
    payload: { prompt: 'Reply with OK.', systemPrompt: 'Reply with only "OK".', forceProvider: provider, maxTokens: 64 }
  }).catch(e => ({ error: e.message }));
  btn.disabled = false; btn.textContent = 'Test';
  if (res?.error) toast(res.error, true);
  else toast(`Connected · ${((performance.now() - started) / 1000).toFixed(1)}s`);
  refreshStatus();
}
$('testClaude').addEventListener('click', e => testProvider('claude', ['ck1', 'ck2'], e.currentTarget, { model: $('claudeModelSelect').value }));
$('testGroq').addEventListener('click', e => testProvider('groq', ['gk1', 'gk2', 'gk3'], e.currentTarget, { groqModel: $('groqModelSelect').value }));

// ── Creativity ──────────────────────────────────────────────────────────

$('tempRange').addEventListener('input', function () {
  $('tempVal').textContent = (this.value / 10).toFixed(1);
});
$('saveTemp').addEventListener('click', () => {
  chrome.storage.sync.set({ temperature: parseFloat($('tempRange').value) / 10 }, () => toast('Creativity saved'));
});

// ── CV Generator ─────────────────────────────────────────────────────────
// Writes a full structured CV via the same AI_REQUEST pipeline everything
// else in this extension uses, then hands the data off to cv.html (a
// bundled extension page opened in a new tab) to render and print-to-PDF.
// No PDF library, no new network host -- just the browser's own native
// print dialog, which produces a real PDF identically in Chrome and Firefox.

document.getElementById('generateCv').addEventListener('click', async () => {
  const btn = document.getElementById('generateCv');
  const statusEl = document.getElementById('cvStatus');

  const name = document.getElementById('cv-name').value.trim();
  const title = document.getElementById('cv-title').value.trim();
  const skills = document.getElementById('cv-skills').value.trim();
  const years = document.getElementById('cv-years').value.trim();
  const creds = document.getElementById('cv-creds').value.trim();
  const notes = document.getElementById('cv-notes').value.trim();

  if (!name || !skills) {
    statusEl.className = 'status err';
    statusEl.textContent = 'Add your name and skills to generate a CV.';
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Writing your CV…';
  statusEl.className = 'status';
  statusEl.textContent = '';

  try {
    const prompt = `Write a complete, professional freelance CV for: ${name}${title ? `, working as a ${title}` : ''}.
Core skills/services they offer: ${skills}
${years ? `Years of experience: ${years}` : 'Years of experience: not specified — write generally without inventing a specific number.'}
${creds ? `Real certifications/education to include, verbatim, do not embellish beyond what's given: ${creds}` : 'No certifications/education were provided — use exactly the string "Available upon request" for the education field, do not invent any credential, course, or certification.'}
${notes ? `Additional context to weave in naturally where relevant: ${notes}` : ''}

Return ONLY valid JSON with these exact keys:
{
  "profile": "3-4 sentence professional summary paragraph — versatile, capable, adaptable tone, written in third person, no first-person 'I'",
  "coreServices": ["...", "...", "... 10-15 short service/skill phrases, comma-list style, matching the specific skills given"],
  "technicalSkills": ["...", "...", "... 10-15 short specific skill/tool phrases distinct from coreServices — more granular/technical"],
  "experienceHeading": "A short freelance role title, e.g. 'Freelance ${title || 'Specialist'}'",
  "experienceSummary": "1 paragraph describing the general nature of their work, project types, and working style — professional, third person",
  "serviceExpertise": [
    { "category": "Short category name", "description": "1 sentence listing specific things covered in this category" },
    { "category": "...", "description": "..." },
    { "category": "...", "description": "..." }
  ],
  "strengths": ["...", "... 10-12 short professional strength words/phrases, e.g. Attention to Detail, Reliability, Adaptability"],
  "toolsPlatforms": ["...", "... 10-15 real tools/platforms relevant to the skills given"],
  "education": "${creds ? 'formatted from what was given' : 'Available upon request'}",
  "languages": "${notes.toLowerCase().includes('language') ? 'drawn from the notes given' : 'English, Professional Working Proficiency.'}",
  "availability": "${notes.toLowerCase().includes('availab') ? 'drawn from the notes given' : 'Available for freelance, contract, and long term remote projects worldwide.'}"
}

WRITING STYLE:
- Confident, professional, third-person throughout — no "I" or "my."
- Concrete and specific over vague and impressive — real skill/tool names beat generic adjectives like "professional" or "amazing."
- serviceExpertise categories should be genuinely derived from the skills given, not generic filler categories.
- Never fabricate a specific credential, certification, institution, or number that wasn't provided.
- JSON only, no markdown, no commentary.`;

    const res = await chrome.runtime.sendMessage({
      type: 'AI_REQUEST',
      payload: { prompt, systemPrompt: 'You write polished, professional freelance CVs.', temperature: 0.8, schema: FAI_SCHEMAS.cv, effort: 'medium' }
    });
    if (res.error) throw new Error(res.error);

    let cv = null;
    try { cv = JSON.parse(res.result); } catch {
      try { cv = JSON.parse(res.result.match(/\{[\s\S]*\}/)?.[0]); } catch {}
    }
    if (!cv) throw new Error('Could not read the generated CV. Try again.');
    if (!cv?.profile || !Array.isArray(cv.coreServices)) throw new Error('The CV came back incomplete. Try again.');

    await chrome.storage.local.set({
      faiCvData: { name, title, ...cv, generatedAt: Date.now() }
    });

    chrome.tabs.create({ url: chrome.runtime.getURL('cv.html') });
    statusEl.className = 'status ok';
    statusEl.textContent = 'CV opened in a new tab.';
    refreshStatus();
  } catch (e) {
    statusEl.className = 'status err';
    statusEl.textContent = e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Generate CV';
  }
});
