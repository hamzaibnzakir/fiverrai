// ─────────────────────────────────────────────────────────────────────────
// Brainbox Gig AI — Power Tools (page side).
//
// Ported from the brainbox-power-features branch onto v5. Runs in the same
// content-script world as content.js, so Gig Health can reuse fields.js and
// the niche plan. Everything here is user initiated except draft
// checkpoints, which only save visible form values locally.
//
// Dropped from that branch on purpose: the Page Watcher (auto-reloading a
// Fiverr page on a timer looks like bot traffic and breaks this extension's
// "never navigates on its own" promise).
// ─────────────────────────────────────────────────────────────────────────

(() => {
  const clean = v => String(v || '').replace(/\s+/g, ' ').trim();
  const EDITOR_RE = /\/manage_gigs\/|\/sellers\/[^/]+\/edit/;

  const priceOf = text => {
    const m = clean(text).match(/\$\s?(\d[\d,]*(?:\.\d{1,2})?)/);
    return m ? Number(m[1].replace(/,/g, '')) : null;
  };
  function parseCount(value) {
    const raw = clean(value).toLowerCase().replace(/,/g, '');
    const m = raw.match(/(\d+(?:\.\d+)?)\s*([km])?/);
    if (!m) return 0;
    const base = Number(m[1]);
    return Math.round(m[2] === 'k' ? base * 1e3 : m[2] === 'm' ? base * 1e6 : base);
  }
  const reviewOf = text => {
    const m = clean(text).match(/\(?([\d.,]+\s*[km]?)\)?\s*(?:reviews?|ratings?)/i) || clean(text).match(/\b[1-5]\.\d\s*\(([\d.,]+\s*[km]?)\)/i);
    return m ? parseCount(m[1]) : 0;
  };
  const ratingOf = text => {
    const m = clean(text).match(/\b([1-5]\.\d)\b(?=\s*(?:\(|stars?|\/5|★))/i);
    return m ? Number(m[1]) : null;
  };
  const fingerprint = () => {
    const main = document.querySelector('main') || document.body;
    const text = clean(main?.innerText || '').slice(0, 20000);
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
    return `${text.length}:${h >>> 0}`;
  };

  // ── Page context (for the optimiser, thumbnails, competitor watch) ─────
  function context() {
    const title = clean(document.querySelector('h1')?.innerText || document.title);
    const description = clean(
      [...document.querySelectorAll('textarea,[contenteditable="true"],[class*="description" i] p')]
        .map(el => el.value || el.innerText).filter(Boolean).join(' ')
    ).slice(0, 12000);
    const pageText = clean(document.body?.innerText || '');
    const prices = [...pageText.matchAll(/\$\s?(\d[\d,]*(?:\.\d{1,2})?)/g)].map(m => Number(m[1].replace(/,/g, ''))).filter(Number.isFinite);
    return { url: location.href, title, description, price: prices.length ? Math.min(...prices) : null, fingerprint: fingerprint() };
  }

  // ── Opportunity scanner (Fiverr search/category pages) ─────────────────
  // Scores what's visible: cheaper gigs with few reviews ranking on page one
  // mean the niche still lets newcomers in.
  function scan() {
    const seen = new Set();
    const gigs = [];
    // Real gig URLs are fiverr.com/<seller>/<gig-slug>; skip site sections.
    const SECTIONS = /^\/(categories|search|users|sellers|pro|support|resources|cp|inbox|orders|start_selling|join|login|logo-maker|business|gigs)\b/;
    const isGigLink = a => {
      try {
        const u = new URL(a.href, location.href);
        return u.hostname === 'www.fiverr.com' && /^\/[^/]+\/[^/]+\/?$/.test(u.pathname) && !SECTIONS.test(u.pathname);
      } catch { return false; }
    };
    const links = [...document.querySelectorAll('a[href]')].filter(a => isGigLink(a) || /\/gigs\/|gig_id/.test(a.getAttribute('href')));
    for (const link of links) {
      const card = link.closest('article,li,[class*="gig-card" i],[class*="gig_card" i]') || link.parentElement || link;
      const text = clean(card.innerText || link.innerText);
      if (!text || text.length < 20 || priceOf(text) == null) continue;
      const title = clean((card.querySelector('h2,h3,h4,p') || link).innerText).slice(0, 180);
      if (title.length < 8 || seen.has(title)) continue;
      seen.add(title);
      const price = priceOf(text), reviews = reviewOf(text), rating = ratingOf(text);
      let score = 50;
      if (price != null) score += price <= 50 ? 12 : price <= 150 ? 7 : 2;
      score += reviews < 20 ? 18 : reviews < 100 ? 10 : reviews < 500 ? 3 : 0;
      if (rating) score += Math.round((rating - 3) * 6);
      if (title.length >= 35 && title.length <= 110) score += 7;
      gigs.push({ title, price, reviews, rating, score: Math.max(1, Math.min(100, score)), url: link.href });
      if (gigs.length >= 40) break;
    }
    return gigs.sort((a, b) => b.score - a.score);
  }

  function keywords() {
    const stop = new Set('the a an and or for with your you i to of in on from this that is are my by as at it be get can will our we do how'.split(' '));
    const counts = new Map();
    for (const { title } of scan()) {
      // Keep stopwords as gaps so two-word phrases never jump across them.
      const ws = title.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)
        .map(w => (w.length >= 3 && !stop.has(w) && !/^\d+$/.test(w)) ? w : null);
      for (let i = 0; i < ws.length; i++) {
        if (!ws[i]) continue;
        counts.set(ws[i], (counts.get(ws[i]) || 0) + 1);
        if (ws[i + 1]) { const bi = `${ws[i]} ${ws[i + 1]}`; counts.set(bi, (counts.get(bi) || 0) + 1); }
      }
    }
    return {
      terms: [...counts.entries()].filter(([t, c]) => c >= 2 || !t.includes(' '))
        .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, 20)
        .map(([term, count]) => ({ term, count, signal: count >= 5 ? 'strong' : count >= 3 ? 'emerging' : 'niche' })),
    };
  }

  // ── Gig health (uses v5's field specs on what's actually in the editor) ─
  function health() {
    const S = FAI_FIELDS.SPECS;
    const niche = typeof getKeywords === 'function' ? getKeywords() : '';
    const plan = niche && typeof getCachedStrategy === 'function' ? getCachedStrategy(niche) : null;
    const ctx = { primaryKeyword: plan?.primaryKeyword || '' };
    const rows = [];
    const add = (name, checks, note) => {
      if (!checks) return;
      const ok = checks.filter(c => c.ok).length;
      rows.push({ name, score: Math.round((ok / checks.length) * 100), note: note || (checks.some(c => !c.ok) ? `Needs work: ${checks.filter(c => !c.ok).map(c => c.label).join(' · ')}` : 'All checks pass') });
    };

    const titleEl = typeof findTitleEl === 'function' ? findTitleEl() : null;
    if (titleEl?.value) add('Title', S.title.check(titleEl.value.replace(/^i will\s+/i, ''), { ...ctx, limit: 74 }));

    const editor = document.querySelector('.ql-editor');
    if (editor && clean(editor.innerText)) {
      const text = clean(editor.innerText);
      const checks = [
        { ok: text.length <= 1200, label: `Fits 1,200 characters (${text.length})` },
        { ok: text.length >= 900, label: 'Uses the space (900+ characters)' },
        { ok: !ctx.primaryKeyword || text.toLowerCase().includes(ctx.primaryKeyword), label: 'Contains the primary keyword' },
        ...FAI_FIELDS.safety(text),
      ];
      add('Description', checks);
    }

    const pkgDescs = [...document.querySelectorAll('textarea[placeholder*="Describe the details"]')].map(e => e.value).filter(Boolean);
    if (pkgDescs.length) {
      add('Packages', [
        { ok: pkgDescs.length === 3, label: `3 tiers filled (${pkgDescs.length})` },
        { ok: pkgDescs.every(d => d.length <= 100), label: 'Descriptions ≤ 100 characters' },
        { ok: pkgDescs.every(d => d.length >= 50), label: 'Descriptions are specific' },
        ...FAI_FIELDS.safety(pkgDescs.join(' ')),
      ]);
    }

    const about = [...document.querySelectorAll('textarea')].find(t => t.value && /about|describe yourself|description/i.test(t.placeholder + (t.getAttribute('aria-label') || '')) && EDITOR_RE.test(location.href) && /sellers\//.test(location.href));
    if (about) add('About', S.about.check(about.value, { limit: 600 }));

    if (!rows.length) {
      return { score: null, breakdown: [], note: 'Open a gig editor step (or your profile editor) with some text filled in, then run this again.' };
    }
    return {
      score: Math.round(rows.reduce((a, r) => a + r.score, 0) / rows.length),
      breakdown: rows,
      note: ctx.primaryKeyword ? `Checked against your plan's keyword “${ctx.primaryKeyword}”.` : 'Tip: run any Write button once so health can check keyword placement too.',
    };
  }

  // ── Draft recovery ─────────────────────────────────────────────────────
  const FIELD_SEL = 'input:not([type="password"]):not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="file"]):not([type="checkbox"]):not(#fai-gig-niche),textarea,select,[contenteditable="true"]';
  const visibleFields = () => [...document.querySelectorAll(FIELD_SEL)].filter(el => el.offsetParent !== null);
  const keyOf = x => [x.id, x.name, x.placeholder, x.tag, x.type].map(v => clean(v).toLowerCase()).join('|');

  function fields() {
    return visibleFields().map((el, i) => ({
      i, tag: el.tagName, type: el.type || '', name: el.name || '', id: el.id || '', placeholder: el.placeholder || '',
      value: el.isContentEditable ? el.innerHTML : el.value,
      rich: !!el.isContentEditable,
    }));
  }

  function applyDraft(draft) {
    let count = 0;
    const current = visibleFields().map((el, i) => ({ el, i, id: el.id || '', name: el.name || '', placeholder: el.placeholder || '', tag: el.tagName, type: el.type || '' }));
    for (const item of draft || []) {
      let target = (item.id || item.name || item.placeholder) ? current.find(c => keyOf(c) === keyOf(item))?.el : null;
      if (!target) target = current[item.i]?.el;
      if (!target || item.value == null || item.value === '') continue;
      if (target.isContentEditable) {
        target.focus();
        document.execCommand('selectAll', false, null);
        document.execCommand(item.rich ? 'insertHTML' : 'insertText', false, item.value);
      } else if (target.tagName === 'SELECT') {
        target.value = item.value;
      } else {
        const proto = target.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        setter ? setter.call(target, item.value) : (target.value = item.value);
      }
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
      count++;
    }
    return count;
  }

  const draftKey = () => `bbDraft:${location.pathname}`;
  async function saveDraft(silent) {
    const draft = fields();
    if (!draft.some(f => clean(f.value))) return 0;
    await chrome.storage.local.set({ [draftKey()]: { url: location.href, savedAt: Date.now(), fields: draft } });
    if (!silent) pruneDrafts();
    return draft.length;
  }
  async function pruneDrafts() {
    const all = await chrome.storage.local.get(null);
    const drafts = Object.entries(all).filter(([k]) => k.startsWith('bbDraft:')).sort((a, b) => (b[1].savedAt || 0) - (a[1].savedAt || 0));
    const old = drafts.slice(20).map(([k]) => k);
    if (old.length) chrome.storage.local.remove(old);
  }
  async function restoreDraft() {
    const stored = (await chrome.storage.local.get(draftKey()))[draftKey()];
    if (!stored?.fields?.length) throw new Error('No saved draft for this page. Drafts are kept per gig step, so open the step you were editing.');
    return { count: applyDraft(stored.fields), savedAt: stored.savedAt };
  }

  // Automatic checkpoints on editor pages: only when the values changed,
  // and never while Brainbox is typing.
  let lastSaved = '';
  setInterval(() => {
    if (!EDITOR_RE.test(location.href) || document.querySelector('.fai-typing-target')) return;
    const snap = JSON.stringify(fields().map(f => f.value));
    if (snap === lastSaved) return;
    lastSaved = snap;
    saveDraft(true).catch(() => {});
  }, 15000);

  // ── Launcher (bottom-left, so it never covers Brainbox Studio) ─────────
  function mountLauncher() {
    if (document.getElementById('fai-tools-launcher')) return;
    const b = document.createElement('button');
    b.id = 'fai-tools-launcher';
    b.type = 'button';
    b.className = 'fai-tools-launcher';
    b.title = 'Open Brainbox Power Tools';
    b.innerHTML = '<span aria-hidden="true"></span>Power tools';
    b.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'OPEN_TOOLS' }));
    (document.body || document.documentElement).appendChild(b);
  }
  chrome.storage.local.get(['faiEnabled'], d => {
    if (d.faiEnabled === false) return;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountLauncher, { once: true });
    else mountLauncher();
  });

  // ── Messages from the Power Tools page ─────────────────────────────────
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    const handlers = {
      BB_SCAN_PAGE: () => ({ gigs: scan() }),
      BB_KEYWORDS: () => keywords(),
      BB_GIG_HEALTH: () => health(),
      BB_PAGE_CONTEXT: () => ({ ...context(), niche: typeof getKeywords === 'function' ? getKeywords() : '' }),
      BB_SAVE_DRAFT: async () => ({ count: await saveDraft(false) }),
      BB_RESTORE_DRAFT: () => restoreDraft(),
    };
    const fn = handlers[msg?.type];
    if (!fn) return false;
    Promise.resolve().then(fn).then(sendResponse).catch(e => sendResponse({ error: e?.message || 'Power tool failed.' }));
    return true;
  });
})();
