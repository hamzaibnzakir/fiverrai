// ─────────────────────────────────────────────────────────────────────────
// Brainbox Gig AI — background service worker
//
// Owner: Brainbox Ecom Lab
//
// Security notes ("no API leaks"):
//   - Keys live ONLY in chrome.storage.sync / chrome.storage.local, which
//     Chrome encrypts at rest and syncs only to the user's own signed-in
//     Chrome profile. They are never written to any Brainbox server,
//     analytics endpoint, or third-party domain.
//   - This file is the ONLY place network requests are made. It only ever
//     talks to api.anthropic.com and api.groq.com — the two hosts declared
//     in manifest.json. There is no telemetry, no logging service, and no
//     "phone home" call anywhere in this codebase. The usage counter below
//     is stored locally and never leaves the browser.
//   - Keys are never included in console.log output.
//
// v4 efficiency changes (see README "What changed in v4"):
//   - anthropic-version 2026-10-21. That version removes temperature/top_p/
//     top_k entirely — this file already never sent them to Claude.
//   - Per-task `effort` (output_config.effort): short copy runs at "low",
//     long structured copy at "medium". Sonnet 5.5 defaults to "high",
//     which spent most of each request thinking about a 60-char title.
//   - Structured outputs: JSON tasks send a schema, so responses are always
//     valid JSON and the old parse-fail → retry round-trip is gone.
//   - Real failover: a Claude 5xx/529 or timeout now falls through to Groq
//     instead of surfacing an error while a working Groq key sat unused.
//   - Groq 429s honour retry-after once (short waits only) before rotating.
//   - Market research uses web_search with dynamic filtering, is capped at
//     a few searches, and is cached per niche for 6 hours.
// ─────────────────────────────────────────────────────────────────────────

if (typeof FAI_MODELS === 'undefined' && typeof importScripts === 'function') {
  importScripts('models.js'); // Chrome service worker; Firefox loads it via manifest "scripts"
}

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2026-10-21';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

const REQUEST_TIMEOUT_MS = 60_000;
const RESEARCH_TIMEOUT_MS = 90_000;
const RESEARCH_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_RETRY_AFTER_S = 8;

// Effort is supported on every Claude model the popup offers except the
// legacy Haiku 4.5 ID, which a user may still have saved.
const NO_EFFORT_MODELS = /haiku-4-5/;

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
  }
});

// ── Settings ────────────────────────────────────────────────────────────

function getSettings() {
  return new Promise(r => chrome.storage.sync.get(
    ['anthropicKeys', 'anthropicApiKey', 'groqKeys', 'groqApiKey',
     'provider', 'model', 'groqModel', 'temperature'],
    (stored) => {
      // Upgrade retired/superseded model IDs once, in place.
      const fixes = {};
      const claude = faiResolveModel('claude', stored.model);
      const groq = faiResolveModel('groq', stored.groqModel);
      if (stored.model && claude !== stored.model) fixes.model = claude;
      if (stored.groqModel && groq !== stored.groqModel) fixes.groqModel = groq;
      if (Object.keys(fixes).length) chrome.storage.sync.set(fixes);
      r({ ...stored, model: claude, groqModel: groq });
    }
  ));
}

function keyList(arrKey, singleKey, stored) {
  const arr = stored[arrKey] || (stored[singleKey] ? [stored[singleKey]] : []);
  return arr.filter(Boolean);
}

// Turns a 0.0–1.0 "temperature" intent into a plain-English instruction,
// since Claude does not accept the numeric sampling parameter.
function creativityHint(temperature) {
  if (temperature === undefined || temperature === null) return '';
  if (temperature >= 0.75) return '\n\nVary your wording, structure, and specific phrasing from anything you may have generated before for this niche — favor a fresh, creative angle over a safe/generic one.';
  if (temperature <= 0.35) return '\n\nBe precise, literal, and consistent. Prefer the most direct, unambiguous phrasing over creative variation.';
  return '';
}

// ── HTTP helpers ────────────────────────────────────────────────────────

async function postJSON(url, headers, body, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    // Network failure or timeout — the caller treats this as "try the next key/provider".
    return { ok: false, status: e.name === 'AbortError' ? 408 : 0, headers: new Headers(), json: async () => ({}) };
  } finally {
    clearTimeout(timer);
  }
}

// Statuses that mean "this key/provider can't serve right now" — rotate or
// fall back rather than failing the user's click.
const RETRYABLE = new Set([0, 401, 403, 408, 429, 500, 502, 503, 504, 529]);

async function errorMessage(res, provider) {
  const err = await res.json().catch(() => ({}));
  return err?.error?.message || `${provider} API error ${res.status}`;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ── Usage counter (local only) ──────────────────────────────────────────

async function recordUsage(provider, inTok = 0, outTok = 0, searches = 0) {
  const today = new Date().toISOString().slice(0, 10);
  const { faiUsage } = await chrome.storage.local.get('faiUsage');
  const u = (faiUsage && faiUsage.day === today) ? faiUsage : { day: today, requests: 0, inTok: 0, outTok: 0, searches: 0, byProvider: {} };
  u.requests += 1;
  u.inTok += inTok;
  u.outTok += outTok;
  u.searches += searches;
  u.byProvider[provider] = (u.byProvider[provider] || 0) + 1;
  await chrome.storage.local.set({ faiUsage: u });
}

async function getUsage() {
  const today = new Date().toISOString().slice(0, 10);
  const { faiUsage } = await chrome.storage.local.get('faiUsage');
  return (faiUsage && faiUsage.day === today) ? faiUsage : { day: today, requests: 0, inTok: 0, outTok: 0, searches: 0, byProvider: {} };
}

// ── Claude (Anthropic) ──────────────────────────────────────────────────

function claudeHeaders(apiKey) {
  return {
    'x-api-key': apiKey,
    'anthropic-version': ANTHROPIC_VERSION,
    'anthropic-dangerous-direct-browser-access': 'true',
  };
}

function buildClaudeBody({ prompt, systemPrompt, model, temperature, tools, maxTokens, effort, schema }) {
  const finalModel = model || FAI_MODELS.claude.default;
  const body = {
    model: finalModel,
    max_tokens: maxTokens || 4096,
    messages: [{ role: 'user', content: prompt }],
  };
  const system = (systemPrompt || '') + creativityHint(temperature);
  if (system) body.system = system;
  if (tools && tools.length) body.tools = tools;

  const outputConfig = {};
  if (effort && !NO_EFFORT_MODELS.test(finalModel)) outputConfig.effort = effort;
  if (schema) outputConfig.format = { type: 'json_schema', schema: schema.schema };
  if (Object.keys(outputConfig).length) body.output_config = outputConfig;
  return body;
}

// Returns {text} on success, null when the key/provider should be skipped,
// and throws only for a genuine request error (bad input).
async function callClaudeWithKey(apiKey, opts, timeoutMs = REQUEST_TIMEOUT_MS) {
  let body = buildClaudeBody(opts);
  let res = await postJSON(ANTHROPIC_URL, claudeHeaders(apiKey), body, timeoutMs);

  // An older saved model, or an account without a feature, can 400 on the
  // newer request options. Retry once with the plain request rather than
  // failing — every caller still parses the text defensively.
  if (res.status === 400 && body.output_config) {
    const msg = await errorMessage(res, 'Claude');
    if (/output_config|effort|json_schema|format|schema/i.test(msg)) {
      body = buildClaudeBody({ ...opts, effort: undefined, schema: undefined });
      res = await postJSON(ANTHROPIC_URL, claudeHeaders(apiKey), body, timeoutMs);
    } else {
      throw new Error(msg);
    }
  }

  if (RETRYABLE.has(res.status)) return null;
  if (!res.ok) throw new Error(await errorMessage(res, 'Claude'));

  let data = await res.json();
  const content = [...(data.content || [])];
  let usage = { in: data.usage?.input_tokens || 0, out: data.usage?.output_tokens || 0, searches: data.usage?.server_tool_use?.web_search_requests || 0 };

  // Long server-tool turns (web search) can pause; send the paused turn
  // back unchanged to let it finish. Capped so a stuck turn can't loop.
  for (let i = 0; i < 3 && data.stop_reason === 'pause_turn'; i++) {
    const cont = { ...body, messages: [...body.messages, { role: 'assistant', content: data.content }] };
    const r2 = await postJSON(ANTHROPIC_URL, claudeHeaders(apiKey), cont, timeoutMs);
    if (!r2.ok) break;
    data = await r2.json();
    content.push(...(data.content || []));
    usage.in += data.usage?.input_tokens || 0;
    usage.out += data.usage?.output_tokens || 0;
    usage.searches += data.usage?.server_tool_use?.web_search_requests || 0;
  }

  recordUsage('claude', usage.in, usage.out, usage.searches);

  // Keep only "text" blocks — thinking, server_tool_use, search results and
  // code-execution blocks are not meant to be shown to the user.
  const text = content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
  return { text };
}

async function callClaude(opts, keys) {
  for (const key of keys) {
    const result = await callClaudeWithKey(key, opts);
    if (result !== null) return result;
  }
  return null;
}

// ── Groq (free fallback) ────────────────────────────────────────────────

// GPT-OSS and Qwen are reasoning models; by default they spend a chunk of
// max_tokens on hidden reasoning before answering, which used to truncate
// long JSON. None of these tasks need heavy reasoning, so it's dialed down.
function reasoningParamsFor(model) {
  if (/gpt-oss/i.test(model || '')) return { reasoning_effort: 'low' };
  if (/qwen/i.test(model || '')) return { reasoning_effort: 'none' };
  return {};
}

function buildGroqBody({ prompt, systemPrompt, model, temperature, maxTokens, schema }) {
  const finalModel = model || FAI_MODELS.groq.default;
  const body = {
    model: finalModel,
    temperature: temperature ?? 0.7,
    // Groq's free tier counts prompt_tokens + max_tokens (the requested
    // ceiling) against the per-minute budget before the call runs, so this
    // stays modest. 3000 covers the largest real completion.
    max_tokens: maxTokens || 3000,
    ...reasoningParamsFor(finalModel),
    messages: [
      { role: 'system', content: systemPrompt || '' },
      { role: 'user', content: prompt },
    ],
  };
  if (schema) {
    body.response_format = {
      type: 'json_schema',
      json_schema: { name: schema.name, strict: true, schema: schema.schema },
    };
  }
  return body;
}

async function callGroqWithKey(apiKey, opts, allowWait) {
  const headers = { 'Authorization': `Bearer ${apiKey}` };
  let body = buildGroqBody(opts);
  let res = await postJSON(GROQ_URL, headers, body, REQUEST_TIMEOUT_MS);

  if (res.status === 400 && body.response_format) {
    // Model without strict schema support — retry as plain text.
    body = buildGroqBody({ ...opts, schema: undefined });
    res = await postJSON(GROQ_URL, headers, body, REQUEST_TIMEOUT_MS);
  }

  // Free-tier TPM limit: wait out a short retry-after once instead of
  // immediately burning the next key or falling back to paid Claude.
  if (res.status === 429 && allowWait) {
    const wait = parseFloat(res.headers.get('retry-after') || '');
    if (wait > 0 && wait <= MAX_RETRY_AFTER_S) {
      await sleep(wait * 1000 + 250);
      res = await postJSON(GROQ_URL, headers, body, REQUEST_TIMEOUT_MS);
    }
  }

  if (RETRYABLE.has(res.status)) return null;
  if (!res.ok) throw new Error(await errorMessage(res, 'Groq'));

  const data = await res.json();
  recordUsage('groq', data.usage?.prompt_tokens || 0, data.usage?.completion_tokens || 0);
  return { text: (data.choices?.[0]?.message?.content || '').trim() };
}

async function callGroq(opts, keys) {
  for (let i = 0; i < keys.length; i++) {
    // Only the last key waits on retry-after; earlier keys rotate immediately.
    const result = await callGroqWithKey(keys[i], opts, i === keys.length - 1);
    if (result !== null) return result;
  }
  return null;
}

// ── Text generation entry point (gig fields, bio, FAQs, CV, etc.) ──────

async function handleAIRequest(payload) {
  const stored = await getSettings();
  const provider = stored.provider || 'claude'; // 'claude' | 'groq'
  const temperature = payload.temperature ?? stored.temperature;

  const claudeKeys = keyList('anthropicKeys', 'anthropicApiKey', stored);
  const groqKeys = keyList('groqKeys', 'groqApiKey', stored);
  if (payload.apiKey && !groqKeys.includes(payload.apiKey)) groqKeys.push(payload.apiKey); // back-compat

  if (!claudeKeys.length && !groqKeys.length) {
    throw new Error('No API key set. Open the extension popup → AI tab and add a Claude and/or Groq key.');
  }

  const opts = {
    prompt: payload.prompt,
    systemPrompt: payload.systemPrompt,
    temperature,
    maxTokens: payload.maxTokens,
    effort: payload.effort || 'low',
    schema: payload.schema,
  };

  const order = payload.forceProvider ? [payload.forceProvider]
    : provider === 'groq' ? ['groq', 'claude'] : ['claude', 'groq'];

  let lastError = null;
  for (const p of order) {
    try {
      if (p === 'claude' && claudeKeys.length) {
        const r = await callClaude({ ...opts, model: stored.model }, claudeKeys);
        if (r) return { result: r.text, provider: 'claude' };
      }
      if (p === 'groq' && groqKeys.length) {
        const r = await callGroq({ ...opts, model: stored.groqModel }, groqKeys);
        if (r) return { result: r.text, provider: 'groq' };
      }
    } catch (e) {
      // A hard error from one provider shouldn't block the other.
      lastError = e;
    }
  }

  if (lastError) throw lastError;
  throw new Error('All configured API keys were rate-limited or unreachable. Wait a moment, or add a backup key.');
}

// ── Live market research (Claude web_search) ────────────────────────────
// A secondary, qualitative layer on top of content.js's first-party Fiverr
// data (real ranking gigs, prices, autocomplete). This fills in buyer
// sentiment, trending angles and seasonal context. Cached per niche so
// clicking five Generate buttons costs one research call, not five.

async function handleMarketResearch(payload) {
  const niche = (payload.niche || '').toLowerCase().trim();
  const cacheKey = `faiWebResearch:${niche}`;
  if (niche && !payload.force) {
    const cached = (await chrome.storage.local.get(cacheKey))[cacheKey];
    if (cached && Date.now() - cached.ts < RESEARCH_TTL_MS) return { result: cached.text, cached: true };
  }

  const stored = await getSettings();
  const claudeKeys = keyList('anthropicKeys', 'anthropicApiKey', stored);
  if (!claudeKeys.length) return { result: '' }; // web search is Claude-only

  const baseOpts = {
    prompt: payload.prompt,
    systemPrompt: payload.systemPrompt,
    model: stored.model,
    maxTokens: payload.maxTokens || 2048,
    effort: 'low',
  };
  // Newest tool version filters results in code before they reach the
  // context window (fewer input tokens). Fall back to the basic tool for
  // models without programmatic tool calling.
  const toolVariants = [
    [{ type: 'web_search_20260318', name: 'web_search', max_uses: 3, response_inclusion: 'excluded' }],
    [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }],
  ];

  for (const key of claudeKeys) {
    for (const tools of toolVariants) {
      try {
        const result = await callClaudeWithKey(key, { ...baseOpts, tools }, RESEARCH_TIMEOUT_MS);
        if (result === null) break; // key unusable — next key
        if (niche && result.text) {
          await chrome.storage.local.set({ [cacheKey]: { ts: Date.now(), text: result.text } });
        }
        return { result: result.text };
      } catch {
        // 400 on this tool variant — try the next variant.
      }
    }
  }
  return { result: '' }; // optional enrichment — never block generation
}
