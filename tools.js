// Brainbox Power Tools page. Talks to the Fiverr tab the user picks (the
// one that opened this page by default) and to Groq through the background
// worker. Results are rendered as real DOM, never innerHTML with page data.

const $ = id => document.getElementById(id);

function h(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function out(id, ...nodes) { const o = $(id); o.textContent = ''; o.append(...nodes); }
function err(id, message) { out(id, h('p', 'err', message)); }
function muted(id, message) { out(id, h('p', 'muted', message)); }

// ── Target tab ───────────────────────────────────────────────────────────

let targetTabId = null;

async function loadTabs() {
  const sel = $('tabSelect');
  const tabs = await chrome.tabs.query({ url: 'https://www.fiverr.com/*' });
  const { faiToolsTarget } = await chrome.storage.session.get('faiToolsTarget').catch(() => ({}));
  sel.textContent = '';
  if (!tabs.length) {
    sel.appendChild(new Option('No Fiverr tab open', ''));
    targetTabId = null;
    return;
  }
  tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  for (const t of tabs) {
    const path = (() => { try { return new URL(t.url).pathname; } catch { return ''; } })();
    sel.appendChild(new Option(`${(t.title || 'Fiverr').replace(/\s*\|\s*Fiverr\s*$/i, '').slice(0, 60)}  ·  ${path.slice(0, 40)}`, String(t.id)));
  }
  const keep = tabs.find(t => t.id === targetTabId) || tabs.find(t => t.id === faiToolsTarget) || tabs[0];
  targetTabId = keep.id;
  sel.value = String(keep.id);
}
$('tabSelect').addEventListener('change', e => { targetTabId = Number(e.target.value) || null; });
$('refreshTabs').addEventListener('click', loadTabs);

async function send(type, payload = {}) {
  if (!targetTabId) throw new Error('Open a Fiverr page in another tab first, then press Refresh.');
  let res;
  try {
    res = await chrome.tabs.sendMessage(targetTabId, { type, payload });
  } catch {
    throw new Error('That Fiverr tab isn’t ready. Reload it once (the extension may have been updated), then try again.');
  }
  if (res?.error) throw new Error(res.error);
  return res;
}

async function ai(prompt, { maxTokens = 3500 } = {}) {
  const r = await chrome.runtime.sendMessage({ type: 'AI_REQUEST', payload: { prompt, temperature: 0.6, effort: 'medium', maxTokens } });
  if (r?.error) throw new Error(r.error);
  return r.result;
}

// Wraps a button: disables it, shows progress, reports errors in its panel.
function tool(btnId, outId, busyLabel, fn) {
  const btn = $(btnId);
  const label = btn.textContent;
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = busyLabel;
    try { await fn(); }
    catch (e) { err(outId, e.message); }
    finally { btn.disabled = false; btn.textContent = label; }
  });
}

function textResult(outId, text) {
  const box = h('div', 'text', text);
  const copy = h('button', 'btn ghost copy', 'Copy');
  copy.addEventListener('click', async () => { await navigator.clipboard.writeText(text); copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy'; }, 1500); });
  out(outId, box, copy);
}

const scoreCls = s => (s >= 75 ? 'score hi' : s >= 55 ? 'score mid' : 'score');

// ── Research ─────────────────────────────────────────────────────────────

tool('scanBtn', 'scanOut', 'Scanning…', async () => {
  const { gigs } = await send('BB_SCAN_PAGE');
  if (!gigs.length) return muted('scanOut', 'No gig cards found. Open a Fiverr search results page for your niche.');
  const table = h('table');
  const head = h('tr');
  ['Score', 'Gig', 'Price', 'Reviews'].forEach(t => head.appendChild(h('th', '', t)));
  table.appendChild(head);
  for (const g of gigs.slice(0, 15)) {
    const tr = h('tr');
    const s = h('td'); s.appendChild(h('span', scoreCls(g.score), String(g.score)));
    const t = h('td'); const a = h('a', '', g.title); a.href = g.url; a.target = '_blank'; t.appendChild(a);
    tr.append(s, t, h('td', 'num', g.price ? `$${g.price}` : '—'), h('td', 'num', String(g.reviews || 0)));
    table.appendChild(tr);
  }
  const avg = Math.round(gigs.reduce((a, g) => a + g.score, 0) / gigs.length);
  const wrap = h('div', 'scroll'); wrap.appendChild(table);
  out('scanOut', h('p', 'muted', `${gigs.length} gigs on the page · average opportunity ${avg}/100`), wrap);
});

tool('keywordBtn', 'keywordOut', 'Reading titles…', async () => {
  const { terms } = await send('BB_KEYWORDS');
  if (!terms.length) return muted('keywordOut', 'No titles found. Open a Fiverr search results page for your niche.');
  const chips = h('div', 'chips');
  for (const t of terms) {
    const c = h('span', `chip ${t.signal}`, t.term);
    c.appendChild(h('b', '', `×${t.count}`));
    chips.appendChild(c);
  }
  out('keywordOut', chips, h('p', 'muted', 'Outlined terms appear in 5+ ranking titles. Use them as tags and secondary keywords, not all in your title.'));
});

tool('pricingBtn', 'pricingOut', 'Analysing…', async () => {
  const { gigs } = await send('BB_SCAN_PAGE');
  const prices = gigs.map(g => g.price).filter(Number.isFinite).sort((a, b) => a - b);
  if (prices.length < 3) return muted('pricingOut', 'Not enough visible prices. Open a Fiverr search results page for your niche.');
  const q = p => prices[Math.min(prices.length - 1, Math.floor(p * (prices.length - 1)))];
  const mid = q(0.5);
  const stats = h('div', 'stats');
  for (const [v, l] of [[`$${prices[0]}`, 'lowest'], [`$${mid}`, 'median'], [`$${prices.at(-1)}`, 'highest']]) {
    const s = h('div', 'stat'); s.append(h('b', '', v), h('span', '', l)); stats.appendChild(s);
  }
  const tiers = h('div', 'stats');
  const basic = Math.max(5, Math.round(q(0.25)));
  const standard = Math.max(basic + 5, Math.round(mid));
  const premium = Math.max(standard + 10, Math.round(q(0.85) * 1.1));
  for (const [v, l] of [[`$${basic}`, 'basic'], [`$${standard}`, 'standard'], [`$${premium}`, 'premium']]) {
    const s = h('div', 'stat'); s.append(h('b', '', v), h('span', '', l)); tiers.appendChild(s);
  }
  out('pricingOut', h('p', 'muted', `From ${prices.length} visible gigs:`), stats, h('p', 'muted', 'Suggested tiers (basic near the lower quarter, standard at the median, premium above the top cluster):'), tiers);
});

// ── Your gig ─────────────────────────────────────────────────────────────

tool('healthBtn', 'healthOut', 'Checking…', async () => {
  const r = await send('BB_GIG_HEALTH');
  if (r.score == null) return muted('healthOut', r.note);
  const nodes = [];
  const top = h('div'); top.append(h('span', 'big', `${r.score}`), document.createTextNode(' / 100'));
  nodes.push(top);
  for (const row of r.breakdown) {
    const d = h('div', 'row');
    const t = h('div', 'top'); t.append(h('span', '', row.name), h('span', '', `${row.score}%`));
    const bar = h('div', 'bar'); const fill = h('i'); fill.style.width = `${row.score}%`; bar.appendChild(fill);
    d.append(t, bar, h('div', 'note', row.note));
    nodes.push(d);
  }
  nodes.push(h('p', 'muted', r.note));
  out('healthOut', ...nodes);
});

tool('optimiseBtn', 'optimiseOut', 'Thinking…', async () => {
  const p = await send('BB_PAGE_CONTEXT');
  const goal = $('optimiseGoal').value.trim() || 'more clicks and more qualified orders';
  const text = await ai(`You are optimising a Fiverr gig for: ${goal}.
Fiverr limits: title 80 characters including "I will", 5 tags of up to 20 characters, package descriptions 100 characters, description 1,200 characters, FAQ answers 300 characters.
First diagnose what's weak in the current gig (be specific). Then give:
1) A better title (keyword in the first 4 words, within the limit)
2) An improved description (within 1,200 characters)
3) 5 tags
4) Package positioning and pricing advice
5) 5 FAQs
6) The three changes that matter most, and why
Never invent credentials, reviews, results or certifications. No contact details. Plain text with clear headings.

Current gig/page:
${JSON.stringify(p).slice(0, 14000)}`);
  textResult('optimiseOut', text);
});

tool('thumbBtn', 'thumbOut', 'Designing…', async () => {
  const p = await send('BB_PAGE_CONTEXT');
  const text = await ai(`Create 3 clearly different Fiverr gig thumbnail concepts for the gig below. For each: a short headline (max 5 words), layout and visual hierarchy, colour palette, one proof element, and a complete image-generation prompt sized 1280 × 769 that keeps text 70px from the edges and stays readable at small sizes.
Never use real brand logos, fake reviews, fake badges or misleading claims.

Gig/page:
${JSON.stringify(p).slice(0, 10000)}`, { maxTokens: 3000 });
  textResult('thumbOut', text);
});

// ── Plan a new gig ───────────────────────────────────────────────────────

tool('wizardBtn', 'wizardOut', 'Planning the gig…', async () => {
  const niche = $('wizardNiche').value.trim();
  if (!niche) throw new Error('Describe the service you want to sell first.');
  const text = await ai(`Plan a complete Fiverr gig for this service: ${niche}.
First think about who buys it, what exact words they search, and how competitors describe it. Then write, staying inside Fiverr's limits:
TITLE (after "I will", max 74 characters, keyword first)
CATEGORY and SUBCATEGORY suggestion
5 TAGS (each max 20 characters)
3 PACKAGES with name, one-sentence description (max 100 characters), price, delivery days and revisions
DESCRIPTION (max 1,200 characters)
5 FAQs (question max 70 characters, answer max 300)
3 BUYER REQUIREMENTS questions
THUMBNAIL BRIEF
Every claim must be defensible. Never invent credentials, reviews, client results or certifications. No contact details.`, { maxTokens: 4000 });
  textResult('wizardOut', text);
});

// ── Safety net ───────────────────────────────────────────────────────────

tool('saveDraft', 'draftOut', 'Saving…', async () => {
  const r = await send('BB_SAVE_DRAFT');
  muted('draftOut', r.count ? `Saved ${r.count} fields from this step.` : 'Nothing to save on this page yet.');
});

tool('restoreDraft', 'draftOut', 'Restoring…', async () => {
  const r = await send('BB_RESTORE_DRAFT');
  const when = new Date(r.savedAt).toLocaleString();
  muted('draftOut', `Restored ${r.count} fields from ${when}. Check them, then save on Fiverr.`);
});

tool('addCompetitor', 'competitorOut', 'Saving snapshot…', async () => {
  const r = await send('BB_PAGE_CONTEXT');
  if (!/fiverr\.com\/[^/]+\/[^/?#]+/.test(r.url) || /manage_gigs|search|categories|sellers\//.test(r.url)) {
    throw new Error('Open a competitor’s gig page (fiverr.com/username/gig-name) in the selected tab.');
  }
  const key = r.url.split('?')[0];
  const list = (await chrome.storage.local.get('bbCompetitors')).bbCompetitors || [];
  const old = list.find(x => x.url === key);
  const item = { url: key, title: r.title, description: r.description.slice(0, 4000), price: r.price, fp: r.fingerprint, checkedAt: Date.now() };
  const next = old ? list.map(x => (x.url === key ? item : x)) : [item, ...list].slice(0, 50);
  await chrome.storage.local.set({ bbCompetitors: next });
  if (!old) return muted('competitorOut', 'Snapshot saved. Come back later and snapshot it again to see what changed.');
  const changes = [];
  if (old.title !== item.title) changes.push(`Title: “${old.title}” → “${item.title}”`);
  if (old.price !== item.price) changes.push(`Starting price: $${old.price ?? '—'} → $${item.price ?? '—'}`);
  if (old.description !== item.description) changes.push(`Description changed (${old.description.length} → ${item.description.length} characters)`);
  if (!changes.length && old.fp !== item.fp) changes.push('Something else on the page changed (reviews, images or packages).');
  const since = new Date(old.checkedAt).toLocaleDateString();
  if (!changes.length) return muted('competitorOut', `No change since ${since}. Snapshot refreshed.`);
  const ul = h('div');
  ul.appendChild(h('p', 'muted', `Changed since ${since}:`));
  changes.forEach(c => ul.appendChild(h('div', 'row', c)));
  out('competitorOut', ul);
});

tool('listCompetitors', 'competitorOut', 'Loading…', async () => {
  const list = (await chrome.storage.local.get('bbCompetitors')).bbCompetitors || [];
  if (!list.length) return muted('competitorOut', 'No competitors watched yet.');
  const table = h('table');
  const head = h('tr'); ['Gig', 'From', 'Checked'].forEach(t => head.appendChild(h('th', '', t))); table.appendChild(head);
  for (const c of list.slice(0, 20)) {
    const tr = h('tr');
    const t = h('td'); const a = h('a', '', c.title || c.url); a.href = c.url; a.target = '_blank'; t.appendChild(a);
    tr.append(t, h('td', 'num', c.price ? `$${c.price}` : '—'), h('td', 'num', new Date(c.checkedAt).toLocaleDateString()));
    table.appendChild(tr);
  }
  out('competitorOut', table);
});

loadTabs();
