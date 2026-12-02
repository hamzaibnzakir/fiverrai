const GIG_PATTERN     = /fiverr\.com\/users\/[^/]+\/manage_gigs/;
const PROFILE_PATTERN = /fiverr\.com\/sellers\/[^/]+\/edit/;

let faiKeywords = '';
let faiEnabled = true;
let faiResearchEnabled = true;
let faiWebResearch = true;
let faiTypingSpeed = 'natural'; // 'natural' | 'fast'
let _faiStop = false;

// Appended to the prose-writing prompts so output reads like a real seller
// wrote it, not an AI template. Kept in one place so the "voice" stays
// consistent across title, description, FAQs, bio, and work-experience.
const HUMAN_VOICE = `

WRITE LIKE A REAL PERSON, NOT AN AI:
- Use natural contractions (I'll, you're, it's, don't) and vary sentence length — mix short punchy lines with longer ones.
- Never open two sentences the same way, and don't line every point up in the same rhythm.
- Ban these AI-cliché words/phrases entirely: elevate, unleash, seamless, seamlessly, dive in, in today's fast-paced world, take it to the next level, unlock, robust, cutting-edge, game-changer, leverage, tailored solutions, top-notch, harness, embark, realm, professional, amazing, high-quality, world-class, innovative, passionate, dedicated.
- Be concrete and specific over vague and impressive — real tool names, real numbers, real outcomes beat adjectives. If a sentence would work with the word "professional" or "amazing" deleted and no replacement, it's filler — cut it or replace it with something that actually describes the deliverable.
- CLARITY BEATS CLEVERNESS: a buyer skims this in seconds. If a phrase needs a second read to understand what they'd get, rewrite it plainly. Varying rhythm and word choice is good; being vague, cute, or ambiguous to sound "different" is not — every sentence should be instantly understandable on first read even as it avoids sounding templated.
- A little natural imperfection (a casual aside, a direct "here's the deal") reads more human than flawless corporate polish.`;

chrome.storage.local.get(['faiKeywords', 'faiEnabled', 'faiResearch', 'faiWebResearch', 'faiTypingSpeed'], (data) => {
  faiKeywords = data.faiKeywords || '';
  faiEnabled = data.faiEnabled !== false;
  faiResearchEnabled = data.faiResearch !== false;
  faiWebResearch = data.faiWebResearch !== false;
  faiTypingSpeed = data.faiTypingSpeed || 'natural';
});

function getProfile() {
  return new Promise(r => chrome.storage.local.get(['faiName', 'faiYears', 'faiCountry'], r));
}

// Import from localStorage if fetch-lists.js just ran (saved there as bridge)
(function importLocalStorage() {
  try {
    const c = JSON.parse(localStorage.getItem('faiCompanies') || 'null');
    const s = JSON.parse(localStorage.getItem('faiSkills')    || 'null');
    if (c?.length > 0 || s?.length > 0) {
      const data = {};
      if (c?.length > 0) data.faiCompanies = c;
      if (s?.length > 0) data.faiSkills    = s;
      chrome.storage.local.set(data);
      localStorage.removeItem('faiCompanies');
      localStorage.removeItem('faiSkills');
    }
  } catch (e) {}
})();

// Load bundled lists from data/*.json — only if storage is empty (never overwrites fetched data)
async function loadBundledLists() {
  try {
    const existing = await new Promise(r => chrome.storage.local.get(['faiCompanies', 'faiSkills'], r));
    const needCompanies = !existing.faiCompanies?.length;
    const needSkills    = !existing.faiSkills?.length;
    if (!needCompanies && !needSkills) return;

    const [cRes, sRes] = await Promise.all([
      fetch(chrome.runtime.getURL('data/companies.json')),
      fetch(chrome.runtime.getURL('data/skills.json')),
    ]);
    const companies = await cRes.json();
    const skills    = await sRes.json();
    const toSet = {};
    if (needCompanies && companies?.length > 0) toSet.faiCompanies = companies;
    if (needSkills    && skills?.length > 0)    toSet.faiSkills    = skills;
    if (Object.keys(toSet).length) await new Promise(r => chrome.storage.local.set(toSet, r));
  } catch (e) {}
}
loadBundledLists();

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') {
    if (changes.faiKeywords) faiKeywords = changes.faiKeywords.newValue || '';
    if (changes.faiEnabled !== undefined) {
      faiEnabled = changes.faiEnabled.newValue !== false;
      applyEnabledState();
    }
    if (changes.faiResearch !== undefined) {
      faiResearchEnabled = changes.faiResearch.newValue !== false;
    }
    if (changes.faiWebResearch !== undefined) faiWebResearch = changes.faiWebResearch.newValue !== false;
    if (changes.faiTypingSpeed !== undefined) faiTypingSpeed = changes.faiTypingSpeed.newValue || 'natural';
  }
});

function applyEnabledState() {
  document.querySelectorAll('.fai-field-btn').forEach(b => {
    b.style.display = faiEnabled ? '' : 'none';
  });
  if (faiEnabled) scanAndInject();
}

// ── Anti-detection ────────────────────────────────────────────────────────────

function rand(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function sleep(ms) { return _faiStop ? Promise.resolve() : new Promise(r => setTimeout(r, ms)); }
function isFast() { return faiTypingSpeed === 'fast'; }
function humanDelay() { return sleep(isFast() ? rand(80, 160) : rand(400, 900)); }

// QWERTY neighbour map — used to make the occasional typo believable (you
// almost always mis-hit an adjacent key, not a random one).
const _KEY_ADJ = {
  a:'qwsz', b:'vghn', c:'xdfv', d:'serfcx', e:'wsdr', f:'drtgvc', g:'ftyhbv',
  h:'gyujnb', i:'ujko', j:'huikmn', k:'jiolm', l:'kop', m:'njk', n:'bhjm',
  o:'iklp', p:'ol', q:'wa', r:'edft', s:'awedxz', t:'rfgy', u:'yhji',
  v:'cfgb', w:'qase', x:'zsdc', y:'tghu', z:'asx',
};
function _typoFor(ch) {
  const lower = ch.toLowerCase();
  const near = _KEY_ADJ[lower];
  if (!near) return null;
  const pick = near[Math.floor(Math.random() * near.length)];
  return (ch !== lower) ? pick.toUpperCase() : pick; // preserve caps
}

// Per-character delay: slower on word gaps, and a real "breath" after
// sentence/clause punctuation, so the cadence isn't robotically even.
function _charDelay(ch, prev) {
  if (isFast()) return rand(8, 22);
  let d = rand(55, 145);
  if (ch === ' ') d += rand(10, 70);
  if (/[.!?]/.test(prev)) d += rand(180, 420);
  else if (/[,;:]/.test(prev)) d += rand(90, 240);
  return d;
}

// Types like a person: adjacent-key typos that get noticed and back-spaced,
// uneven rhythm, and occasional short "thinking" pauses. Every character is
// dispatched with real keydown/input/keyup events so Fiverr's React app
// registers it as genuine user input (same reason humanType existed before).
async function humanType(el, text) {
  el.focus();
  await sleep(rand(120, 260));
  const proto = el.tagName === 'INPUT' ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
  const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  const setVal = v => { nativeSetter ? nativeSetter.call(el, v) : (el.value = v); };

  setVal('');
  el.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(rand(50, 110));

  const emit = (val, key, extra) => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    setVal(val);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    if (extra) el.dispatchEvent(extra);
    el.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
  };

  let current = '';
  let prev = '';
  for (const char of text) {
    if (_faiStop) break;

    // ~4% of letters: fat-finger an adjacent key, pause, then correct it.
    if (!isFast() && /[a-z]/i.test(char) && Math.random() < 0.04) {
      const wrong = _typoFor(char);
      if (wrong) {
        current += wrong;
        emit(current, wrong, new InputEvent('input', { inputType: 'insertText', data: wrong, bubbles: true }));
        await sleep(rand(110, 280));                     // notice it
        current = current.slice(0, -1);                  // backspace
        emit(current, 'Backspace', new InputEvent('input', { inputType: 'deleteContentBackward', bubbles: true }));
        await sleep(rand(70, 180));
      }
    }

    current += char;
    emit(current, char, new InputEvent('input', { inputType: 'insertText', data: char, bubbles: true }));
    if (_faiTyping) Studio.typed(current, _faiTyping.sweet);

    await sleep(_charDelay(char, prev));
    if (!isFast() && Math.random() < 0.035) await sleep(rand(200, 560)); // mid-thought pause
    prev = char;
  }

  el.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(rand(70, 150));
  el.dispatchEvent(new Event('blur', { bubbles: true }));
}

// Studio meter + field highlight around a typing run.
let _faiTyping = null;
function startTyping(label, limit, sweet, el) {
  _faiTyping = { sweet };
  Studio.typing(label, { limit, sweet });
  markTarget(el, true);
  el?.scrollIntoView?.({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function stopTyping(el) {
  _faiTyping = null;
  markTarget(el, false);
}
async function typeIntoField(el, text, label, limit, sweet) {
  startTyping(label, limit, sweet, el);
  try { await humanType(el, text); } finally { stopTyping(el); }
}

async function typeTag(input, tag) {
  await humanType(input, tag);
  await sleep(rand(150, 280));
  ['keydown', 'keypress', 'keyup'].forEach(e =>
    input.dispatchEvent(new KeyboardEvent(e, { key: 'Enter', keyCode: 13, which: 13, bubbles: true }))
  );
  await sleep(rand(280, 500));
  if (input.value.trim()) {
    ['keydown', 'keypress', 'keyup'].forEach(e =>
      input.dispatchEvent(new KeyboardEvent(e, { key: ',', keyCode: 188, which: 188, bubbles: true }))
    );
    const ns = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    ns ? ns.call(input, '') : (input.value = '');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(rand(200, 380));
  }
}

// ── Groq ──────────────────────────────────────────────────────────────────────

function getKeywords() {
  if (GIG_PATTERN.test(location.href)) {
    const inp = document.getElementById('fai-gig-niche');
    // Use bar value if present, otherwise fall back to sessionStorage (persisted from earlier page)
    return (inp ? inp.value.trim() : '') || sessionStorage.getItem('faiGigNiche') || '';
  }
  return faiKeywords;
}

// Floating status pill (bottom-right). Shows what the extension is doing on
// multi-step fills (FAQs, requirements, packages) where a button label alone
// can't keep up, and surfaces errors the old no-op setMsg() swallowed.
let _faiToastTimer;
function setMsg(text, kind = 'info') {
  if (!text) return;
  let el = document.getElementById('fai-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'fai-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.className = `fai-toast fai-toast--${kind} fai-toast--show`;
  el.textContent = text;
  clearTimeout(_faiToastTimer);
  if (kind !== 'info') _faiToastTimer = setTimeout(() => el.classList.remove('fai-toast--show'), 3200);
}

function isVisible(el) {
  return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
}

// opts: { schema, effort, maxTokens }
//   schema — one of FAI_SCHEMAS (structured output, always-valid JSON)
//   effort — 'low' (default, short copy) | 'medium' (long structured copy)
async function ask(prompt, system, temperature, opts = {}) {
  const res = await chrome.runtime.sendMessage({
    type: 'AI_REQUEST',
    payload: { prompt, systemPrompt: system, temperature, ...opts }
  });
  if (!res) throw new Error('Extension was reloaded — refresh this page');
  if (res.error) throw new Error(res.error);
  return res.result;
}

// Parses model JSON. With structured outputs the text is already pure JSON;
// the regex fallback covers an older model that ignored the schema.
function parseJSON(raw, kind = 'object') {
  try { return JSON.parse(raw); } catch {}
  const m = raw.match(kind === 'array' ? /\[[\s\S]*\]/ : /\{[\s\S]*\}/);
  try { return m ? JSON.parse(m[0]) : null; } catch { return null; }
}

// ── Live market research ────────────────────────────────────────────────
// Pulls what's actually ranking on Fiverr for the current niche RIGHT NOW —
// real gig titles, tags, and package prices — straight from Fiverr's own
// search-results page, same-origin, under the seller's normal logged-in
// session. One request per research call (not a crawl), cached per-niche
// for 30 minutes, so behaviorally this looks exactly like the seller
// running one manual search — nothing that reads as scraping abuse.
//
// IMPORTANT CAVEAT: Fiverr's page markup isn't something we can inspect
// from outside a live session, so the parsing below is deliberately
// defensive — it tries a JSON-hydration strategy first, then a DOM-pattern
// fallback, and if BOTH come back empty it just returns null. Every caller
// treats null as "no live data available" and falls back to the exact
// generation behavior this extension had before this feature existed.
// This needs one real test pass on fiverr.com to confirm which strategy
// actually fires — see console.debug('[fai-research]', ...) breadcrumbs
// below if you need to debug which path matched.

const RESEARCH_TTL_MS = 30 * 60 * 1000; // 30 minutes

function researchCacheKey(kw) { return `faiResearch:${kw.toLowerCase().trim()}`; }

function getCachedResearch(kw) {
  try {
    const raw = sessionStorage.getItem(researchCacheKey(kw));
    if (!raw) return undefined;
    const cached = JSON.parse(raw);
    if (Date.now() - cached.ts > RESEARCH_TTL_MS) return undefined;
    return cached.data; // may be null (a previous attempt found nothing) or a brief object
  } catch { return undefined; }
}

function setCachedResearch(kw, data) {
  try { sessionStorage.setItem(researchCacheKey(kw), JSON.stringify({ ts: Date.now(), data })); } catch {}
}

// Heuristically walks an arbitrary JSON tree looking for gig-shaped objects
// (a title-like string field + a price-like numeric field) without needing
// to know Fiverr's exact schema in advance — same philosophy as this file's
// existing extractStringArrays() used for the skills/companies lists.
function mineJsonForGigs(node, out = [], depth = 0) {
  if (depth > 8 || out.length >= 60 || !node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) mineJsonForGigs(item, out, depth + 1);
    return out;
  }
  const keys = Object.keys(node);
  const titleKey = keys.find(k => /title|gigTitle|name/i.test(k) && typeof node[k] === 'string' && node[k].length > 8 && node[k].length < 150);
  const priceKey = keys.find(k => /price|cost|startingPrice|packagePrice/i.test(k) &&
    (typeof node[k] === 'number' || (typeof node[k] === 'string' && /^\$?\d/.test(node[k]))));
  if (titleKey && priceKey) {
    const rawPrice = node[priceKey];
    const price = typeof rawPrice === 'number' ? rawPrice : parseFloat(String(rawPrice).replace(/[^0-9.]/g, ''));
    if (price && price > 0 && price < 100000) out.push({ title: node[titleKey], price });
  }
  for (const k of keys) mineJsonForGigs(node[k], out, depth + 1);
  return out;
}

// DOM fallback: look for "$NN"-shaped price text near a link/heading inside
// a gig-card-ish element. Resilient to class-name changes since it doesn't
// depend on any specific selector, only on the visible price/title pattern.
function mineDomForGigs(doc) {
  const results = [];
  const priceRe = /\$\s?\d{1,4}/;
  const candidates = [...doc.querySelectorAll('a[href*="/gigs/"], a[href*="gig_id"], article, li')];
  for (const el of candidates) {
    const text = (el.textContent || '').trim();
    const priceMatch = text.match(priceRe);
    if (!priceMatch) continue;
    const titleEl = el.querySelector('h1,h2,h3,h4,p,span');
    const title = (titleEl?.textContent || '').trim().slice(0, 140);
    if (!title || title.length < 8) continue;
    const price = parseInt(priceMatch[0].replace(/[^\d]/g, ''), 10);
    if (!price || price < 3 || price > 100000) continue;
    results.push({ title, price });
    if (results.length >= 40) break;
  }
  return results;
}

function median(nums) {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

const RESEARCH_STOPWORDS = new Set(['the','a','an','and','or','for','with','to','of','in','on','i','will','your','you','my','is','are','from','by']);
function topTerms(titles, n = 8) {
  const freq = {};
  for (const t of titles) {
    for (const w of t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)) {
      if (w.length < 3 || RESEARCH_STOPWORDS.has(w)) continue;
      freq[w] = (freq[w] || 0) + 1;
    }
  }
  return Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, n).map(([w]) => w);
}

// Single same-origin fetch of Fiverr's own search results for the niche —
// functionally identical to the seller typing a search and hitting enter.
async function fetchFiverrGigs(kw) {
  const url = `https://www.fiverr.com/search/gigs?query=${encodeURIComponent(kw)}`;
  const res = await fetch(url, { credentials: 'include' });
  if (!res.ok) return [];
  const html = await res.text();

  // Strategy 1: embedded hydration JSON (try the common variable names).
  for (const re of [
    /window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/,
    /window\.__NUXT__\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/,
    /<script[^>]*id=["']perseus-initial-props["'][^>]*>([\s\S]*?)<\/script>/,
  ]) {
    const m = html.match(re);
    if (!m) continue;
    try {
      const data = JSON.parse(m[1]);
      const mined = mineJsonForGigs(data);
      if (mined.length) { console.debug('[fai-research] matched via JSON hydration', mined.length); return mined; }
    } catch { /* try next strategy */ }
  }

  // Strategy 2: parse the returned HTML as a DOM and pattern-match visible cards.
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const mined = mineDomForGigs(doc);
    if (mined.length) console.debug('[fai-research] matched via DOM fallback', mined.length);
    return mined;
  } catch {
    return [];
  }
}

// ── Autocomplete-based keyword signal ───────────────────────────────────
// A second, more authoritative signal alongside the search-results scrape
// above: Fiverr's own site search box autocomplete reflects actual
// aggregated buyer search behavior (what people really type), rather than
// "words sellers happened to use in titles." This deliberately never
// guesses at a specific API endpoint URL — it reuses this file's existing
// generic fetch/XHR interceptor (injectApiInterceptor/waitForCapture, the
// same mechanism fetchSkills/fetchCompanies already use) and just listens
// for whatever request Fiverr's own search box naturally fires when text
// is typed into it. If the search box isn't found on this page, or nothing
// fires in time, this resolves to null — like every other piece of
// researchMarket(), it can never throw or break generation.
function findSiteSearchInput() {
  const candidates = [...document.querySelectorAll('input[type="search"], input[type="text"]')]
    .filter(el => isVisible(el) && (
      /search/i.test(el.getAttribute('placeholder') || '') ||
      /search/i.test(el.getAttribute('aria-label') || '') ||
      /search/i.test(el.getAttribute('name') || '') ||
      el.getAttribute('role') === 'searchbox'
    ));
  return candidates[0] || null;
}

async function fetchAutocompleteTerms(kw) {
  const input = findSiteSearchInput();
  if (!input) { console.debug('[fai-autocomplete] no search box found on this page'); return null; }

  const original = input.value;
  try {
    injectApiInterceptor();

    const capturePromise = waitForCapture((url, data) => {
      // Require the URL to actually look autocomplete-shaped first — this
      // interceptor sees EVERY network response on the page while it's
      // active, not just search-related ones, so matching on response
      // shape alone would risk grabbing an unrelated short string array
      // from something else happening on the page at the same time.
      if (!/suggest|autocomplete|typeahead|search_term|query/i.test(url)) return null;
      const arrays = extractStringArrays(data);
      const best = arrays.find(arr => arr.length) || null;
      return best;
    }, 4000);

    const ns = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    input.focus();
    ns?.call(input, kw);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));

    const terms = await capturePromise;
    if (!terms || !terms.length) { console.debug('[fai-autocomplete] no matching response captured'); return null; }

    console.debug('[fai-autocomplete] captured', terms.length, 'suggestions');
    return [...new Set(terms)].slice(0, 10);
  } catch (e) {
    console.debug('[fai-autocomplete] failed, degrading gracefully:', e.message);
    return null;
  } finally {
    // Always restore the search box exactly as it was — this must be
    // invisible to the seller and never leave stray text in Fiverr's own UI.
    try {
      const ns2 = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      ns2?.call(input, original);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
    } catch {}
  }
}

// Main entry point. Returns a market brief, or null if research is off,
// nothing was found, or the fetch/parse failed for any reason — callers
// must treat null as "proceed exactly like this feature doesn't exist."
async function researchMarket(kw, setStatus) {
  if (!faiResearchEnabled || !kw) return null;

  const cached = getCachedResearch(kw);
  if (cached !== undefined) return cached;

  try {
    setStatus?.('⟳ Researching market…');
    // All three signals are independent and run in parallel — one failing
    // never blocks the others.
    const [gigsResult, autocompleteResult, webResult] = await Promise.allSettled([
      fetchFiverrGigs(kw),
      fetchAutocompleteTerms(kw),
      fetchWebInsights(kw),
    ]);
    const gigs = gigsResult.status === 'fulfilled' ? gigsResult.value : [];
    const autocompleteTerms = autocompleteResult.status === 'fulfilled' ? autocompleteResult.value : null;
    const webInsights = webResult.status === 'fulfilled' ? webResult.value : '';

    if (!gigs.length && !autocompleteTerms && !webInsights) { setCachedResearch(kw, null); return null; }

    if (gigs.length) setStatus?.(`⟳ Found ${gigs.length} ranking gigs, analyzing…`);
    const prices = gigs.map(g => g.price).filter(Boolean);
    const brief = {
      count: gigs.length,
      medianPrice: prices.length ? median(prices) : null,
      minPrice: prices.length ? Math.min(...prices) : null,
      maxPrice: prices.length ? Math.max(...prices) : null,
      commonTerms: gigs.length ? topTerms(gigs.map(g => g.title)) : [],
      sampleTitles: gigs.slice(0, 8).map(g => g.title),
      autocompleteTerms: autocompleteTerms || [],
      webInsights: webInsights || '',
    };
    setCachedResearch(kw, brief);
    return brief;
  } catch (e) {
    console.debug('[fai-research] failed, degrading gracefully:', e.message);
    return null; // never block generation over this
  }
}

function forceRefreshResearch(kw) {
  try { sessionStorage.removeItem(researchCacheKey(kw)); } catch {}
  _forceWebRefresh = true;
}

// Groq browser-search layer: what buyers in this niche are asking for right
// now, which angles are trending, and pricing chatter — the things a single
// Fiverr search page can't show. Background caches it per niche for 6h, so
// it costs one research call per niche, not one per button. Returns '' when
// off, when no Groq key is set, or on any failure.
let _forceWebRefresh = false;
async function fetchWebInsights(kw) {
  if (!faiWebResearch) return '';
  const force = _forceWebRefresh;
  _forceWebRefresh = false;
  const res = await chrome.runtime.sendMessage({
    type: 'MARKET_RESEARCH',
    payload: {
      niche: kw,
      force,
      systemPrompt: 'You are a Fiverr market analyst. Be concrete and brief. Never invent numbers you did not find.',
      prompt: `Research the current Fiverr / freelance market for this service: "${kw}".
Search at most 3 times. Then reply with ONLY 4-6 short bullet lines (no intro, no sources list) covering:
- what buyers are specifically asking for in this niche right now
- angles, tools or deliverables that are trending or in demand
- typical price ranges you actually found, if any
- one common buyer complaint sellers can address in their gig copy`,
    },
  }).catch(() => null);
  const text = (res?.result || '').trim();
  return text.slice(0, 1200);
}

// Turns a market brief into extra prompt context. Empty string if no brief
// — so every ${marketContext(...)} call site is safe to use unconditionally.
function marketContext(brief) {
  if (!brief) return '';
  const lines = [];
  if (brief.autocompleteTerms?.length) lines.push(`- Fiverr's own search-box autocomplete suggestions for this term (reflects actual buyer search behavior, the strongest signal here): ${brief.autocompleteTerms.join(', ')}`);
  if (brief.medianPrice) lines.push(`- Live median price among top-ranking gigs right now: ~$${brief.medianPrice} (range $${brief.minPrice}-$${brief.maxPrice}, sampled from ${brief.count} current results)`);
  if (brief.commonTerms?.length) lines.push(`- Terms that repeat across top-ranking titles right now (weaker signal — reflects seller competition, not confirmed buyer demand): ${brief.commonTerms.join(', ')}`);
  if (brief.sampleTitles?.length) lines.push(`- A few real titles ranking right now (pattern reference only — never copy or closely mirror these): ${brief.sampleTitles.slice(0, 5).join(' | ')}`);
  if (brief.webInsights) lines.push(`- Web research on current buyer demand (qualitative, secondary to the Fiverr data above):\n${brief.webInsights}`);
  if (!lines.length) return '';
  return `\n\nLIVE MARKET RESEARCH (real data just pulled from Fiverr for this niche):\n${lines.join('\n')}\nPrefer the autocomplete suggestions over the title-frequency terms when they conflict — they reflect what buyers actually search, not just what competitors happened to write. Ground pricing in the real median above rather than guessing. Never copy the sample titles.`;
}

// Pick a random item so repeated generations for the same keyword take a different creative angle
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

// ── Think → write → check pipeline ───────────────────────────────────────────
//
// 1. RESEARCH  live Fiverr data for the niche (+ Groq web search), cached.
// 2. THINK     one planning call per niche, streamed so Studio can show the
//              model reasoning live. It decides the buyer, the exact search
//              keyword, the angle, proof points and price anchors. Every
//              field then writes to the same plan, so title, tags, packages
//              and description agree with each other.
// 3. WRITE     the field itself, with the plan + that field's researched
//              Fiverr rules (fields.js) + a strict JSON schema.
// 4. CHECK     fields.js validates the output (limits, keyword placement,
//              banned words, contact info…). Anything that fails goes back
//              for one targeted revision; anything still over a hard limit
//              is trimmed on a word boundary as a last resort.
// 5. TYPE      typed into Fiverr with a live character meter.

const STRATEGY_TTL_MS = 60 * 60 * 1000;
let _faiStreamPort = null;

function getDepth() {
  return new Promise(r => chrome.storage.sync.get(['thinkingDepth'], d => r(FAI_DEPTH[d.thinkingDepth] || FAI_DEPTH.balanced)));
}

function strategyKey(kw) { return `faiStrategy:${kw.toLowerCase().trim()}`; }
function getCachedStrategy(kw) {
  try {
    const c = JSON.parse(sessionStorage.getItem(strategyKey(kw)) || 'null');
    return c && Date.now() - c.ts < STRATEGY_TTL_MS ? c.data : null;
  } catch { return null; }
}
function setCachedStrategy(kw, data) {
  try { sessionStorage.setItem(strategyKey(kw), JSON.stringify({ ts: Date.now(), data })); } catch {}
}

// Streams a generation through the background worker. Reasoning deltas go
// to onReasoning as they arrive; resolves with the final answer text.
function streamAsk(payload, { onReasoning, onWait } = {}) {
  return new Promise((resolve, reject) => {
    const port = chrome.runtime.connect({ name: 'fai-stream' });
    _faiStreamPort = port;
    let settled = false;
    port.onMessage.addListener(m => {
      if (m.type === 'reasoning') onReasoning?.(m.delta);
      else if (m.type === 'wait') onWait?.(parseInt(m.delta, 10));
      else if (m.type === 'done') { settled = true; port.disconnect(); resolve(m.text); }
      else if (m.type === 'error') { settled = true; port.disconnect(); reject(new Error(m.error)); }
    });
    port.onDisconnect.addListener(() => {
      _faiStreamPort = null;
      if (!settled) reject(new Error(_faiStop ? 'Stopped' : 'Connection to the extension was lost — refresh the page'));
    });
    port.postMessage({ type: 'START', payload });
  });
}

function stopEverything() {
  _faiStop = true;
  try { _faiStreamPort?.disconnect(); } catch {}
}

async function getStrategy(kw, { force = false } = {}) {
  Studio.research(null, kw);
  const t0 = Date.now();
  const brief = await researchMarket(kw, null);
  if (!isFast()) await sleep(Math.max(0, 700 - (Date.now() - t0))); // let the scan read on screen
  Studio.research(brief, kw, faiResearchEnabled);
  // Give the research numbers time to count up before planning takes over
  // the panel; before this they were replaced the instant they arrived.
  await sleep(isFast() ? 350 : 1500);
  if (!force) {
    const cached = getCachedStrategy(kw);
    if (cached) {
      Studio.stage('plan', 'Using the plan for this niche');
      Studio.plan(cached);
      await sleep(isFast() ? 250 : 900);
      return cached;
    }
  }
  if (_faiStop) throw new Error('Stopped');

  const depth = await getDepth();
  const p = await getProfile();
  const who = [p.faiYears && `${p.faiYears} years of experience`, p.faiCountry && `based in ${p.faiCountry}`].filter(Boolean).join(', ');
  Studio.stage('plan', 'Thinking before writing');

  const prompt = `You are planning a Fiverr gig before any copy is written. The service: "${kw}".${who ? `\nThe seller: ${who}.` : ''}${marketContext(brief)}

Think it through properly first:
- Who actually buys this on Fiverr, and what exact words do they type into search?
- What do the ranking gigs all say, and where are they generic or vague?
- What is the buyer worried about (cost, speed, quality, being ghosted, revisions)?
- What concrete, truthful proof can this seller show (tools, file formats, process, turnaround)?
- How should three tiers be scoped and priced against the real market data above?

Then reply with ONLY this JSON, no markdown:
{
  "buyer": "who buys this, max 8 words",
  "pain": "their main problem in one short sentence",
  "promise": "the outcome they get, one short sentence",
  "primaryKeyword": "the 2-4 word phrase buyers actually search, lowercase",
  "secondaryKeywords": ["4-6 related search phrases, lowercase"],
  "angle": "what makes this gig different, max 12 words",
  "proof": ["3-5 concrete specifics to mention: tools, formats, steps, turnaround"],
  "tone": "2-3 words",
  "tierScope": { "basic": "what basic covers", "standard": "...", "premium": "..." },
  "priceAnchors": { "basic": 0, "standard": 0, "premium": 0 },
  "deliveryDays": { "basic": 0, "standard": 0, "premium": 0 },
  "avoid": ["3-5 overused phrases competitors use that this gig must not"]
}`;

  let raw;
  try {
    raw = await streamAsk(
      { prompt, reasoning: depth.plan, maxTokens: depth.planTokens, temperature: 0.6 },
      { onReasoning: d => Studio.reason(d), onWait: s => Studio.wait(s) }
    );
  } catch (e) {
    if (_faiStop) throw e;
    // Streaming unavailable — fall back to a normal call with a schema.
    raw = await ask(prompt, '', 0.6, { schema: FAI_SCHEMAS.strategy, effort: depth.plan, maxTokens: depth.planTokens });
  }
  let s = parseJSON(raw);
  if (!s?.primaryKeyword) {
    raw = await ask(prompt, '', 0.6, { schema: FAI_SCHEMAS.strategy, effort: 'low', maxTokens: 2500 });
    s = parseJSON(raw);
  }
  if (!s?.primaryKeyword) throw new Error('Planning step didn’t return a usable plan — try again');
  s.primaryKeyword = String(s.primaryKeyword).toLowerCase().trim();
  Studio.plan(s);
  setCachedStrategy(kw, s);
  await sleep(isFast() ? 300 : 1100); // let the plan land on screen
  return s;
}

function planBlock(s) {
  if (!s) return '';
  const list = a => (Array.isArray(a) ? a : []).filter(Boolean).join('; ');
  return `\n\nGIG PLAN (decided in the planning step — follow it):
- Buyer: ${s.buyer}. Their problem: ${s.pain}. What they get: ${s.promise}
- Primary keyword (use this exact phrase): "${s.primaryKeyword}"
- Secondary keywords: ${list(s.secondaryKeywords)}
- Angle: ${s.angle}
- Proof points you can use: ${list(s.proof)}
- Tone: ${s.tone}
- Never use these overused phrases: ${list(s.avoid)}`;
}

function rulesBlock(fieldKey, limit) {
  const spec = FAI_FIELDS.SPECS[fieldKey];
  return `\n\nFIVERR RULES FOR ${spec.label.toUpperCase()}${limit ? ` (this field's limit on the page: ${limit} characters)` : ''}:\n${spec.rules}`;
}

// Generates one field through write → check → (revise). Returns
// { value, checks }. `extract` pulls the field value out of the parsed JSON
// (or raw text); `task` is the field-specific brief.
async function writeField(fieldKey, kw, { task, schema, extract, limit, ctx = {}, temperature, maxTokens }) {
  const spec = FAI_FIELDS.SPECS[fieldKey];
  const strategy = await getStrategy(kw);
  if (_faiStop) throw new Error('Stopped');
  const depth = await getDepth();
  const checkCtx = { primaryKeyword: strategy.primaryKeyword, limit: limit || spec.max, ...ctx };

  Studio.writing(`Writing the ${spec.label.toLowerCase()}`, strategy);
  const system = task + planBlock(strategy) + rulesBlock(fieldKey, checkCtx.limit) + HUMAN_VOICE;
  const raw = await ask(`Service: ${kw}`, system, temperature, { schema, effort: depth.write, maxTokens });
  let value = extract(schema ? parseJSON(raw) : raw, raw);
  if (value == null) throw new Error(`The ${spec.label.toLowerCase()} came back empty — try again`);

  let checks = spec.check ? spec.check(value, checkCtx) : [];
  Studio.checks(checks, false);
  await sleep(isFast() ? 300 : 900);

  const failing = checks.filter(c => !c.ok);
  if (failing.length && !_faiStop) {
    Studio.checks(checks, true);
    const fix = `${system}\n\nYOUR DRAFT:\n${typeof value === 'string' ? value : JSON.stringify(value)}\n\nREVISE THE DRAFT. Keep everything that works and fix ONLY these problems:\n${failing.map(c => `- ${c.fix}`).join('\n')}\nReturn the full revised result in the same format.`;
    const raw2 = await ask(`Service: ${kw}`, fix, 0.4, { schema, effort: 'low', maxTokens });
    const v2 = extract(schema ? parseJSON(raw2) : raw2, raw2);
    if (v2 != null) {
      const checks2 = spec.check(v2, checkCtx);
      // Keep whichever version passes more checks.
      if (checks2.filter(c => c.ok).length >= checks.filter(c => c.ok).length) { value = v2; checks = checks2; }
    }
    Studio.checks(checks, false);
    await sleep(isFast() ? 300 : 900);
  }
  return { value, checks, strategy };
}

function passRate(checks) {
  const ok = checks.filter(c => c.ok).length;
  return `${ok}/${checks.length}`;
}

// Visual "being typed" marker on the Fiverr field.
function markTarget(el, on) {
  if (!el) return;
  el.classList.toggle('fai-typing-target', on);
}

function findByNearbyText(selector, pattern, maxDepth = 6) {
  const all = [...document.querySelectorAll('h3,h4,h5,p,label,div,span')];
  const heading = all.find(el => el.children.length === 0 && pattern.test(el.textContent.trim()));
  if (!heading) return null;
  let node = heading;
  for (let i = 0; i < maxDepth; i++) {
    node = node.parentElement;
    if (!node) break;
    const found = node.querySelector(selector);
    if (found && isVisible(found)) return found;
  }
  return null;
}

// ── Inline button factory ─────────────────────────────────────────────────────

// makeBtn(label, onClick) or makeBtn(label, studioLabel, onClick).
// onClick(kw, setStatus) may return { label, stats, target, note } for the
// Studio summary card.
function makeBtn(label, studioLabel, onClick) {
  if (typeof studioLabel === 'function') { onClick = studioLabel; studioLabel = null; }
  label = label.replace(/^◆\s*/, '');
  studioLabel = studioLabel || label.replace(/^(Generate|Write|Add)\s+/i, '');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'fai-field-btn';
  const text = document.createElement('span');
  btn.appendChild(text);
  const setText = (t, state = 'idle') => {
    text.textContent = t.replace(/^[⟳✓✗⚠◼]\s*/, '');
    btn.dataset.state = state;
  };
  setText(label);

  let running = false;
  const setStatus = (t) => { if (running) setText(t, 'running'); };
  const stop = () => {
    stopEverything();
    running = false;
    setText(label);
    Studio.fail('Stopped. Nothing after this point was typed.');
  };
  btn.run = async () => {
    if (running) { stop(); return; }
    const kw = getKeywords();
    if (!kw) {
      setText('Add a niche first', 'error');
      document.getElementById('fai-gig-niche')?.focus();
      setTimeout(() => setText(label), 2200);
      throw new Error('Add a niche first');
    }
    _faiStop = false;
    running = true;
    setText('Working… click to stop', 'running');
    Studio.open(studioLabel, { onStop: stop });
    try {
      const summary = await onClick(kw, setStatus);
      if (_faiStop) return;
      running = false;
      setText('Done', 'done');
      Studio.done({
        title: `${summary?.label || studioLabel} written`,
        stats: summary?.stats || [],
        note: summary?.note,
        target: summary?.target || btn,
      });
      setTimeout(() => { if (!running) setText(label); }, 2500);
    } catch (err) {
      running = false;
      if (_faiStop) return;
      setText(err.message.slice(0, 48), 'error');
      Studio.fail(err.message);
      setTimeout(() => { if (!running) setText(label); }, 4000);
      throw err;
    }
  };
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    btn.run().catch(() => {});
  });
  return btn;
}

// ── Gig niche bar (injected once at top of gig editor) ────────────────────────

function injectNicheBar() {
  if (document.getElementById('fai-niche-bar')) return;
  // First visible field of whichever gig step is open, so the bar (and the
  // "Fill this step" button) shows on every step, not just Overview.
  const anchor = (
    findTitleEl() ||
    document.querySelector('textarea[placeholder*="Name your package"]')?.closest('table') ||
    document.querySelector('.ql-toolbar') ||
    document.querySelector('textarea[placeholder*="Request necessary details" i]') ||
    document.querySelector('input[type="file"][accept*="image" i]')
  );
  if (!anchor) return;

  // Walk up until we find the editor column container (wider than 500px)
  let container = anchor;
  for (let i = 0; i < 12; i++) {
    if (!container.parentElement) break;
    container = container.parentElement;
    if (container.offsetWidth > 500) break;
  }

  const bar = document.createElement('div');
  bar.id = 'fai-niche-bar';
  bar.className = 'fai-niche-bar';
  bar.innerHTML = `
    <label for="fai-gig-niche">Gig niche</label>
    <input id="fai-gig-niche" type="text" autocomplete="off">
    <span id="fai-research-status">Used by every AI button on this gig</span>
    <button id="fai-refresh-research" type="button" title="Pull fresh market data and plan this niche again">Re-plan</button>
    <button id="fai-fill-step" type="button">Fill this step</button>
  `;
  container.before(bar);

  // Runs every AI button on the current step, top to bottom. The plan is
  // made once and reused, so the later fields go quickly.
  bar.querySelector('#fai-fill-step').addEventListener('click', async (e) => {
    e.preventDefault();
    const fillBtn = e.currentTarget;
    const btns = [...document.querySelectorAll('.fai-field-btn')].filter(b => isVisible(b) && typeof b.run === 'function');
    if (!btns.length) return;
    fillBtn.disabled = true;
    try {
      for (const b of btns) {
        if (_faiStop && b !== btns[0]) break;
        await b.run();
        await sleep(isFast() ? 300 : 900);
      }
    } catch { /* the failing button already shows its error */ }
    fillBtn.disabled = false;
  });

  // Rotate placeholder examples
  const nicheInput = bar.querySelector('#fai-gig-niche');
  const statusEl = bar.querySelector('#fai-research-status');
  const refreshBtn = bar.querySelector('#fai-refresh-research');

  refreshBtn.addEventListener('click', async (e) => {
    e.preventDefault();
    const kw = getKeywords();
    if (!kw) { statusEl.textContent = 'Type a niche first'; setTimeout(() => { statusEl.textContent = 'Used by every AI button on this gig'; }, 2000); return; }
    forceRefreshResearch(kw);
    try { sessionStorage.removeItem(strategyKey(kw)); } catch {}
    refreshBtn.disabled = true;
    const brief = await researchMarket(kw, (t) => { statusEl.textContent = t; });
    refreshBtn.disabled = false;
    if (!brief) {
      statusEl.textContent = 'No live market data found for this niche';
    } else {
      const parts = [];
      if (brief.count) parts.push(`${brief.count} live gigs`);
      if (brief.medianPrice) parts.push(`~$${brief.medianPrice} median`);
      if (brief.autocompleteTerms?.length) parts.push(`${brief.autocompleteTerms.length} search suggestions`);
      if (brief.webInsights) parts.push('web insights');
      statusEl.textContent = parts.length ? `Market data: ${parts.join(', ')}` : 'Market data refreshed';
    }
    setTimeout(() => { statusEl.textContent = 'Used by every AI button on this gig'; }, 4000);
  });

  // Restore saved niche for this gig session
  const saved = sessionStorage.getItem('faiGigNiche');
  if (saved) nicheInput.value = saved;

  // Persist on every keystroke so it survives wizard page navigation
  nicheInput.addEventListener('input', () => {
    sessionStorage.setItem('faiGigNiche', nicheInput.value);
  });

  const examples = [
    'logo design, branding, vector art',
    'algo trading bot, MT5, Pine Script',
    'wordpress site, landing page, Elementor',
    'video editing, YouTube shorts, reels',
    'python automation, web scraping, API',
    'mobile app, React Native, Flutter',
    'SEO articles, blog writing, copywriting',
    'dropshipping, Shopify, product listing',
    'voiceover, podcast editing, audio',
    'UI/UX design, Figma, prototyping',
  ];
  let _ni = 0;
  nicheInput.placeholder = `e.g. ${examples[0]}`;
  setInterval(() => {
    if (nicheInput.value) return;
    _ni = (_ni + 1) % examples.length;
    nicheInput.placeholder = `e.g. ${examples[_ni]}`;
  }, 3000);
}

// ── Page 1: Overview ──────────────────────────────────────────────────────────

function findTitleEl() {
  return document.querySelector('textarea[placeholder*="I will"]') ||
    document.querySelector('input[placeholder*="I will"]') ||
    document.querySelector('textarea[maxlength="80"]') ||
    document.querySelector('input[maxlength="80"]');
}

function titleLimit(el) {
  // Fiverr's 80 includes the 6-character "I will" prefix the field shows.
  const live = FAI_FIELDS.liveLimit(el, 80);
  return live >= 80 ? live - 6 : live;
}

async function genTitle(kw, titleEl = findTitleEl()) {
  if (!titleEl) throw new Error('Title field not found on this step');
  const limit = titleLimit(titleEl);
  const angle = pick([
    'After the keyword, add a strong, specific outcome the buyer gets.',
    'After the keyword, name the exact tool, platform or method.',
    'After the keyword, say who it is for, if that sharpens it.',
    'After the keyword, add one concrete scope detail (format, count or deliverable).',
    'After the keyword, add the differentiator from the plan.',
  ]);
  const { value, checks } = await writeField('title', kw, {
    limit,
    temperature: 0.9,
    maxTokens: 2500,
    task: `Write a Fiverr gig title. Reply with ONLY the title text, no quotes.
Correct pattern: "[primary keyword] + [specific detail]" — e.g. "design a modern Shopify store with a custom theme", not "boost your sales with a custom Shopify store" (keyword buried).
${angle}
A concrete detail beats an impressive-sounding adjective every time.`,
    extract: (_, raw) => {
      const t = String(raw || '').split('\n').map(x => x.trim()).filter(Boolean)[0] || '';
      return t.replace(/^["'“”]+|["'“”]+$/g, '').replace(/^i will\s+/i, '').trim() || null;
    },
  });
  const text = FAI_FIELDS.clamp(value, limit);
  await typeIntoField(titleEl, text, 'Gig title', limit, FAI_FIELDS.SPECS.title.sweet);
  return { label: 'Title', stats: [[`${text.length}/${limit}`, 'characters'], [passRate(checks), 'checks passed']], target: titleEl };
}

function findTagEl() {
  return findByNearbyText('input', /positive keywords/i) ||
    findByNearbyText('input', /5 tags maximum/i) ||
    document.querySelector('input[placeholder*="tag" i]');
}

async function genTags(kw, tagEl = findTagEl()) {
  if (!tagEl) throw new Error('Tags field not found on this step');
  const { value, checks } = await writeField('tags', kw, {
    schema: FAI_SCHEMAS.tags,
    maxTokens: 2500,
    task: `Write exactly 5 Fiverr search tags for this gig. Return JSON: {"tags": ["...", "...", "...", "...", "..."]}.
Use the primary keyword as one tag and the secondary keywords from the plan as the base for the rest. Think about how a buyer searches, not how a seller titles.`,
    extract: (d) => Array.isArray(d?.tags) ? d.tags.map(t => String(t).toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim()) : null,
  });
  const tags = [...new Set(value.map(t => FAI_FIELDS.clamp(t, 20)).filter(Boolean))].slice(0, 5);
  startTyping('Search tags', null, null, tagEl);
  for (const tag of tags) { if (_faiStop) break; await typeTag(tagEl, tag); await humanDelay(); }
  stopTyping(tagEl);
  return { label: 'Tags', stats: [[String(tags.length), 'tags added'], [`${Math.max(...tags.map(t => t.length))}/20`, 'longest tag'], [passRate(checks), 'checks passed']], target: tagEl };
}

function injectPage1() {
  injectNicheBar();
  const titleEl = findTitleEl();
  if (titleEl && !titleEl.dataset.faiDone) {
    titleEl.dataset.faiDone = '1';
    const btn = makeBtn('Write title', 'Gig title', (kw) => genTitle(kw));
    titleEl.closest('div')?.after(btn);
  }
  const tagEl = findTagEl();
  if (tagEl && !tagEl.dataset.faiDone) {
    tagEl.dataset.faiDone = '1';
    const btn = makeBtn('Write tags', 'Search tags', (kw) => genTags(kw));
    tagEl.closest('div')?.after(btn);
  }
}

// ── Page 2: Pricing ───────────────────────────────────────────────────────────

async function genPackages(kw) {
  const names = [...document.querySelectorAll('textarea[placeholder*="Name your package"]')].filter(isVisible).slice(0, 3);
  if (!names.length) throw new Error('Package fields not found — scroll to the pricing table first');
  const descEls = [...document.querySelectorAll('textarea[placeholder*="Describe the details"]')].filter(isVisible).slice(0, 3);
  const nameLimit = FAI_FIELDS.liveLimit(names[0], FAI_FIELDS.SPECS.packageName.max);
  const descLimit = FAI_FIELDS.liveLimit(descEls[0], FAI_FIELDS.SPECS.packages.max);

  const { value, checks } = await writeField('packages', kw, {
    schema: FAI_SCHEMAS.packages,
    limit: descLimit,
    ctx: { nameLimit },
    maxTokens: 4000,
    task: `Create the 3 Fiverr packages for this gig. Return ONLY JSON:
{ "basic": { "name": "...", "description": "...", "price": 0 }, "standard": {...}, "premium": {...} }
Use the plan's tier scope and price anchors (they are grounded in the live market data). Basic = minimal, standard = full job, premium = everything plus extras.
Descriptions lead with the concrete deliverable, e.g. "A custom logo with 2 revisions and the source file" — not "This Starter package includes…".`,
    extract: (d) => {
      const inner = d?.packages || d;
      if (!inner) return null;
      const lower = {};
      for (const k of Object.keys(inner)) lower[k.toLowerCase()] = inner[k];
      return lower.basic && lower.standard && lower.premium ? lower : null;
    },
  });

  const prices = [...document.querySelectorAll('input[type="number"], input[type="text"]')]
    .filter(el => el.closest('td, [class*="price"]') && isVisible(el)).slice(0, 3);
  const tiers = ['basic', 'standard', 'premium'];
  for (let i = 0; i < 3; i++) {
    if (_faiStop) break;
    const pkg = value[tiers[i]];
    if (!pkg) continue;
    if (names[i]) await typeIntoField(names[i], FAI_FIELDS.clamp(pkg.name, nameLimit), `${cap(tiers[i])} name`, nameLimit);
    await humanDelay();
    if (descEls[i]) await typeIntoField(descEls[i], FAI_FIELDS.clamp(pkg.description, descLimit), `${cap(tiers[i])} description`, descLimit, FAI_FIELDS.SPECS.packages.sweet);
    await humanDelay();
    if (prices[i]) await typeIntoField(prices[i], String(Math.max(5, Math.round(Number(pkg.price) || 5))), `${cap(tiers[i])} price`);
    await humanDelay();
  }
  return {
    label: 'Packages',
    stats: [[`$${Math.round(value.basic.price)}–$${Math.round(value.premium.price)}`, 'price range'], [passRate(checks), 'checks passed'], ['3', 'tiers filled']],
    target: names[0],
  };
}

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

function injectPage2() {
  injectNicheBar();
  const nameFields = [...document.querySelectorAll('textarea[placeholder*="Name your package"]')].slice(0, 3);
  if (!nameFields.length) return;
  const anchor = nameFields[0].closest('table, div[class*="package"], section') || nameFields[0].closest('div');
  if (anchor && !anchor.dataset.faiDone) {
    anchor.dataset.faiDone = '1';
    anchor.before(makeBtn('Write packages', 'Packages', (kw) => genPackages(kw)));
  }
}

// ── Wait helpers ──────────────────────────────────────────────────────────────

async function waitFor(selector, timeout = 5000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const el = document.querySelector(selector);
    if (el && isVisible(el)) return el;
    await sleep(200);
  }
  return null;
}

async function waitGone(selector, timeout = 5000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const el = document.querySelector(selector);
    if (!el || !isVisible(el)) return true;
    await sleep(200);
  }
  return false;
}

// ── Page 3: Description & FAQ ─────────────────────────────────────────────────

async function genDescription(kw) {
  const editor = document.querySelector('.ql-editor[contenteditable="true"]');
  if (!editor) throw new Error('Description editor not found on this step');
  const limit = FAI_FIELDS.liveLimit(editor, FAI_FIELDS.SPECS.description.max);
  const hookStyle = pick([
    'a question the buyer is asking themselves, then a short confident reassurance',
    'a bold direct claim about the outcome, no question mark',
    'a short relatable pain point stated as fact',
    'a confident one-line promise of the result',
  ]);
  const whyStyle = pick([
    'start each with a concrete specific or number where truthful',
    'phrase each as a benefit to the buyer, addressed as "you"',
    'start each with a strong verb',
  ]);

  const { value: d, checks } = await writeField('description', kw, {
    schema: FAI_SCHEMAS.description,
    limit,
    temperature: 0.9,
    maxTokens: 4500,
    task: `Write the Fiverr gig description as JSON:
{ "hook": "...", "intro": "...", "develop": ["6 items"], "why": ["4 items"], "scope": "...", "closing": "...", "cta": "..." }
- hook: ${hookStyle}. 1-2 sentences, max 150 characters. Never start with "I". Name the buyer's specific problem or outcome from the plan.
- intro: 1-2 sentences about the buyer's situation and what they get. Max 180 characters.
- develop: exactly 6 concrete deliverables, 6-11 words each, using the plan's proof points. Vary the verbs.
- why: exactly 4 selling points, 6-10 words each — ${whyStyle}.
- scope: one matter-of-fact sentence on what's not included or is an add-on. Max 120 characters.
- closing: 1-2 sentences inviting the order. Max 160 characters.
- cta: one direct action sentence, 60-90 characters.
Work in 3-4 secondary keywords naturally. Talk to the buyer as "you". No fake urgency.`,
    extract: (x) => (x?.hook && Array.isArray(x.develop)) ? x : null,
  });

  const clean = s => String(s || '').replace(/\s*\(\d+.*?\)\s*/g, '').trim();
  const parts = {
    hook: clean(d.hook), intro: clean(d.intro),
    develop: (d.develop || []).map(clean).filter(Boolean).slice(0, 6),
    why: (d.why || []).map(clean).filter(Boolean).slice(0, 4),
    scope: clean(d.scope), closing: clean(d.closing), cta: clean(d.cta),
  };
  // Last-resort trim: drop words from the longest bullets until it fits.
  while (FAI_FIELDS.descriptionLength(parts) > limit) {
    const all = [...parts.develop, ...parts.why];
    const longest = all.reduce((a, b) => (b.length > a.length ? b : a), '');
    const arr = parts.develop.includes(longest) ? parts.develop : parts.why;
    const i = arr.indexOf(longest);
    const shorter = FAI_FIELDS.clamp(longest, Math.max(20, longest.length - 12));
    if (shorter === longest) break;
    arr[i] = shorter;
  }

  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = `<p>${esc(parts.hook)}</p><p><br></p><p>${esc(parts.intro)}</p><p><br></p>`
    + `<p><strong>I can develop:</strong></p><ul>${parts.develop.map(b => `<li>${esc(b)}</li>`).join('')}</ul><p><br></p>`
    + `<p><strong>Why choose me?</strong></p><ul>${parts.why.map(b => `<li>${esc(b)}</li>`).join('')}</ul><p><br></p>`
    + (parts.scope ? `<p>${esc(parts.scope)}</p><p><br></p>` : '')
    + `<p>${esc(parts.closing)}</p><p><br></p><p>${esc(parts.cta)}</p>`;

  const total = FAI_FIELDS.descriptionLength(parts);
  const plain = [parts.hook, parts.intro, 'I can develop:', ...parts.develop.map(b => `• ${b}`), 'Why choose me?', ...parts.why.map(b => `• ${b}`), parts.scope, parts.closing, parts.cta].filter(Boolean).join('\n');

  startTyping('Formatting the description', limit, FAI_FIELDS.SPECS.description.sweet, editor);
  // The rich-text editor takes formatted HTML in one insert; the panel
  // plays it back so you can read what's going in.
  for (let i = 0; i <= plain.length && !_faiStop; i += isFast() ? 40 : 14) {
    Studio.typed(plain.slice(0, i), FAI_FIELDS.SPECS.description.sweet);
    await sleep(16);
  }
  Studio.typed(plain, FAI_FIELDS.SPECS.description.sweet);
  editor.click(); editor.focus();
  await sleep(rand(150, 300));
  document.execCommand('selectAll', false, null);
  await sleep(60);
  document.execCommand('delete', false, null);
  await sleep(150);
  editor.focus();
  document.execCommand('insertHTML', false, html);
  await sleep(400);
  stopTyping(editor);
  return { label: 'Description', stats: [[`${total}/${limit}`, 'characters'], [passRate(checks), 'checks passed'], ['10', 'bullets']], target: editor };
}

function findFaqHeading() {
  return [...document.querySelectorAll('h2,h3,h4,p,div,span')]
    .find(el => el.children.length === 0 && /frequently asked questions/i.test(el.textContent.trim()));
}

async function genFaqs(kw) {
  const concerns = [
    'How long will it take? (concrete timeline with a reason)',
    'What if I need changes after delivery? (specific revision policy)',
    'What do you need from me to start? (exact requirements)',
    'What exactly will I receive? (files, formats, access, documentation)',
    'Have you done this before? (specific experience, tools, process)',
  ].sort(() => Math.random() - 0.5);

  const { value: faqs, checks } = await writeField('faqs', kw, {
    schema: FAI_SCHEMAS.faqs,
    temperature: 0.9,
    maxTokens: 4000,
    task: `Write exactly 5 FAQs a real buyer would ask about this gig, covering in order:
${concerns.map((c, i) => `${i + 1}. ${c}`).join('\n')}
Return JSON: { "faqs": [ { "question": "...", "answer": "..." } ] }
Questions are short and casual, as the buyer would type them. Answers are first person, 160-260 characters, with real specifics (day counts, tools, file types). Use the exact primary keyword in at most one answer.
BAD: "I will deliver high-quality results in a timely manner." GOOD: "Most projects take 3-5 days. You get the full source files, a setup guide and a walkthrough video."`,
    extract: (x) => {
      const a = Array.isArray(x) ? x : x?.faqs;
      return Array.isArray(a) && a.length ? a : null;
    },
  });

  const findAdd = () => [...document.querySelectorAll('a, button, span')]
    .find(el => /^\+?\s*Add FAQ$/i.test(el.textContent.trim()) && isVisible(el));
  let added = 0;
  for (let i = 0; i < Math.min(faqs.length, 5); i++) {
    if (_faiStop) break;
    await waitGone('input[placeholder*="Add a Question" i]', 3000);
    await sleep(rand(250, 450));
    const addBtn = findAdd();
    if (!addBtn) throw new Error(`"+ Add FAQ" button not found at FAQ ${i + 1}`);
    addBtn.click();
    const qEl = await waitFor('input[placeholder*="Add a Question" i]', 5000);
    const aEl = await waitFor('textarea[placeholder*="Add an Answer" i]', 5000);
    if (!qEl || !aEl) throw new Error(`FAQ form didn't open at FAQ ${i + 1}`);
    const qLim = FAI_FIELDS.liveLimit(qEl, FAI_FIELDS.SPECS.faqs.qMax);
    const aLim = FAI_FIELDS.liveLimit(aEl, FAI_FIELDS.SPECS.faqs.aMax);
    await typeIntoField(qEl, FAI_FIELDS.clamp(faqs[i].question, qLim), `FAQ ${i + 1} question`, qLim);
    await humanDelay();
    await typeIntoField(aEl, FAI_FIELDS.clamp(faqs[i].answer, aLim), `FAQ ${i + 1} answer`, aLim, [160, 260]);
    await humanDelay();
    const save = [...document.querySelectorAll('button')].find(el => el.textContent.trim() === 'Add' && isVisible(el));
    if (!save) throw new Error(`"Add" button not found at FAQ ${i + 1}`);
    save.click();
    added++;
    await sleep(rand(450, 750));
  }
  return { label: 'FAQs', stats: [[String(added), 'FAQs added'], [passRate(checks), 'checks passed'], ['≤300', 'per answer']] };
}

function injectPage3() {
  injectNicheBar();
  const editor = document.querySelector('.ql-editor[contenteditable="true"]');
  const toolbar = document.querySelector('.ql-toolbar');
  if (editor && toolbar && !toolbar.dataset.faiDone) {
    toolbar.dataset.faiDone = '1';
    const btn = makeBtn('Write description', 'Gig description', (kw) => genDescription(kw));
    btn.style.display = 'flex';
    btn.style.width = 'fit-content';
    btn.style.marginBottom = '8px';
    toolbar.before(btn);
  }
  const faqHeading = findFaqHeading();
  if (faqHeading && !faqHeading.dataset.faiDone) {
    faqHeading.dataset.faiDone = '1';
    faqHeading.after(makeBtn('Write 5 FAQs', 'FAQs', (kw) => genFaqs(kw)));
  }
}

// ── Page 4: Requirements ─────────────────────────────────────────────────────

async function genRequirements(kw) {
  const { value: reqs, checks } = await writeField('requirements', kw, {
    schema: FAI_SCHEMAS.requirements,
    maxTokens: 2500,
    task: `Write 3 questions the buyer answers when they place an order for this gig.
Return JSON: { "requirements": [ { "question": "...", "required": true } ] }
1) project details/specs (required), 2) technical preferences, access or files needed (required), 3) timeline or anything extra (optional). Specific to this service, not generic.`,
    extract: (x) => {
      const a = Array.isArray(x) ? x : x?.requirements;
      return Array.isArray(a) && a.length ? a : null;
    },
  });

  let added = 0;
  for (let i = 0; i < reqs.length; i++) {
    if (_faiStop) break;
    if (i > 0) {
      await waitGone('textarea[placeholder*="Request necessary details" i]', 4000);
      await sleep(rand(300, 500));
      const addBtn = [...document.querySelectorAll('button, a, span')]
        .find(el => /add (a )?question/i.test(el.textContent.trim()) && isVisible(el));
      if (!addBtn) throw new Error(`"Add question" button not found at question ${i + 1}`);
      addBtn.click();
      await sleep(rand(400, 700));
    }
    const textarea = await waitFor('textarea[placeholder*="Request necessary details" i]', 5000);
    if (!textarea) throw new Error(`Requirement form not found at question ${i + 1}`);
    const lim = FAI_FIELDS.liveLimit(textarea, FAI_FIELDS.SPECS.requirements.max);
    await typeIntoField(textarea, FAI_FIELDS.clamp(reqs[i].question, lim), `Question ${i + 1}`, lim);
    await humanDelay();
    if (reqs[i].required) {
      const checkbox = document.querySelector('input[type="checkbox"]');
      if (checkbox && !checkbox.checked) { checkbox.click(); await sleep(rand(150, 300)); }
    }
    const save = [...document.querySelectorAll('button')].find(el => el.textContent.trim() === 'Add' && isVisible(el));
    if (!save) throw new Error(`"Add" button not found at question ${i + 1}`);
    save.click();
    added++;
    await sleep(rand(500, 800));
  }
  return { label: 'Requirements', stats: [[String(added), 'questions added'], [passRate(checks), 'checks passed'], ['2', 'marked required']] };
}

function injectPage4() {
  injectNicheBar();
  const reqTextarea = document.querySelector('textarea[placeholder*="Request necessary details" i]');
  const heading = [...document.querySelectorAll('h2,h3,h4,p,div,span')]
    .find(el => el.children.length === 0 && /your questions/i.test(el.textContent.trim()));
  const anchor = heading || reqTextarea;
  if (!anchor || anchor.dataset.faiDone) return;
  anchor.dataset.faiDone = '1';
  const btn = makeBtn('Write requirements', 'Requirements', (kw) => genRequirements(kw));
  if (heading) heading.after(btn);
  else reqTextarea.closest('div')?.before(btn);
}

// ── Page 5: Gallery — AI image prompt generator ───────────────────────────────

function injectPage5() {
  injectNicheBar();

  const heading = [...document.querySelectorAll('h1,h2,h3,h4')]
    .find(el => /gallery|show off your (best )?work|images? (&|and) video/i.test(el.textContent.trim()));
  const dropzone = document.querySelector('input[type="file"][accept*="image" i]');
  const anchor = heading || dropzone?.closest('div');
  if (!anchor || anchor.dataset.faiGalleryDone) return;
  anchor.dataset.faiGalleryDone = '1';

  // Color palettes — [background hex, name, accent hex, accent name, tone]
  // "tone" groups palettes so a niche's mood (playful vs corporate vs elegant)
  // picks a palette that actually fits it, instead of pure random.
  const PALETTES = [
    ['#05080F', 'pure deep black', '#FFB800', 'gold', 'bold'],
    ['#0A0F1E', 'deep navy', '#00D9FF', 'electric cyan', 'corporate'],
    ['#12080A', 'near-black charcoal red', '#FF3B30', 'crimson red', 'bold'],
    ['#0B0F0C', 'deep forest black', '#39FF88', 'neon green', 'playful'],
    ['#0D0A14', 'deep violet-black', '#C77DFF', 'vivid purple', 'playful'],
    ['#FFFFFF', 'pure white', '#0057FF', 'royal blue', 'corporate'],
    ['#0F0B08', 'deep espresso black', '#FF8A00', 'burnt orange', 'bold'],
    ['#FAF7F2', 'warm off-white', '#2B2118', 'deep espresso', 'elegant'],
    ['#F5F1EA', 'soft cream', '#B08D57', 'muted gold', 'elegant'],
    ['#0C1210', 'deep pine black', '#7FFFD4', 'aquamarine', 'minimal'],
    ['#111111', 'matte black', '#FFFFFF', 'pure white', 'minimal'],
    ['#1A0F1F', 'deep plum', '#FF6EC7', 'hot pink', 'playful'],
    // Presenter-tone palettes, matched to real reference examples (gradient blobs, not flat)
    ['#0A0E2E', 'deep blue-purple glow gradient', '#00D9FF', 'electric cyan', 'presenter'],
    ['#0D2B12', 'deep green gradient with lighter green blobs', '#FFE600', 'bright yellow', 'presenter'],
    ['#2B0A3D', 'deep purple-magenta radial gradient', '#FFFFFF', 'pure white', 'presenter'],
  ];

  // Layout skeletons, grouped by tone. Each returns the full prompt given
  // the content fields. Tone families let the model's chosen mood pick a
  // matching composition instead of every gig getting a random layout.
  const LAYOUTS = {
    bold: [
      // stacked two-line massive title, centered, icons scattered corners/mid-sides
      (d, bg, accent, logoLines) => `Create a premium Fiverr gig thumbnail, 1280x769 pixels, 72 DPI (Fiverr's exact required gig image size — do not use any other dimensions or aspect ratio).
One unified full image. NO split panels. NO divider lines. NO cards. NO feature lists.
Bold typography center. Relevant tool/platform icons surrounding it.

BACKGROUND: ${bg[1]} (${bg[0]}) across the entire image. Completely clean and unified — no patterns, no grid, no textures, no columns.

CENTER OF IMAGE (main focal point): massive ultra-bold Anton or Montserrat Black font, 2 lines, perfectly centered:
Line 1: "${d.line1}" — pure ${bg[0] === '#FFFFFF' ? 'black' : 'white'}, absolutely enormous
Line 2: "${d.line2}" — ${accent[1]} (${accent[0]}), even bigger than line 1, dominates the image

Below title, one thin horizontal ${accent[1]} line. Below that, one single clean light gray text line: "${d.subtitle}"
That is all the text on the entire image.

ICONS/LOGOS, arranged organically around the title like planets around a center, not in a row, each large and instantly recognizable:
${logoLines}

STYLE: minimal dark tech poster, extreme negative space, clean and premium.
DO NOT include: split lines, divider panels, feature cards, stat badges, bottom logo rows, particle effects, human figures, charts, money imagery, website URL, hexagon badges, clutter of any kind.`,

      // single dominant word large, second word smaller below it, icons in a loose bottom arc
      (d, bg, accent, logoLines) => `Create a premium Fiverr gig thumbnail, 1280x769 pixels, 72 DPI (Fiverr's exact required gig image size — do not use any other dimensions or aspect ratio). One unified image, no panels, no borders, no grid lines.

BACKGROUND: solid ${bg[1]} (${bg[0]}), completely flat and clean.

UPPER-CENTER TEXT: the single word "${d.line2}" in massive ultra-bold condensed sans-serif (Anton style), filling most of the horizontal width, color ${accent[1]} (${accent[0]}), with a soft ${accent[1]} glow behind it.
Directly above it, smaller: "${d.line1}" in plain white, roughly a quarter the size of the word below.
Beneath both, one small light gray line: "${d.subtitle}".

LOWER HALF: the following icons arranged in a loose, uneven arc across the bottom third of the image, varying sizes, generous spacing, none overlapping the text:
${logoLines}

STYLE: bold poster energy, like a movie title card. Premium, confident, minimal.
DO NOT include: borders, panels, grids, human figures, charts, money imagery, screenshots, watermarks, extra text beyond what is specified.`,

      // diagonal split — two color bands cutting across, title straddling the seam
      (d, bg, accent, logoLines) => `Create a premium Fiverr gig thumbnail, 1280x769 pixels, 72 DPI (Fiverr's exact required gig image size — do not use any other dimensions or aspect ratio). One unified image, bold diagonal composition.

BACKGROUND: split diagonally (roughly 40/60) from top-left to bottom-right into two bands — one ${bg[1]} (${bg[0]}), the other a slightly darker variant of the same color. The diagonal seam is a clean hard edge, no gradient blur.

STRADDLING THE SEAM, large and centered: the two-line bold title:
Line 1: "${d.line1}" in white
Line 2: "${d.line2}" in ${accent[1]} (${accent[0]}), larger, with a subtle drop shadow so it pops off both bands
Beneath it: one small light gray line: "${d.subtitle}"

ICONS: scattered loosely in the emptier corners away from the title, each clear and recognizable:
${logoLines}

STYLE: dynamic, energetic, confident — like a sports/tech launch poster.
DO NOT include: more than one diagonal seam, gradients, human figures, charts, money imagery, clutter of any kind.`,
    ],
    corporate: [
      // title in a rounded badge/pill, slightly tilted, icons only in the four corners
      (d, bg, accent, logoLines) => `Create a premium Fiverr gig thumbnail, 1280x769 pixels, 72 DPI (Fiverr's exact required gig image size — do not use any other dimensions or aspect ratio). One unified image, no split panels, no dividers, no feature cards.

BACKGROUND: ${bg[1]} (${bg[0]}) with an extremely subtle diagonal gradient toward a slightly darker shade of the same color — barely visible, still reads as a flat unified background.

CENTER: a rounded rectangular badge/pill shape, tilted about 4 degrees for energy, outlined with a thin ${accent[1]} border, containing the two-line bold title stacked inside it:
Line 1: "${d.line1}" in white
Line 2: "${d.line2}" in ${accent[1]} (${accent[0]}), larger than line 1
Directly beneath the badge, outside it: one small light gray line reading "${d.subtitle}".

FOUR CORNERS ONLY: place one recognizable icon in each corner, large and clear, generous margin from the edges — do not fill the corners with more than one icon each:
${logoLines}

STYLE: confident, modern, slightly dynamic due to the tilt. Premium poster energy, extreme cleanliness elsewhere.
DO NOT include: extra badges, stat lines, charts, human figures, money imagery, screenshots, clutter of any kind.`,

      // left-aligned asymmetric title, icons in a vertical column on the right
      (d, bg, accent, logoLines) => `Create a premium Fiverr gig thumbnail, 1280x769 pixels, 72 DPI (Fiverr's exact required gig image size — do not use any other dimensions or aspect ratio). One unified image, editorial poster layout, asymmetric composition — NOT centered.

BACKGROUND: flat ${bg[1]} (${bg[0]}), completely clean, no textures or gradients.

LEFT TWO-THIRDS OF IMAGE: massive bold stacked title, left-aligned, starting near the left edge:
Line 1: "${d.line1}" in white, large
Line 2: "${d.line2}" in ${accent[1]} (${accent[0]}), even larger, bold enough to dominate the left side
Beneath the title, left-aligned, one small light gray line: "${d.subtitle}".

RIGHT ONE-THIRD OF IMAGE: the following icons stacked vertically down the right edge, evenly spaced with generous gaps, each clearly visible and not touching the title text:
${logoLines}

STYLE: modern editorial tech poster, strong asymmetry, lots of negative space around the icon column.
DO NOT include: dividing lines between the two sections, borders, panels, human figures, charts, money imagery, clutter of any kind.`,

      // honeycomb/grid of icons framing a small centered title
      (d, bg, accent, logoLines) => `Create a premium Fiverr gig thumbnail, 1280x769 pixels, 72 DPI (Fiverr's exact required gig image size — do not use any other dimensions or aspect ratio). One unified image, structured grid composition.

BACKGROUND: flat ${bg[1]} (${bg[0]}), clean, no textures.

CENTER: a modestly sized two-line title inside a thin ${accent[1]} rounded-rectangle outline (not filled):
Line 1: "${d.line1}" in white
Line 2: "${d.line2}" in ${accent[1]} (${accent[0]})
Beneath it, outside the outline: one small light gray line: "${d.subtitle}"

SURROUNDING THE CENTER: the following icons arranged in a loose, evenly-spaced ring/grid around the outlined title, each in its own generous negative-space cell, none touching each other or the center box:
${logoLines}

STYLE: structured, precise, enterprise-grade — like a technology stack diagram turned into a poster.
DO NOT include: connecting lines between icons, charts, human figures, money imagery, clutter of any kind.`,
    ],
    playful: [
      // bouncy scattered title with tilted word chunks, icons as playful accents
      (d, bg, accent, logoLines) => `Create a premium Fiverr gig thumbnail, 1280x769 pixels, 72 DPI (Fiverr's exact required gig image size — do not use any other dimensions or aspect ratio). One unified image, energetic and fun composition.

BACKGROUND: solid ${bg[1]} (${bg[0]}), flat and clean, with a few small soft-glow accent dots in ${accent[1]} scattered subtly in the negative space (never near the text).

CENTER: the two-line title with each line at a slightly different playful tilt (a few degrees, opposite directions):
Line 1: "${d.line1}" in white, tilted slightly one way
Line 2: "${d.line2}" in ${accent[1]} (${accent[0]}), larger, tilted slightly the other way
Beneath, one small light gray line, no tilt: "${d.subtitle}"

ICONS: scattered around the title at varied playful angles and sizes, like stickers, generous spacing, none overlapping the text:
${logoLines}

STYLE: fun, energetic, approachable — confident but not corporate.
DO NOT include: excessive tilt that hurts legibility, human figures, charts, money imagery, clutter of any kind.`,

      // speech-bubble/sticker-burst title, icons as a playful ring
      (d, bg, accent, logoLines) => `Create a premium Fiverr gig thumbnail, 1280x769 pixels, 72 DPI (Fiverr's exact required gig image size — do not use any other dimensions or aspect ratio). One unified image, playful sticker-poster composition.

BACKGROUND: solid ${bg[1]} (${bg[0]}), flat and clean.

CENTER: the title inside a bold rounded-sticker shape (soft rounded rectangle or blob outline) in ${accent[1]}, with a thin white or dark border for a die-cut sticker feel:
Line 1: "${d.line1}" in white, inside the sticker shape
Line 2: "${d.line2}" beneath it, larger, in a contrasting punchy color
Just outside the sticker shape, small: "${d.subtitle}"

ICONS: arranged in a loose ring orbiting the sticker shape, varied sizes like confetti, generous spacing:
${logoLines}

STYLE: bubbly, high-energy, social-media-native — think sticker pack or app-store feature graphic, not a corporate poster.
DO NOT include: harsh edges, human figures, charts, money imagery, clutter of any kind.`,

      // vertical bounce — title stacked at an angle down the left, icons cascading down the right
      (d, bg, accent, logoLines) => `Create a premium Fiverr gig thumbnail, 1280x769 pixels, 72 DPI (Fiverr's exact required gig image size — do not use any other dimensions or aspect ratio). One unified image, playful asymmetric composition.

BACKGROUND: solid ${bg[1]} (${bg[0]}), flat, with a couple of soft blurred color-accent circles floating in empty corners (never behind the text).

LEFT SIDE: the two-line title stacked with a slight upward-stepping stagger (line 2 sits slightly higher and to the right of line 1, like it's bouncing):
Line 1: "${d.line1}" in white
Line 2: "${d.line2}" in ${accent[1]} (${accent[0]}), larger
Beneath, one small line: "${d.subtitle}"

RIGHT SIDE: the following icons cascading down in a loose diagonal trail, varied sizes, playful spacing, none touching the text:
${logoLines}

STYLE: fun, kinetic, youthful energy — like an app onboarding illustration turned into a poster.
DO NOT include: rigid grids, human figures, charts, money imagery, clutter of any kind.`,
    ],
    elegant: [
      // slim serif/refined title, generous whitespace, icons minimal and small
      (d, bg, accent, logoLines) => `Create a premium Fiverr gig thumbnail, 1280x769 pixels, 72 DPI (Fiverr's exact required gig image size — do not use any other dimensions or aspect ratio). One unified image, refined and minimal composition.

BACKGROUND: flat ${bg[1]} (${bg[0]}), completely clean, generous negative space — at least half the image should be empty space.

CENTER, modestly sized (not filling the frame): an elegant thin-weight or refined serif-style two-line title:
Line 1: "${d.line1}" in a muted dark tone
Line 2: "${d.line2}" in ${accent[1]} (${accent[0]}), slightly larger, understated not shouty
Below, a thin ${accent[1]} horizontal rule, then one small line: "${d.subtitle}"

ICONS: small, few, tastefully placed at the far edges only — quality over quantity, never crowding the composition:
${logoLines}

STYLE: refined, premium, boutique — like a high-end studio's portfolio cover, not a loud sales poster.
DO NOT include: bold ultra-heavy fonts, glows, clutter, human figures, charts, money imagery.`,

      // centered frame — thin rectangular border, title and subtitle nested inside, like a gallery label
      (d, bg, accent, logoLines) => `Create a premium Fiverr gig thumbnail, 1280x769 pixels, 72 DPI (Fiverr's exact required gig image size — do not use any other dimensions or aspect ratio). One unified image, gallery-label composition.

BACKGROUND: flat ${bg[1]} (${bg[0]}), completely clean.

CENTER: a thin single-pixel-weight rectangular frame line in ${accent[1]}, inset well within the image edges, with generous space between the frame and the border of the image. Inside the frame, vertically centered:
Line 1: "${d.line1}" small, refined serif or thin sans, in a muted tone
Line 2: "${d.line2}" larger, in ${accent[1]} (${accent[0]}), still restrained not bold
Below both, inside the frame: one small line: "${d.subtitle}"

ICONS: at most 2, placed just outside the frame's bottom corners, tiny and understated:
${logoLines}

STYLE: quiet luxury, museum-label restraint, boutique branding — nothing shouts.
DO NOT include: heavy fonts, glows, gradients, clutter, human figures, charts, money imagery.`,

      // left-third refined column — vertical accent rule, title right-aligned to it
      (d, bg, accent, logoLines) => `Create a premium Fiverr gig thumbnail, 1280x769 pixels, 72 DPI (Fiverr's exact required gig image size — do not use any other dimensions or aspect ratio). One unified image, editorial luxury composition.

BACKGROUND: flat ${bg[1]} (${bg[0]}), completely clean, no textures.

A single thin vertical ${accent[1]} rule runs top-to-bottom about a third of the way across the image. To the right of that rule, vertically centered:
Line 1: "${d.line1}" refined, muted tone
Line 2: "${d.line2}" in ${accent[1]} (${accent[0]}), slightly larger
Beneath: one small line: "${d.subtitle}"

To the LEFT of the vertical rule (the narrow column), place at most 2-3 small icons stacked quietly, generous spacing:
${logoLines}

STYLE: boutique editorial, restrained, confident through simplicity not volume.
DO NOT include: bold heavy fonts, glows, more than 3 icons, clutter, human figures, charts, money imagery.`,
    ],
    minimal: [
      // one word, enormous, nothing else
      (d, bg, accent, logoLines) => `Create a premium Fiverr gig thumbnail, 1280x769 pixels, 72 DPI (Fiverr's exact required gig image size — do not use any other dimensions or aspect ratio). One unified image, extreme minimalism.

BACKGROUND: flat ${bg[1]} (${bg[0]}), absolutely nothing else on it except the text below.

CENTER: only the single word "${d.line2}" in massive ultra-bold sans-serif, filling most of the image width, color ${accent[1]} (${accent[0]}).
Directly beneath it, small and understated: "${d.line1}" in a muted tone, then one smaller line: "${d.subtitle}"

ICONS (optional, use sparingly — at most 2, small, in opposite corners, only if they add real clarity):
${logoLines}

STYLE: brutally simple, huge confidence in the typography alone, no ornamentation whatsoever.
DO NOT include: glows, gradients, more than 2 icons, patterns, human figures, charts, money imagery, clutter of any kind.`,

      // off-center single line, huge left margin, nothing else
      (d, bg, accent, logoLines) => `Create a premium Fiverr gig thumbnail, 1280x769 pixels, 72 DPI (Fiverr's exact required gig image size — do not use any other dimensions or aspect ratio). One unified image, radically minimal off-center composition.

BACKGROUND: flat ${bg[1]} (${bg[0]}), completely empty otherwise.

Positioned in the lower-left third of the image (NOT centered), left-aligned:
Line 1: "${d.line1}" small, muted tone
Line 2: "${d.line2}" directly beneath it, massive, in ${accent[1]} (${accent[0]})
Beneath that: one tiny line: "${d.subtitle}"
The rest of the image — especially the upper-right two-thirds — stays completely empty.

ICONS: none, or at most 1 tiny icon in the far opposite (upper-right) corner if absolutely necessary:
${logoLines}

STYLE: architectural, confident through emptiness, like a minimalist album cover.
DO NOT include: centering the text, glows, gradients, patterns, human figures, charts, money imagery, clutter of any kind.`,

      // small centered wordmark inside a thin circle outline, nothing else
      (d, bg, accent, logoLines) => `Create a premium Fiverr gig thumbnail, 1280x769 pixels, 72 DPI (Fiverr's exact required gig image size — do not use any other dimensions or aspect ratio). One unified image, badge-minimal composition.

BACKGROUND: flat ${bg[1]} (${bg[0]}), completely clean.

CENTER: a single thin circular outline in ${accent[1]}, modestly sized (roughly a third of the image height), with the title nested inside it:
Line 1: "${d.line1}" small, muted tone, inside the circle near the top
Line 2: "${d.line2}" bigger, in ${accent[1]} (${accent[0]}), inside the circle centered
Directly beneath the circle, outside it: one small line: "${d.subtitle}"

ICONS: none inside the circle. At most 2, tiny, outside the circle at the far edges of the frame:
${logoLines}

STYLE: emblem-like, quiet confidence, a huge amount of empty space around the circle.
DO NOT include: filling the circle, glows, gradients, clutter, human figures, charts, money imagery.`,
    ],
    presenter: [
      // Simple presenter: highlighted pretitle + huge headline + tool badges + CTA button, person bleeding off the right edge
      (d, bg, accent, logoLines) => `Create a premium Fiverr gig thumbnail, 1280x769 pixels, 72 DPI (Fiverr's exact required gig image size — do not use any other dimensions or aspect ratio). Professional marketing-banner composition with a real presenter photo — this is the single most important element, do not omit it.

BACKGROUND: ${bg[1]} (${bg[0]}) filling the entire image, with soft organic glow/blob shapes and a few thin scattered geometric accents (small circles, dashes) in the empty background areas only — never behind or near text.

RIGHT SIDE (roughly the right 35-40% of the image, bleeding off the right edge): a photoreal, professional-looking person, cropped from the waist up, warm confident smile, direct eye contact with the camera, modern business-casual attire (blazer or smart top). Generic stock-photo style — not a specific real named individual.

LEFT SIDE (roughly the left 60-65%), everything left-aligned:
- Small pre-title inside a solid rounded highlight box (bright contrasting color, e.g. yellow or white): "${d.line1}"
- Directly beneath, the massive main headline in ultra-bold sans-serif: "${d.line2}" in ${accent[1]} (${accent[0]}) or white, dominating the left side
- Beneath the headline, a row of 3-4 small white circular badges, each containing one generic icon representing a tool/concept from the list below (not a real brand logo):
${logoLines}
- Beneath the badges, a rounded pill-shaped button graphic with a small arrow icon, containing the text: "${d.cta || 'ORDER NOW'}"

That is all the text on the image.

STYLE: polished, trustworthy, high-converting marketing banner — like a professional service ad, not an abstract poster.
DO NOT include: more than one person, distorted faces, extra limbs, fully covering the person with text, charts, screenshots, money imagery, misspelled text, real brand logos or trademarks.`,

      // Infographic presenter: adds a benefits checklist + trust seal + device mockup, matching the fuller reference example
      (d, bg, accent, logoLines) => `Create a premium Fiverr gig thumbnail, 1280x769 pixels, 72 DPI (Fiverr's exact required gig image size — do not use any other dimensions or aspect ratio). Dense, professional infographic-style marketing banner with a real presenter photo — the person and the checklist are both essential, do not omit either.

BACKGROUND: ${bg[1]} (${bg[0]}), rich gradient with soft glow accents, subtle fine dot-grid texture in the darkest corner only.

TOP-LEFT: the two-part bold headline stacked, large: "${d.line1}" in white directly above "${d.line2}" in ${accent[1]} (${accent[0]}), bigger. A small relevant icon sits just to the left of the first line.
Directly beneath the headline, a short highlighted subtitle bar: "${d.subtitle}"

BELOW THAT, a two-column checklist of ${(d.features && d.features.length) || 8} short rounded pill-shaped rows, each containing a small circular icon plus a short label (2-4 words), covering distinct things included in this service:
${(d.features || []).map(f => `- ${f}`).join('\n')}

CENTER-RIGHT, overlapping the transition between the checklist and the photo: a circular badge/seal graphic reading "100% Satisfaction Guaranteed", with a small upward trend arrow icon nearby and the words "${d.cta ? d.cta.toUpperCase() : 'BOOST RESULTS'}" beneath it in bold.

RIGHT EDGE (bleeding off the frame, roughly the right 30%): a photoreal, professional-looking person cropped from the waist up, arms confidently crossed, warm smile, direct eye contact, modern business attire. Generic stock-photo style, not a specific real named individual. Beside them, a small clean device mockup (laptop or phone screen) showing a generic modern website/app preview — no readable body text, just abstract UI blocks.

BOTTOM STRIP: a thin horizontal row of 4-5 tiny trust icons with 1-2 word labels each (e.g. quality, speed, support, security — adapt to the niche), and a rounded CTA button reading "${d.cta || 'ORDER NOW'}" with a small cart or arrow icon, in the bottom-right corner.

STYLE: busy but organized, premium sales-page energy, every element clearly separated with breathing room — not overlapping or cramped.
DO NOT include: more than one person, distorted faces or hands, misspelled text, real brand logos or trademarks, money imagery beyond a simple trend arrow, screenshots with real readable text.`,
    ],
  };
  const TONES = Object.keys(LAYOUTS);

  // Shared step 1: have the LLM design the poster's text/icon content AND
  // pick a tone that fits the niche, then render it into a full
  // image-generation prompt using a layout + palette matching that tone.
  async function craftImagePrompt(kw) {
    const raw = await ask(`Keywords: ${kw}`,
      `Design the text and icon content for a premium Fiverr gig thumbnail poster about: ${kw}.
Return ONLY valid JSON:
{
  "line1": "FIRST BOLD WORD (1-2 words, ALL CAPS, the general category — e.g. PYTHON, WEB DESIGN, VIDEO EDITING)",
  "line2": "SECOND BOLD WORD (1 word, ALL CAPS, the standout highlight — e.g. PRO, EXPERT, BOT, SERVICES — bigger than line1)",
  "subtitle": "3-5 short related keywords separated by a bullet, relevant to this exact gig",
  "icons": ["generic icon description 1", "generic icon description 2", "... up to 6"],
  "features": ["Short benefit 1", "Short benefit 2", "... up to 8, only used if tone is presenter"],
  "cta": "2-3 word call to action, e.g. ORDER NOW, GET STARTED, BOOK NOW",
  "tone": "one of: bold, corporate, playful, elegant, minimal, presenter — whichever best fits how buyers in this niche think and shop"
}
Rules:
- line1 and line2 together form the poster's main title — short, punchy, together read like a service name.
- line2 must be a high-impact power word that maximizes click-through when a buyer scans small search thumbnails — e.g. PRO, EXPERT, MASTER, NINJA, WIZARD, GURU, DONE-FOR-YOU, ON-DEMAND. Pick whichever fits the niche's tone best.
- icons: 6 short GENERIC icon descriptions that visually represent tools/concepts associated with this niche — describe the shape/concept only, e.g. for a Python gig: "coiled snake icon", "terminal window icon", "gear/cog icon", "cloud icon", "database cylinder icon", "shipping box icon". Do NOT name a specific real brand/product to be rendered as its actual logo (never "the Shopify logo", "the Python logo", etc.) — reproducing a real trademark on a gig thumbnail without authorization risks the gig being flagged, and most image tools won't render brand marks accurately anyway. If you want to reference a real tool, describe a generic icon that evokes it conceptually instead of naming its logo.
- features: 6-8 short (2-4 word) distinct things included in this exact service, each different from the others and from line1/line2/subtitle. Only meaningfully used by the "presenter" tone's infographic layout, but always fill it in.
- tone guide: "presenter" = the DEFAULT for most real service gigs (web/app/store design, marketing, consulting, coaching, business services, video/design work) — a professional human photo builds buyer trust and is what top-performing gigs in these categories actually use. "bold" = pure tech/trading/automation gigs where an abstract poster fits better than a person. "corporate" = B2B/consulting gigs that specifically want zero human photo. "playful" = social media/entertainment/casual creative services. "elegant" = luxury branding/high-end design/wedding/premium creative services. "minimal" = anything where the service itself is the whole story and needs zero decoration (pure copywriting, pure code, pure data work). When genuinely unsure, prefer "presenter" — it matches the most common high-converting pattern on the platform.
JSON only, no markdown.`,
      undefined, { schema: FAI_SCHEMAS.imagePrompt }
    );

    const d = parseJSON(raw);
    if (!d || !d.line1 || !d.line2) throw new Error('Could not build image prompt — try again');
    d.line1 = d.line1.toUpperCase();
    d.line2 = d.line2.toUpperCase();

    const positions = ['top-left area', 'top-right area', 'bottom-left area', 'bottom-right area', 'far left middle', 'far right middle'];
    const logoLines = (d.icons || []).slice(0, 6)
      .map((l, i) => `${positions[i] || 'scattered'}: ${l}`)
      .join('\n');

    const tone = TONES.includes(d.tone) ? d.tone : pick(TONES);
    const palettesForTone = PALETTES.filter(p => p[4] === tone);
    const bg = pick(palettesForTone.length ? palettesForTone : PALETTES);
    const accent = [bg[2], bg[3]];
    const buildPrompt = pick(LAYOUTS[tone]);
    const ctrNote = `\n\nOPTIMIZE FOR CLICK-THROUGH: in Fiverr search results this image displays as small as roughly 550x370 pixels, competing against dozens of other thumbnails. Maximum contrast between text and background so the title is instantly legible even at that tiny size. Bold, confident, scroll-stopping — not subtle or muted. Keep all text and icons at least 70px away from the left and right edges (Fiverr's mobile view crops the outer edges inward, and anything closer to the edge risks being cut off).`;
    return buildPrompt(d, bg, accent, logoLines) + ctrNote;
  }

  const promptBtn = makeBtn('Write image prompt', 'Thumbnail prompt', async (kw, setStatus) => {
    const strategy = await getStrategy(kw);
    Studio.writing('Designing the thumbnail', strategy);
    const prompt = await craftImagePrompt(kw);
    try {
      await navigator.clipboard.writeText(prompt);
      setStatus('✓ Copied — paste into any image tool');
    } catch (_) {
      // Clipboard blocked — fall back to showing it in a prompt dialog for manual copy
      window.prompt('Copy this prompt (Cmd/Ctrl+C):', prompt);
    }
    await sleep(300);
    return { label: 'Thumbnail prompt', stats: [['1280×769', 'image size'], [`${prompt.length}`, 'prompt characters'], ['Copied', 'to clipboard']], note: 'Paste it into any image tool, then upload up to 3 images.' };
  });

  if (heading) heading.after(promptBtn);
  else anchor.before(promptBtn);
}

// Traverse up from el to find a visible button matching pattern (up to maxLevels ancestors)
function findNearbyBtn(el, pattern, maxLevels = 12) {
  let node = el;
  for (let i = 0; i < maxLevels; i++) {
    node = node.parentElement;
    if (!node) break;
    const found = [...node.querySelectorAll('button, a, span')]
      .find(b => pattern.test(b.textContent.trim()) && isVisible(b));
    if (found) return found;
  }
  return null;
}

// ── API interceptor (page-hook.js, MAIN world) ───────────────────────────────
// page-hook.js is registered in manifest.json with "world": "MAIN", so it
// runs in Fiverr's own JS context without injecting an inline <script> —
// the old inline injection could be silently blocked by the page's CSP.
// It stays dormant (zero cloning of responses) until we switch it on here,
// and switches itself off again after 30s.
function injectApiInterceptor() {
  window.dispatchEvent(new CustomEvent('__faiActivate'));
}

// Resolve when any captured API response contains a list matching the predicate
function waitForCapture(predicate, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      window.removeEventListener('__faiCapture', handler);
      resolve(null);
    }, timeoutMs);

    function handler(e) {
      let url, data;
      try {
        const d = typeof e.detail === 'string' ? JSON.parse(e.detail) : e.detail;
        url = d.url;
        data = d.text !== undefined ? JSON.parse(d.text) : d.data;
      } catch { return; }
      const result = predicate(url, data);
      if (result) {
        clearTimeout(timer);
        window.removeEventListener('__faiCapture', handler);
        resolve(result);
      }
    }
    window.addEventListener('__faiCapture', handler);
  });
}

// Recursively find all string arrays (≥4 items, items ≤120 chars) in an object
function extractStringArrays(obj, depth = 0) {
  if (depth > 8 || !obj || typeof obj !== 'object') return [];
  if (Array.isArray(obj)) {
    const names = obj
      .map(i => typeof i === 'string' ? i : (i?.name || i?.label || i?.title || i?.value || i?.text || i?.term || i?.query || i?.suggestion || i?.keyword || null))
      .filter(s => s && typeof s === 'string' && s.length > 0 && s.length <= 120);
    if (names.length >= 4) return [names];
    return obj.flatMap(i => extractStringArrays(i, depth + 1));
  }
  return Object.values(obj).flatMap(v => extractStringArrays(v, depth + 1));
}

// ── Fetch company list via API interception ───────────────────────────────────

async function fetchCompanies(setStatus) {
  const ONE_DAY = 86400000;
  const cached = await new Promise(r => chrome.storage.local.get(['faiCompanies', 'faiListsDate'], r));
  if (cached.faiCompanies?.length > 0 && Date.now() - (cached.faiListsDate || 0) < ONE_DAY) {
    return cached.faiCompanies;
  }

  injectApiInterceptor();

  setStatus('⟳ Scrolling to Work Experience…');
  let expHeading = [...document.querySelectorAll('h1,h2,h3,h4')]
    .find(el => /work experience/i.test(el.textContent.trim()));

  // Lazy-rendered — scroll down gradually to trigger render
  if (!expHeading) {
    for (let i = 0; i < 20; i++) {
      window.scrollBy(0, 400);
      await sleep(200);
      expHeading = [...document.querySelectorAll('h1,h2,h3,h4')]
        .find(el => /work experience/i.test(el.textContent.trim()));
      if (expHeading) break;
    }
  }
  if (!expHeading) return [];

  expHeading.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await sleep(1000);

  setStatus('⟳ Opening work exp modal…');
  const addBtn = findNearbyBtn(expHeading, /add new/i);
  if (!addBtn) return [];
  addBtn.click();

  const titleInput = await waitFor('input[placeholder="Title"]', 7000);
  if (!titleInput) return [];
  await sleep(rand(400, 600));

  // Click company trigger to make Fiverr call its API
  const compTrigger = [...document.querySelectorAll('div, button, span')]
    .find(el => isVisible(el) && /^company name$/i.test(el.textContent.trim()) && el.children.length <= 4);

  let companies = [];

  if (compTrigger) {
    compTrigger.click();
    await sleep(rand(500, 700));

    const ns = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    const compInput = document.activeElement?.tagName === 'INPUT' ? document.activeElement
      : [...document.querySelectorAll('input')].find(inp => isVisible(inp) && inp !== titleInput && inp.type !== 'checkbox');

    if (compInput) {
      // Collect all via interceptor — one letter per request, covers full a-z company database
      const allSet = new Set();
      const accumulate = (e) => {
        extractStringArrays(e.detail.data)
          .filter(a => a.length >= 3 && a.every(s => s.length < 80))
          .forEach(a => a.forEach(s => allSet.add(s)));
      };
      window.addEventListener('__faiCapture', accumulate);

      for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
        ns ? ns.call(compInput, letter) : (compInput.value = letter);
        compInput.dispatchEvent(new Event('input', { bubbles: true }));
        compInput.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
        await sleep(1200);
        // DOM fallback — broad selector
        [...document.querySelectorAll('[role="option"], [role="listbox"] li, [class*="option"], [class*="suggestion"], [class*="autocomplete"] li, [class*="dropdown"] li')]
          .filter(el => isVisible(el) && el.textContent.trim().length > 0 && el.textContent.trim().length < 80
            && !/no more options|no options|no results|loading/i.test(el.textContent.trim()))
          .forEach(el => allSet.add(el.textContent.trim()));
        setStatus(`⟳ Companies: ${allSet.size} found (scanning '${letter}'…)`);
        if (allSet.size >= 500) break;
      }

      window.removeEventListener('__faiCapture', accumulate);
      companies = [...allSet];
    }
  }

  // Close modal without saving
  const cancelBtn = [...document.querySelectorAll('button')]
    .find(el => /^cancel$/i.test(el.textContent.trim()) && isVisible(el));
  if (cancelBtn) cancelBtn.click();
  else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await waitGone('input[placeholder="Title"]', 5000);
  await sleep(rand(300, 500));

  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (companies.length > 0) {
    await new Promise(r => chrome.storage.local.set({ faiCompanies: companies, faiListsDate: Date.now() }, r));
  }
  return companies;
}

// ── Fetch skill list via API interception ─────────────────────────────────────

async function fetchSkills(setStatus) {
  const ONE_DAY = 86400000;
  const cached = await new Promise(r => chrome.storage.local.get(['faiSkills', 'faiSkillsDate'], r));
  if (cached.faiSkills?.length > 0 && Date.now() - (cached.faiSkillsDate || 0) < ONE_DAY) {
    return cached.faiSkills;
  }

  injectApiInterceptor();

  setStatus('⟳ Scrolling to Skills…');
  let skillsHeading = [...document.querySelectorAll('h1,h2,h3,h4')]
    .find(el => /skills and expertise/i.test(el.textContent.trim()));

  if (!skillsHeading) {
    for (let i = 0; i < 30; i++) {
      window.scrollBy(0, 400);
      await sleep(200);
      skillsHeading = [...document.querySelectorAll('h1,h2,h3,h4')]
        .find(el => /skills and expertise/i.test(el.textContent.trim()));
      if (skillsHeading) break;
    }
  }
  if (!skillsHeading) return [];

  skillsHeading.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await sleep(800);

  setStatus('⟳ Opening skills modal…');

  const addSkillBtn = findNearbyBtn(skillsHeading, /add new/i);
  if (!addSkillBtn) return [];
  addSkillBtn.click();

  const SKILL_INPUT_SEL = 'input[placeholder*="JavaScript" i], input[placeholder*="skill" i], input[placeholder*="expertise" i]';
  const skillInput = await waitFor(SKILL_INPUT_SEL, 7000);
  if (!skillInput) return [];
  await sleep(rand(300, 500));

  setStatus('⟳ Triggering skill API…');
  const ns = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

  // Race API capture with a broad trigger term
  const allSkills = new Set();

  // One term per major Fiverr category — covers ALL fields, not just one niche
  const CATEGORY_TRIGGERS = [
    // Graphics & Design
    'logo','illustration','photoshop','figma','ui','3d','branding','banner',
    // Digital Marketing
    'seo','social','email','ads','ppc','tiktok','instagram','youtube',
    // Writing & Translation
    'content','copywriting','translation','proofreading','blog','article',
    // Video & Animation
    'video','animation','editing','motion','explainer',
    // Music & Audio
    'music','voiceover','podcast','mixing','audio',
    // Programming & Tech
    'python','javascript','php','java','node','react','wordpress','shopify',
    'android','ios','flutter','blockchain','chatbot','automation','api','sql',
    // Business
    'virtual assistant','data entry','excel','accounting','research','typing',
    // AI
    'ai','machine learning','deep learning',
    // Lifestyle & Other
    'coaching','fitness','cooking',
  ];

  const accumulate = (e) => {
    extractStringArrays(e.detail.data)
      .filter(a => a.length >= 3 && a.every(s => s.length < 100))
      .forEach(a => a.forEach(s => allSkills.add(s)));
  };
  window.addEventListener('__faiCapture', accumulate);

  for (const term of CATEGORY_TRIGGERS) {
    ns ? ns.call(skillInput, term) : (skillInput.value = term);
    skillInput.dispatchEvent(new Event('input', { bubbles: true }));
    skillInput.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
    await sleep(1100);

    // DOM fallback — broad selector, filter noise
    [...document.querySelectorAll('[role="option"], [role="listbox"] li, [class*="option"], [class*="suggestion"], [class*="autocomplete"] li, [class*="dropdown"] li')]
      .filter(el => isVisible(el) && el.textContent.trim().length > 0 && el.textContent.trim().length < 100
        && !/no more options|no options|no results|loading/i.test(el.textContent.trim()))
      .forEach(el => allSkills.add(el.textContent.trim()));

    setStatus(`⟳ Skills: ${allSkills.size} found (scanning '${term}'…)`);
    if (allSkills.size >= 1000) break;
  }

  window.removeEventListener('__faiCapture', accumulate);

  // Cancel modal
  const cancelBtn = [...document.querySelectorAll('button')]
    .find(el => /cancel/i.test(el.textContent.trim()) && isVisible(el));
  if (cancelBtn) cancelBtn.click();
  else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await waitGone(SKILL_INPUT_SEL, 5000);
  await sleep(rand(300, 500));

  const skills = [...allSkills];
  if (skills.length > 0) {
    await new Promise(r => chrome.storage.local.set({ faiSkills: skills, faiSkillsDate: Date.now() }, r));
  }
  return skills;
}

// ── Profile: About ────────────────────────────────────────────────────────────

function injectAbout() {
  const heading = [...document.querySelectorAll('h1,h2,h3,h4')]
    .find(el => /^about$/i.test(el.textContent.trim()));
  if (!heading || heading.dataset.faiDone) return;

  let textarea = null;
  let node = heading.parentElement;
  for (let i = 0; i < 8 && node; i++) {
    textarea = node.querySelector('textarea');
    if (textarea) break;
    node = node.parentElement;
  }
  if (!textarea) return;

  heading.dataset.faiDone = '1';
  const btn = makeBtn('Write About', 'Profile About', async (kw) => {
    const p = await getProfile();
    const ctx = [p.faiName && `Name: ${p.faiName}`, p.faiYears && `${p.faiYears} years experience`, p.faiCountry && `Based in ${p.faiCountry}`].filter(Boolean).join(', ');
    const limit = FAI_FIELDS.liveLimit(textarea, FAI_FIELDS.SPECS.about.max);
    const { value, checks } = await writeField('about', kw, {
      schema: FAI_SCHEMAS.about,
      limit,
      maxTokens: 2500,
      task: `Write the seller's Fiverr profile "About" section as JSON: {"about": "..."}.${ctx ? `\nSeller details: ${ctx}.` : ''}
3-5 sentences: what they do and for whom, core skills and tools from the plan, how they work, and a short closing line inviting a message on Fiverr. Plain text, no line breaks, no bullet points.`,
      extract: (d) => (d?.about ? String(d.about).replace(/\s*\n+\s*/g, ' ').replace(/\.(?=[A-Za-z])/g, '. ').trim() : null),
    });
    const text = FAI_FIELDS.clamp(value, limit);
    await typeIntoField(textarea, text, 'About section', limit, FAI_FIELDS.SPECS.about.sweet);
    return { label: 'About', stats: [[`${text.length}/${limit}`, 'characters'], [passRate(checks), 'checks passed']], target: textarea };
  });
  heading.after(btn);
}

// ── Profile: Work Experience ──────────────────────────────────────────────────

function injectWorkExp() {
  const heading = [...document.querySelectorAll('h1,h2,h3,h4')]
    .find(el => /work experience/i.test(el.textContent.trim()));
  if (!heading || heading.dataset.faiWorkDone) return;
  heading.dataset.faiWorkDone = '1';

  const btn = makeBtn('◆ Generate Work Experience', async (kw, setStatus) => {
    setStatus('⟳ Loading company list…');
    const stored = await new Promise(r => chrome.storage.local.get(['faiCompanies'], r));
    const companyList = stored.faiCompanies?.length > 0
      ? stored.faiCompanies
      : ['LinkedIn', 'Upwork', 'Fiverr', 'TradingView', 'Freelancer'];
    // Shuffle so AI gets a varied ordering each call — prevents always picking the first company
    const shuffled = [...companyList].sort(() => Math.random() - 0.5);
    const companyStr = shuffled.slice(0, 60).join(', ');

    setStatus('⟳ Generating entry…');
    const p = await getProfile();
    const ctx = [p.faiName && `Name: ${p.faiName}`, p.faiYears && `${p.faiYears} years experience`, p.faiCountry && `Based in ${p.faiCountry}`].filter(Boolean).join(', ');
    const { value: exp } = await writeField('workExp', kw, {
      schema: FAI_SCHEMAS.workExp,
      maxTokens: 2500,
      task: `Create one realistic freelance work experience entry for this seller.${ctx ? `\nFreelancer: ${ctx}.` : ''}
Return JSON: { "title": "job title fitting the niche", "company": "ONE company from this list that fits best (don't just take the first): ${companyStr}", "currentlyWorking": true, "description": "380-540 characters, 3-4 sentences: what was built, tools used, problems solved, outcomes" }
Never mention ratings, star ratings, prices, earnings, client counts or percentages.`,
      extract: (d) => (d?.title && d?.description ? d : null),
    });
    exp.description = FAI_FIELDS.clamp(exp.description, 550);

    // Ensure company is actually in the fetched list
    const match = companyList.find(c => c.toLowerCase() === exp.company?.toLowerCase())
      || companyList.find(c => exp.company?.toLowerCase().includes(c.toLowerCase()))
      || companyList[0];
    exp.company = match;

    setStatus('⟳ Opening modal…');
    const addBtn = findNearbyBtn(heading, /add new/i);
    if (!addBtn) throw new Error('"Add new" not found');
    addBtn.click();

    setStatus('⟳ Waiting for modal…');
    const titleInput = await waitFor('input[placeholder="Title"]', 7000);
    if (!titleInput) throw new Error('Modal did not open — try again');
    await sleep(rand(400, 600));

    setStatus('⟳ Filling title…');
    await typeIntoField(titleInput, exp.title, 'Job title');
    await humanDelay();

    // Employment type → click dropdown, pick "Freelance"
    setStatus('⟳ Selecting employment type…');
    const empTrigger = [...document.querySelectorAll('div, button, span')]
      .find(el => isVisible(el) && /^employment type/i.test(el.textContent.trim()) && el.textContent.trim().length < 60);
    if (empTrigger) {
      empTrigger.click();
      await sleep(rand(400, 600));
      const freelanceOpt = [...document.querySelectorAll('li, [role="option"], div')]
        .find(el => isVisible(el) && /^freelance$/i.test(el.textContent.trim()));
      if (freelanceOpt) { freelanceOpt.click(); await sleep(rand(300, 500)); }
    }

    // Company name
    setStatus('⟳ Selecting company…');

    // Snapshot existing inputs BEFORE opening the dropdown so we can detect the new search input
    const inputsBefore = new Set([...document.querySelectorAll('input')]);

    // Find the company trigger: match by aria-label/placeholder/textContent, then pick the
    // SHORTEST textContent match (most specific element, not its outer wrapper)
    const compCandidates = [...document.querySelectorAll(
      '[role="combobox"], [role="button"], button, div[tabindex="0"], div[tabindex], span[tabindex], input, div, span'
    )].filter(el => {
      if (!isVisible(el)) return false;
      const text = (el.textContent || '').trim();
      const label = el.getAttribute('aria-label') || '';
      const ph = el.getAttribute('placeholder') || '';
      return /company.?name/i.test(text + ' ' + label + ' ' + ph) && text.length < 60;
    });
    const compTrigger = compCandidates.length
      ? compCandidates.reduce((best, el) =>
          el.textContent.trim().length < best.textContent.trim().length ? el : best)
      : null;

    if (compTrigger) {
      compTrigger.focus();
      compTrigger.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
      compTrigger.dispatchEvent(new MouseEvent('mouseup',   { bubbles: true, cancelable: true, view: window }));
      compTrigger.click();
      await sleep(rand(900, 1300));

      // Find a NEW input that appeared after the dropdown opened
      const compInput = [...document.querySelectorAll('input')]
        .find(inp => !inputsBefore.has(inp) && isVisible(inp))
        || (document.activeElement?.tagName === 'INPUT' ? document.activeElement : null)
        || [...document.querySelectorAll('input')]
            .find(inp => isVisible(inp) && inp !== titleInput && inp.type !== 'checkbox');

      if (compInput) {
        const ns = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        compInput.focus();
        ns ? ns.call(compInput, '') : (compInput.value = '');
        compInput.dispatchEvent(new Event('input', { bubbles: true }));
        await sleep(80);

        let cur = '';
        for (const ch of exp.company) {
          compInput.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true, cancelable: true }));
          cur += ch;
          ns ? ns.call(compInput, cur) : (compInput.value = cur);
          compInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
          compInput.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: ch, bubbles: true }));
          compInput.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
          await sleep(rand(50, 90));
        }
        await sleep(rand(1200, 1600));

        const anchorRect = compInput.getBoundingClientRect();
        const safeCompany = exp.company.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const compRe = new RegExp(safeCompany, 'i');

        // Collect all candidates, then pick the DEEPEST one (no other match is a descendant of it)
        const compCands = [...document.querySelectorAll('p, li, [role="option"], div, span')]
          .filter(el => {
            if (!isVisible(el)) return false;
            const r = el.getBoundingClientRect();
            if (r.width < 20 || r.height < 8) return false;
            if (r.top < anchorRect.bottom - 10) return false;
            const t = el.textContent.trim();
            return t.length > 0 && t.length < 100 && compRe.test(t);
          });
        const compOpt = compCands.find(el => !compCands.some(o => o !== el && el.contains(o)))
          || compCands[0];

        if (compOpt) {
          compOpt.scrollIntoView({ block: 'nearest' });
          await sleep(80);
          const r = compOpt.getBoundingClientRect();
          const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          const ev = { bubbles: true, cancelable: true, view: window, clientX: cx, clientY: cy };
          compOpt.dispatchEvent(new PointerEvent('pointerover', ev));
          compOpt.dispatchEvent(new MouseEvent('mouseover', ev));
          compOpt.dispatchEvent(new PointerEvent('pointerdown', ev));
          compOpt.dispatchEvent(new MouseEvent('mousedown', ev));
          compOpt.dispatchEvent(new PointerEvent('pointerup', ev));
          compOpt.dispatchEvent(new MouseEvent('mouseup', ev));
          compOpt.dispatchEvent(new MouseEvent('click', ev));
          await sleep(rand(600, 900));
          // Do NOT click elsewhere — let Fiverr close the dropdown naturally
        } else {
          // Fallback: ArrowDown + Tab to pick first item and move focus out (no Escape)
          compInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true }));
          await sleep(200);
          compInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true }));
          await sleep(rand(300, 500));
        }
      } else {
        // No search input — dropdown exposes a plain list; pick matching item by position
        const triggerRect = compTrigger.getBoundingClientRect();
        const safeCompany2 = exp.company.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const compOpt2 = [...document.querySelectorAll('p, li, [role="option"]')]
          .find(el => {
            if (!isVisible(el)) return false;
            const r = el.getBoundingClientRect();
            if (r.top < triggerRect.bottom - 10 || r.width < 20) return false;
            return new RegExp(safeCompany2, 'i').test(el.textContent.trim());
          });
        if (compOpt2) {
          compOpt2.scrollIntoView({ block: 'nearest' });
          await sleep(80);
          const r2 = compOpt2.getBoundingClientRect();
          const cx2 = r2.left + r2.width / 2, cy2 = r2.top + r2.height / 2;
          const ev2 = { bubbles: true, cancelable: true, view: window, clientX: cx2, clientY: cy2 };
          compOpt2.dispatchEvent(new MouseEvent('mousedown', ev2));
          compOpt2.dispatchEvent(new MouseEvent('mouseup', ev2));
          compOpt2.dispatchEvent(new MouseEvent('click', ev2));
          await sleep(rand(600, 900));
        }
      }
    }

    // "I currently work here" checkbox
    setStatus('⟳ Checking currently work here…');
    const cb = [...document.querySelectorAll('input[type="checkbox"]')].find(c => isVisible(c));
    if (cb && !cb.checked) {
      const cbLabel = (cb.id && document.querySelector(`label[for="${cb.id}"]`))
        || cb.closest('label') || cb.parentElement;
      (cbLabel || cb).click();
      await sleep(rand(300, 500));
      // Force React state update if click didn't register
      if (!cb.checked) {
        const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked')?.set;
        nativeSetter?.call(cb, true);
        cb.dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(rand(200, 300));
      }
    }

    // Start date → click field, navigate calendar back 12 months, pick day 1
    setStatus('⟳ Setting start date…');
    const startDateField = [...document.querySelectorAll('input, button, div')]
      .find(el => isVisible(el) && /^start date$/i.test(el.placeholder || el.textContent?.trim()));
    if (startDateField) {
      startDateField.click();
      await sleep(rand(500, 700));
      // Navigate back 3-5 years (36-60 months) randomly
      const monthsBack = rand(36, 60);
      for (let m = 0; m < monthsBack; m++) {
        const prevArrow = [...document.querySelectorAll('button, div, span')]
          .find(el => isVisible(el) && (/^[<‹←]$/.test(el.textContent.trim()) || /prev|back|before/i.test(el.getAttribute('aria-label') || '')));
        if (!prevArrow) break;
        prevArrow.click();
        await sleep(rand(80, 130));
      }
      await sleep(rand(200, 350));
      // Click the first available day ("1")
      const day1 = [...document.querySelectorAll('button, td, div')]
        .find(el => isVisible(el) && el.textContent.trim() === '1' && !el.disabled);
      if (day1) { day1.click(); await sleep(rand(300, 500)); }
    }

    setStatus('⟳ Filling description…');
    const descEl = [...document.querySelectorAll('textarea')]
      .find(t => isVisible(t) && /job history|achievements/i.test(t.placeholder));
    if (descEl) { await typeIntoField(descEl, exp.description, 'Job description', 550, FAI_FIELDS.SPECS.workExp.sweet); await humanDelay(); }

    setStatus('⟳ Saving…');
    const saveBtn = [...document.querySelectorAll('button')]
      .find(el => /^add$/i.test(el.textContent.trim()) && isVisible(el));
    if (!saveBtn) throw new Error('"Add" button not found');
    saveBtn.click();
  });
  heading.after(btn);
}

// ── Profile: Skills ───────────────────────────────────────────────────────────

function injectSkills() {
  const heading = [...document.querySelectorAll('h1,h2,h3,h4')]
    .find(el => /skills and expertise/i.test(el.textContent.trim()));
  if (!heading || heading.dataset.faiSkillsDone) return;
  heading.dataset.faiSkillsDone = '1';

  const btn = makeBtn('◆ Add Skills', async (kw, setStatus) => {
    setStatus('⟳ Loading skill list…');
    const stored = await new Promise(r => chrome.storage.local.get(['faiSkills'], r));
    const skillPool = stored.faiSkills?.length > 0 ? stored.faiSkills : [];

    // Pre-filter by keyword words so AI gets relevant options, not alphabetical garbage
    const kwWords = kw.toLowerCase().split(/[\s,]+/).filter(w => w.length > 2);
    const relevant = skillPool.filter(s => kwWords.some(w => s.toLowerCase().includes(w)));
    const finalPool = relevant.length >= 10 ? relevant : skillPool;
    const skillPoolStr = finalPool.slice(0, 80).join(', ');

    setStatus('⟳ Generating skills…');
    const p = await getProfile();
    const ctx = [p.faiYears && `${p.faiYears} years experience`].filter(Boolean).join(', ');
    const prompt = skillPool.length > 0
      ? `Pick 6 skills for a Fiverr freelancer in: ${kw}${ctx ? ' (' + ctx + ')' : ''}.
Choose ONLY from this exact list (these are the real options in Fiverr's database):
${skillPoolStr}

Return ONLY JSON: {"skills": [exactly 6 strings copied verbatim from the list above]}`
      : `List 6 specific Fiverr skill names for a freelancer in: ${kw}.
Short phrases (1-3 words). Return ONLY JSON, e.g.:
{"skills": ["Python automation", "Algorithmic trading", "Trading bot", "Forex trading", "Bot development", "MT4 expert advisor"]}`;

    const strategy = await getStrategy(kw);
    Studio.writing('Picking skills from Fiverr’s list', strategy);
    const skillRaw = await ask(`Niche: ${kw}`, prompt + planBlock(strategy), undefined, { schema: FAI_SCHEMAS.skills });
    Studio.stage('type', 'Adding skills on Fiverr');
    const parsedSkills = parseJSON(skillRaw);
    let skillsToAdd = Array.isArray(parsedSkills) ? parsedSkills : parsedSkills?.skills || parseJSON(skillRaw, 'array') || [];
    skillsToAdd = skillsToAdd.filter(Boolean).slice(0, 6);
    if (!skillsToAdd.length) throw new Error('Could not generate skills — try again');

    const SKILL_INPUT_SEL = 'input[placeholder*="JavaScript" i], input[placeholder*="skill" i], input[placeholder*="expertise" i]';

    for (let i = 0; i < skillsToAdd.length; i++) {
      if (_faiStop) break;
      const skill = skillsToAdd[i];
      setStatus(`⟳ Adding skill ${i + 1}/${skillsToAdd.length}: ${skill}`);

      const addBtn = findNearbyBtn(heading, /add new/i);
      if (!addBtn) throw new Error('"Add new" not found');
      addBtn.click();

      const skillInput = await waitFor(SKILL_INPUT_SEL, 7000);
      if (!skillInput) throw new Error('Skills modal did not open');
      await sleep(rand(300, 500));

      // Type with full React-compatible events
      const ns = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      skillInput.focus();
      ns ? ns.call(skillInput, '') : (skillInput.value = '');
      skillInput.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(60);
      let cur = '';
      for (const ch of skill) {
        skillInput.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true, cancelable: true }));
        cur += ch;
        ns ? ns.call(skillInput, cur) : (skillInput.value = cur);
        skillInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        skillInput.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: ch, bubbles: true }));
        skillInput.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
        await sleep(rand(45, 80));
      }
      await sleep(rand(1200, 1500));

      // Options are <p> elements in dropdown below the input
      const inputRect = skillInput.getBoundingClientRect();
      const sl = skill.toLowerCase();
      const opts = [...document.querySelectorAll('p, li, [role="option"]')]
        .filter(el => {
          const r = el.getBoundingClientRect();
          if (r.width < 20 || r.height < 4) return false;
          if (r.top < inputRect.bottom - 10) return false;
          const t = el.textContent.trim();
          return t.length > 0 && t.length < 100;
        });
      const chosen = opts.find(el => el.textContent.trim().toLowerCase() === sl)
        || opts.find(el => el.textContent.trim().toLowerCase().startsWith(sl))
        || opts.find(el => el.textContent.trim().toLowerCase().includes(sl))
        || opts[0];

      if (chosen) {
        chosen.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
        chosen.dispatchEvent(new MouseEvent('mouseup',   { bubbles: true, cancelable: true, view: window }));
        chosen.click();
        await sleep(rand(400, 600));

        // Experience level — custom dropdown (Beginner / Intermediate / Pro), NOT a <select>
        const levelCandidates = [...document.querySelectorAll('div, button, span, [role="combobox"]')]
          .filter(el => isVisible(el) && /experience.?level/i.test(el.textContent.trim()) && el.textContent.trim().length < 60);
        const levelTrigger = levelCandidates.length
          ? levelCandidates.reduce((b, e) => e.textContent.trim().length < b.textContent.trim().length ? e : b)
          : null;
        if (levelTrigger) {
          levelTrigger.focus();
          levelTrigger.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
          levelTrigger.click();
          await sleep(rand(400, 600));
          const proOpt = [...document.querySelectorAll('li, [role="option"], p, div')]
            .find(el => isVisible(el) && /^pro$/i.test(el.textContent.trim()));
          if (proOpt) { proOpt.click(); await sleep(rand(300, 500)); }
        }

        const saveBtn = [...document.querySelectorAll('button')]
          .find(el => /^add$/i.test(el.textContent.trim()) && isVisible(el) && !el.disabled);
        if (saveBtn) { saveBtn.click(); await sleep(rand(700, 1000)); }
      } else {
        // No results at all — cancel this skill and move on
        const cancelBtn = [...document.querySelectorAll('button')]
          .find(el => /cancel/i.test(el.textContent.trim()) && isVisible(el));
        if (cancelBtn) cancelBtn.click();
        else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await sleep(rand(400, 600));
      }

      await waitGone(SKILL_INPUT_SEL, 5000);
      await sleep(rand(400, 700));
    }
  });
  heading.after(btn);
}

// ── Observe & inject ──────────────────────────────────────────────────────────

function scanAndInject() {
  if (!faiEnabled) return;
  if (GIG_PATTERN.test(location.href)) {
    injectPage1();
    injectPage2();
    injectPage3();
    injectPage4();
    injectPage5();
  }
  if (PROFILE_PATTERN.test(location.href)) {
    injectAbout();
    injectWorkExp();
    injectSkills();
  }
}

// The content script runs on every fiverr.com page (Fiverr is a single-page
// app, so the editor can be reached without a reload), but the expensive
// DOM scans only run on the gig editor and profile editor URLs.
function onEditorPage() {
  return GIG_PATTERN.test(location.href) || PROFILE_PATTERN.test(location.href);
}

let debounce;
new MutationObserver(() => {
  if (!faiEnabled || !onEditorPage()) return;
  clearTimeout(debounce);
  debounce = setTimeout(scanAndInject, 600);
}).observe(document.body, { childList: true, subtree: true });

setTimeout(scanAndInject, 1000);
