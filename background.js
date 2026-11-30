// ─────────────────────────────────────────────────────────────────────────
// Brainbox Gig AI — background service worker (Groq only)
//
// Owner: Brainbox Ecom Lab
//
// Security notes ("no API leaks"):
//   - Keys live ONLY in chrome.storage.sync, which syncs only to the user's
//     own signed-in browser profile. They are never sent anywhere except
//     api.groq.com, the single AI host declared in manifest.json.
//   - This file is the ONLY place AI requests are made. No telemetry, no
//     logging service, no "phone home". The usage counter is local only.
//   - Keys are never included in console output.
//
// Three ways in:
//   AI_REQUEST        one-shot generation; supports strict JSON schemas.
//   port "fai-stream" streamed generation. Sends reasoning deltas as they
//                     arrive so the page can show the model thinking live.
//   MARKET_RESEARCH   Groq browser_search on GPT-OSS, cached 6h per niche.
// ─────────────────────────────────────────────────────────────────────────

if (typeof FAI_MODELS === 'undefined' && typeof importScripts === 'function') {
  importScripts('models.js'); // Chrome service worker; Firefox loads it via manifest "scripts"
}

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const REQUEST_TIMEOUT_MS = 90_000;
const RESEARCH_TTL_MS = 6 * 60 * 60 * 1000;
// Free-tier limits are per minute, so a 429 usually clears within seconds.
// Wait it out (rotating keys first) rather than failing the click.
const MAX_RETRY_AFTER_S = 25;
const RESEARCH_MODEL = 'openai/gpt-oss-120b'; // browser_search needs GPT-OSS

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  switch (msg.type) {
    case 'AI_REQUEST':
    case 'GROQ_REQUEST': // legacy name, kept for cached older content scripts
      handleAIRequest(msg.payload).then(sendResponse).catch(err => sendResponse({ error: err.message }));
      return true;
    case 'MARKET_RESEARCH':
      handleMarketResearch(msg.payload).then(sendResponse).catch(() => sendResponse({ result: '' }));
      return true;
    case 'GET_USAGE':
      getUsage().then(sendResponse);
      return true;
    case 'OPEN_TOOLS':
      // Remember which Fiverr tab asked, so Power Tools works on that tab
      // (once the tools page opens, it is the active tab, not Fiverr).
      openTools(sender.tab?.id ?? msg.tabId).then(() => sendResponse({ ok: true }));
      return true;
  }
});

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'fai-stream') return;
  let ctrl = null;
  port.onDisconnect.addListener(() => ctrl?.abort());
  port.onMessage.addListener(async (msg) => {
    if (msg.type !== 'START') return;
    ctrl = new AbortController();
    try {
      const out = await streamGroq(msg.payload, ctrl.signal, (kind, delta) => port.postMessage({ type: kind, delta }));
      port.postMessage({ type: 'done', text: out.text, reasoning: out.reasoning });
    } catch (e) {
      try { port.postMessage({ type: 'error', error: e.message }); } catch {}
    }
  });
});

async function openTools(tabId) {
  if (tabId) await chrome.storage.session.set({ faiToolsTarget: tabId }).catch(() => {});
  if (chrome.runtime.openOptionsPage) await chrome.runtime.openOptionsPage();
  else await chrome.tabs.create({ url: chrome.runtime.getURL('tools.html') });
}

// ── Settings ────────────────────────────────────────────────────────────

function getSettings() {
  return new Promise(r => chrome.storage.sync.get(
    ['groqKeys', 'groqApiKey', 'groqModel', 'temperature', 'thinkingDepth'],
    (stored) => {
      const groq = faiResolveModel('groq', stored.groqModel);
      if (stored.groqModel && groq !== stored.groqModel) chrome.storage.sync.set({ groqModel: groq });
      const keys = (stored.groqKeys || (stored.groqApiKey ? [stored.groqApiKey] : [])).filter(Boolean);
      r({ ...stored, groqModel: groq, keys, thinkingDepth: stored.thinkingDepth || 'balanced' });
    }
  ));
}

const noKeyError = () => new Error('No Groq key yet. Open the extension popup → AI tab and paste a free Groq key.');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ── Request building ────────────────────────────────────────────────────

// reasoning: 'low' | 'medium' | 'high'. GPT-OSS returns its reasoning in
// message.reasoning (include_reasoning); Qwen 3.8 does with
// reasoning_format "parsed". The two parameters can't be combined.
function reasoningParams(model, level, show) {
  if (/gpt-oss/i.test(model)) return { reasoning_effort: level || 'low', include_reasoning: !!show };
  if (/qwen/i.test(model)) {
    if (!level || level === 'none') return { reasoning_effort: 'none' };
    return { reasoning_effort: level, reasoning_format: show ? 'parsed' : 'hidden' };
  }
  return {};
}

function buildBody(p, settings, extra = {}) {
  const model = p.model || settings.groqModel;
  const body = {
    model,
    temperature: p.temperature ?? settings.temperature ?? 0.7,
    // Groq counts prompt + max_tokens (the ceiling) against the per-minute
    // budget up front, so this is sized per task rather than set huge.
    max_tokens: p.maxTokens || 3000,
    ...reasoningParams(model, p.reasoning || p.effort, p.showReasoning),
    // Groq's reasoning-model guidance: put every instruction in the user
    // message rather than a system prompt.
    messages: [{ role: 'user', content: p.systemPrompt ? `${p.systemPrompt}\n\n---\n${p.prompt}` : p.prompt }],
    ...extra,
  };
  if (p.schema) {
    body.response_format = { type: 'json_schema', json_schema: { name: p.schema.name, strict: true, schema: p.schema.schema } };
  }
  return body;
}

// ── HTTP with key rotation + rate-limit waits ───────────────────────────

async function groqFetch(key, body, signal) {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort);
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(GROQ_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    if (signal?.aborted) throw new Error('Stopped');
    return { ok: false, status: e.name === 'AbortError' ? 408 : 0, headers: new Headers(), json: async () => ({}) };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

const ROTATE = new Set([0, 401, 403, 408, 429, 500, 502, 503, 504]);

async function errorMessage(res) {
  const err = await res.json().catch(() => ({}));
  const msg = err?.error?.message || `Groq error ${res.status}`;
  if (res.status === 401) return 'Your Groq key was rejected. Check it in the popup → AI tab.';
  return msg;
}

// Reads a Groq error body (once — a Response body can only be read once).
async function readError(res) {
  const err = await res.json().catch(() => ({}));
  const e = err?.error || {};
  return {
    message: res.status === 401 ? 'Your Groq key was rejected. Check it in the popup → AI tab.' : (e.message || `Groq error ${res.status}`),
    code: e.code || '',
    failed: typeof e.failed_generation === 'string' ? e.failed_generation : '',
  };
}

// Groq rejects output that doesn't validate against the requested JSON
// format ("Failed to validate JSON… see failed_generation"). That's usually
// the model running out of max_tokens mid-JSON after reasoning, or one field
// of the wrong type. The answer is often still usable, so it's recovered
// from failed_generation; otherwise the format is relaxed and retried.
const JSON_FAIL = /json_validate_failed|validate json|expected schema|failed_generation/i;
const FORMAT_UNSUPPORTED = /response_format|json_schema|json_object|schema/i;

function parsesAsJson(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  try { JSON.parse(t); return true; } catch {}
  const m = t.match(/[\[{][\s\S]*[\]}]/);
  try { return !!(m && JSON.parse(m[0])); } catch { return false; }
}

function recovered(content) {
  return { ok: true, status: 200, headers: new Headers(), json: async () => ({ choices: [{ message: { content } }], recovered: true }) };
}

// Tries every key; on an all-keys rate limit, waits the shortest
// retry-after once and tries again. Returns the successful Response.
async function sendWithRotation(keys, body, signal, onWait) {
  if (!keys.length) throw noKeyError();
  for (let round = 0; round < 2; round++) {
    let shortestWait = Infinity;
    let lastRes = null;
    for (const key of keys) {
      let res = await groqFetch(key, body, signal);
      // JSON format problems: recover the model's answer if it parses,
      // otherwise step down strict schema → JSON mode → plain text, giving
      // the retry more room and less reasoning so it can't truncate again.
      for (let step = 0; res.status === 400 && body.response_format && step < 2; step++) {
        const e = await readError(res);
        if (JSON_FAIL.test(`${e.code} ${e.message}`)) {
          if (parsesAsJson(e.failed)) return recovered(e.failed);
        } else if (!FORMAT_UNSUPPORTED.test(e.message)) {
          throw new Error(e.message);
        }
        body.response_format = body.response_format.type === 'json_schema' ? { type: 'json_object' } : undefined;
        if (!body.response_format) delete body.response_format;
        body.max_tokens = Math.min((body.max_tokens || 3000) + 1500, 6000);
        if (/gpt-oss/i.test(body.model)) body.reasoning_effort = 'low';
        res = await groqFetch(key, body, signal);
      }
      if (res.ok) return res;
      lastRes = res;
      if (res.status === 429) {
        const w = parseFloat(res.headers.get('retry-after') || '');
        if (w > 0) shortestWait = Math.min(shortestWait, w);
        else shortestWait = Math.min(shortestWait, 6);
      }
      if (!ROTATE.has(res.status)) throw new Error(await errorMessage(res));
    }
    if (round === 0 && shortestWait <= MAX_RETRY_AFTER_S) {
      onWait?.(Math.ceil(shortestWait));
      await sleep(shortestWait * 1000 + 300);
      continue;
    }
    if (lastRes?.status === 429) throw new Error('Groq\'s free per-minute limit is used up. Wait a minute, or add a backup key from a second Groq account.');
    if (lastRes?.status === 408 || lastRes?.status === 0) throw new Error('Groq didn\'t respond in time. Check your connection and try again.');
    throw new Error(await errorMessage(lastRes));
  }
}

// ── Usage counter (local only) ──────────────────────────────────────────

const today = () => new Date().toISOString().slice(0, 10);
const emptyUsage = () => ({ day: today(), requests: 0, inTok: 0, outTok: 0, searches: 0, reasoningTok: 0 });

async function recordUsage(u, searches = 0) {
  const { faiUsage } = await chrome.storage.local.get('faiUsage');
  const cur = (faiUsage && faiUsage.day === today()) ? faiUsage : emptyUsage();
  cur.requests += 1;
  cur.inTok += u?.prompt_tokens || 0;
  cur.outTok += u?.completion_tokens || 0;
  cur.reasoningTok = (cur.reasoningTok || 0) + (u?.completion_tokens_details?.reasoning_tokens || 0);
  cur.searches += searches;
  await chrome.storage.local.set({ faiUsage: cur });
}

async function getUsage() {
  const { faiUsage } = await chrome.storage.local.get('faiUsage');
  return (faiUsage && faiUsage.day === today()) ? faiUsage : emptyUsage();
}

// ── One-shot generation ─────────────────────────────────────────────────

async function handleAIRequest(payload) {
  const settings = await getSettings();
  const body = buildBody(payload, settings);
  let res = await sendWithRotation(settings.keys, body);
  let data = await res.json();
  recordUsage(data.usage || data.x_groq?.usage);
  // Ran out of tokens (usually reasoning ate the budget): retry once with
  // more room and lighter reasoning rather than hand back cut-off text.
  if (data.choices?.[0]?.finish_reason === 'length') {
    body.max_tokens = Math.min((body.max_tokens || 3000) + 2000, 6000);
    if (/gpt-oss/i.test(body.model)) body.reasoning_effort = 'low';
    res = await sendWithRotation(settings.keys, body);
    data = await res.json();
    recordUsage(data.usage || data.x_groq?.usage);
  }
  const msg = data.choices?.[0]?.message || {};
  let text = (msg.content || '').trim();
  // Qwen "raw" reasoning arrives inline — strip it from the answer.
  text = text.replace(/<think>[\s\S]*?<\/think>\s*/g, '').trim();
  return { result: text, reasoning: msg.reasoning || '' };
}

// ── Streamed generation (live thinking) ─────────────────────────────────

async function streamGroq(payload, signal, emit) {
  const settings = await getSettings();
  const body = buildBody({ ...payload, showReasoning: true }, settings, { stream: true });
  delete body.response_format; // structured outputs don't stream; the prompt asks for JSON instead
  const res = await sendWithRotation(settings.keys, body, signal, s => emit('wait', String(s)));

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '', text = '', reasoning = '', usage = null, inThink = false;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const line of lines) {
      const l = line.trim();
      if (!l.startsWith('data:')) continue;
      const data = l.slice(5).trim();
      if (data === '[DONE]') continue;
      let chunk;
      try { chunk = JSON.parse(data); } catch { continue; }
      usage = chunk.usage || chunk.x_groq?.usage || usage;
      const d = chunk.choices?.[0]?.delta || {};
      if (d.reasoning) { reasoning += d.reasoning; emit('reasoning', d.reasoning); }
      if (d.content) {
        // Qwen may stream <think>…</think> inline; route it to reasoning.
        let c = d.content;
        if (c.includes('<think>')) { inThink = true; c = c.replace('<think>', ''); }
        if (inThink) {
          const end = c.indexOf('</think>');
          const part = end === -1 ? c : c.slice(0, end);
          reasoning += part; emit('reasoning', part);
          if (end === -1) continue;
          inThink = false; c = c.slice(end + 8);
        }
        if (c) { text += c; emit('content', c); }
      }
    }
  }
  recordUsage(usage);
  return { text: text.trim(), reasoning };
}

// ── Live market research (Groq browser_search) ──────────────────────────
// Qualitative layer on top of content.js's first-party Fiverr data: what
// buyers ask for now, trending angles, price chatter. One call per niche
// per 6 hours, however many Generate buttons are clicked.

async function handleMarketResearch(payload) {
  const niche = (payload.niche || '').toLowerCase().trim();
  const cacheKey = `faiWebResearch:${niche}`;
  if (niche && !payload.force) {
    const cached = (await chrome.storage.local.get(cacheKey))[cacheKey];
    if (cached && Date.now() - cached.ts < RESEARCH_TTL_MS) return { result: cached.text, cached: true };
  }
  const settings = await getSettings();
  if (!settings.keys.length) return { result: '' };

  const body = {
    model: RESEARCH_MODEL,
    temperature: 0.3,
    max_tokens: 1800,
    reasoning_effort: 'low', // Groq's guidance: higher effort means much longer browsing
    include_reasoning: false,
    tools: [{ type: 'browser_search' }],
    tool_choice: 'required',
    messages: [{ role: 'user', content: payload.prompt }],
  };
  try {
    const res = await sendWithRotation(settings.keys, body);
    const data = await res.json();
    recordUsage(data.usage, 1);
    // Strip citation markers like 【3†L4-L9】 the browser tool adds.
    const text = (data.choices?.[0]?.message?.content || '').replace(/【[^】]*】/g, '').trim();
    if (niche && text) await chrome.storage.local.set({ [cacheKey]: { ts: Date.now(), text } });
    pruneResearchCache();
    return { result: text };
  } catch {
    return { result: '' }; // optional enrichment — never block generation
  }
}

async function pruneResearchCache() {
  const all = await chrome.storage.local.get(null);
  const stale = Object.keys(all).filter(k => k.startsWith('faiWebResearch:') && Date.now() - (all[k]?.ts || 0) > RESEARCH_TTL_MS);
  if (stale.length) chrome.storage.local.remove(stale);
}
