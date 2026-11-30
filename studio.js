// ─────────────────────────────────────────────────────────────────────────
// Brainbox Studio — the live panel shown while the extension works.
//
// Every stage is real, not decoration: research numbers come from the
// Fiverr scrape, the "thinking" stream is the model's actual reasoning as
// Groq streams it, the plan chips are the strategy it settled on, the
// checklist is fields.js validating the output, and the meter tracks the
// characters as they're typed into Fiverr's field.
//
// Rendered in a closed Shadow DOM so Fiverr's CSS can't reach it (and ours
// can't leak out). Honors prefers-reduced-motion.
// ─────────────────────────────────────────────────────────────────────────

var Studio = (() => {
  const STAGES = [
    ['research', 'Research'],
    ['plan', 'Think'],
    ['write', 'Write'],
    ['check', 'Check'],
    ['type', 'Type'],
  ];
  const TIPS = [
    'Fiverr titles get 80 characters including "I will". Your keyword goes in the first four words.',
    'Each search tag can be 20 characters. Five tags, five different searches.',
    'Package descriptions cap at 100 characters, so every word has to name a deliverable.',
    'The description holds 1,200 characters. Studio aims for 1,000–1,180 so nothing gets cut.',
    'FAQ answers can run to 300 characters. Specific numbers beat promises.',
    'Contact details anywhere in a gig can get it removed. Studio checks every field for them.',
    'Your About section caps at 600 characters and needs a space after every full stop.',
    'Gig images: 1280 × 769 is the size Fiverr recommends. You can add up to three.',
    'Words like "seamless" and "top-notch" are banned here. Buyers skim past them.',
    'Planning runs once per niche, then every field reuses it, so later buttons are faster.',
  ];

  let host, root, els = {}, state = {}, tipTimer, clockTimer, hideTimer, waitTimer;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  .panel {
    --ink: #1B2430; --ink-2: #26313F; --line: #334050; --text: #E9EDF2; --dim: #9AA5B4;
    --mark: #F5C518; --ok: #4ADE80; --bad: #FB923C;
    position: fixed; right: 20px; bottom: 20px; z-index: 2147483000;
    width: 360px; max-width: calc(100vw - 32px);
    background: var(--ink); color: var(--text); border-radius: 14px;
    font: 13px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    box-shadow: 0 18px 48px rgba(10, 15, 22, .38), 0 0 0 1px rgba(255,255,255,.04);
    overflow: hidden;
    transform-origin: bottom right;
    animation: enter .42s cubic-bezier(.2,.9,.25,1.15) both;
  }
  .panel.min { width: auto; cursor: pointer; }
  .panel.min .body, .panel.min .rail, .panel.min .tips { display: none; }
  @keyframes enter { from { opacity: 0; transform: translateY(18px) scale(.94); } }

  .head { display: flex; align-items: center; gap: 10px; padding: 12px 14px 10px; }
  .logo { width: 22px; height: 22px; border-radius: 6px; border: 2px solid var(--mark); display: grid; place-items: center; flex-shrink: 0; }
  .logo i { width: 8px; height: 8px; border-radius: 2px; background: #fff; }
  .running .logo i { animation: beat 1.1s ease-in-out infinite; }
  @keyframes beat { 50% { transform: scale(.55) rotate(45deg); background: var(--mark); } }
  .title { flex: 1; min-width: 0; }
  .title b { display: block; font-size: 13.5px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .title span { font-size: 11.5px; color: var(--dim); }
  .clock { font-variant-numeric: tabular-nums; font-size: 12px; color: var(--dim); }
  .x { background: none; border: 0; color: var(--dim); cursor: pointer; font: 600 12px system-ui, sans-serif; padding: 4px 6px; border-radius: 6px; }
  .x:hover { color: var(--text); background: var(--ink-2); }

  .rail { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; padding: 0 14px 12px; }
  .step { font-size: 10.5px; color: var(--dim); text-align: center; }
  .step .bar { height: 4px; border-radius: 4px; background: var(--line); margin-bottom: 5px; overflow: hidden; position: relative; }
  .step.active { color: var(--text); font-weight: 600; }
  .step.active .bar::after {
    content: ''; position: absolute; inset: 0; width: 45%; border-radius: 4px; background: var(--mark);
    animation: sweep 1.1s ease-in-out infinite;
  }
  .step.done .bar { background: var(--mark); }
  .step.done { color: var(--text); }
  @keyframes sweep { from { transform: translateX(-100%); } to { transform: translateX(230%); } }

  .body { padding: 0 14px 12px; min-height: 120px; }
  .view { display: none; animation: fade .25s ease both; }
  .view.on { display: block; }
  @keyframes fade { from { opacity: 0; transform: translateY(4px); } }

  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .stat { background: var(--ink-2); border-radius: 9px; padding: 8px 9px; }
  .stat b { display: block; font-size: 18px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .stat span { font-size: 10.5px; color: var(--dim); }
  .scan { height: 34px; margin-top: 8px; border-radius: 9px; background: var(--ink-2); position: relative; overflow: hidden; display: flex; align-items: center; padding: 0 10px; font-size: 11.5px; color: var(--dim); }
  .scan::before {
    content: ''; position: absolute; top: 0; bottom: 0; width: 60px; left: -60px;
    background: linear-gradient(90deg, transparent, rgba(245,197,24,.28), transparent);
    animation: scan 1.6s linear infinite;
  }
  @keyframes scan { to { left: 100%; } }

  .label { font-size: 10.5px; color: var(--dim); margin: 2px 0 5px; display: flex; justify-content: space-between; }
  .stream {
    height: 104px; overflow: hidden; position: relative; font-size: 12px; line-height: 1.5; color: #C9D2DD;
    font-style: italic; white-space: pre-wrap; word-break: break-word;
    -webkit-mask-image: linear-gradient(transparent, #000 34%);
            mask-image: linear-gradient(transparent, #000 34%);
    display: flex; flex-direction: column; justify-content: flex-end;
  }
  .stream .cur { display: inline-block; width: 7px; height: 13px; background: var(--mark); vertical-align: -2px; margin-left: 2px; animation: blink .9s steps(2) infinite; font-style: normal; }
  @keyframes blink { 50% { opacity: 0; } }
  .chips { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
  .chip { background: var(--ink-2); border: 1px solid var(--line); border-radius: 7px; padding: 4px 8px; font-size: 11.5px; max-width: 100%; animation: pop .38s cubic-bezier(.2,.9,.3,1.4) both; }
  .chip i { font-style: normal; color: var(--dim); margin-right: 4px; }
  .chip.key { border-color: var(--mark); }
  @keyframes pop { from { opacity: 0; transform: scale(.6) translateY(6px); } }

  .skel { display: grid; gap: 7px; padding-top: 4px; }
  .skel i { height: 9px; border-radius: 5px; background: linear-gradient(90deg, var(--ink-2) 0%, #3A4757 50%, var(--ink-2) 100%); background-size: 200% 100%; animation: shimmer 1.3s linear infinite; }
  .skel i:nth-child(2) { width: 86%; } .skel i:nth-child(3) { width: 64%; } .skel i:nth-child(4) { width: 78%; }
  @keyframes shimmer { to { background-position: -200% 0; } }
  .note { font-size: 11.5px; color: var(--dim); margin-top: 8px; }

  .checks { list-style: none; display: grid; gap: 5px; }
  .checks li { display: flex; gap: 8px; align-items: flex-start; font-size: 12px; animation: slide .3s ease both; }
  .checks li::before { content: ''; flex-shrink: 0; width: 14px; height: 14px; margin-top: 1px; border-radius: 50%; background: var(--ok); -webkit-mask: var(--tick) center/10px no-repeat; mask: var(--tick) center/10px no-repeat; }
  .checks { --tick: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M1.5 5.2l2.2 2.2L8.5 2.6' stroke='black' stroke-width='1.8' fill='none' stroke-linecap='round'/%3E%3C/svg%3E"); }
  .checks li.fix::before { background: var(--mark); -webkit-mask: none; mask: none; border-radius: 3px; width: 10px; height: 10px; margin: 3px 2px 0; animation: spin 1s linear infinite; }
  .checks li.fix { color: #FBE7A1; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes slide { from { opacity: 0; transform: translateX(-8px); } }

  .meter { height: 10px; border-radius: 6px; background: var(--ink-2); position: relative; overflow: hidden; }
  .meter .sweet { position: absolute; top: 0; bottom: 0; background: rgba(74,222,128,.18); border-left: 1px dashed rgba(74,222,128,.6); border-right: 1px dashed rgba(74,222,128,.6); }
  .meter .fill { position: absolute; left: 0; top: 0; bottom: 0; width: 0; background: var(--mark); border-radius: 6px; transition: width .08s linear, background .2s; }
  .meter .fill.in { background: var(--ok); }
  .count { font-variant-numeric: tabular-nums; }
  .typed { margin-top: 8px; font-size: 12.5px; color: var(--text); max-height: 58px; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-end; white-space: pre-wrap; word-break: break-word; }

  .summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .wait { display: flex; align-items: center; gap: 12px; }
  .ring { width: 46px; height: 46px; flex-shrink: 0; }
  .ring circle { fill: none; stroke-width: 4; }
  .ring .bg { stroke: var(--ink-2); }
  .ring .fg { stroke: var(--mark); stroke-linecap: round; transform: rotate(-90deg); transform-origin: center; transition: stroke-dashoffset 1s linear; }
  .err { color: #FDBA74; font-size: 12.5px; }

  .tips { border-top: 1px solid var(--line); padding: 9px 14px 11px; font-size: 11.5px; color: var(--dim); min-height: 40px; }
  .tips b { color: var(--mark); font-weight: 600; margin-right: 4px; }
  .tips p { animation: fade .4s ease both; }

  .burst { position: fixed; pointer-events: none; z-index: 2147483001; width: 7px; height: 7px; border-radius: 2px; }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation: none !important; transition: none !important; }
  }`;

  function h(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function build() {
    host = document.createElement('div');
    host.id = 'fai-studio-host';
    root = host.attachShadow({ mode: 'closed' });
    const style = h('style'); style.textContent = CSS;
    const panel = h('section', 'panel');
    panel.setAttribute('role', 'status');
    panel.setAttribute('aria-live', 'polite');

    const head = h('div', 'head');
    const logo = h('div', 'logo'); logo.appendChild(h('i'));
    const title = h('div', 'title');
    els.field = h('b', '', 'Brainbox Studio');
    els.sub = h('span', '', '');
    title.append(els.field, els.sub);
    els.clock = h('div', 'clock', '0s');
    els.stop = h('button', 'x', 'Stop');
    els.min = h('button', 'x', 'Hide');
    head.append(logo, title, els.clock, els.stop, els.min);

    const rail = h('div', 'rail');
    els.steps = {};
    for (const [k, label] of STAGES) {
      const s = h('div', 'step'); s.append(h('div', 'bar'), document.createTextNode(label));
      els.steps[k] = s; rail.appendChild(s);
    }

    const body = h('div', 'body');
    els.views = {};
    const view = k => { const v = h('div', 'view'); els.views[k] = v; body.appendChild(v); return v; };

    // research
    const r = view('research');
    const stats = h('div', 'stats');
    els.rGigs = statBox(stats, '—', 'ranking gigs');
    els.rMedian = statBox(stats, '—', 'median price');
    els.rTerms = statBox(stats, '—', 'buyer searches');
    els.rScan = h('div', 'scan', 'Reading Fiverr search results…');
    r.append(stats, els.rScan);

    // plan
    const p = view('plan');
    els.pLabel = h('div', 'label'); els.pLabel.append(h('span', '', 'Thinking'), h('span', 'count', ''));
    els.stream = h('div', 'stream');
    els.streamText = h('span'); els.streamCur = h('span', 'cur');
    els.stream.append(els.streamText, els.streamCur);
    els.chips = h('div', 'chips');
    p.append(els.pLabel, els.stream, els.chips);

    // write
    const w = view('write');
    const sk = h('div', 'skel'); for (let i = 0; i < 4; i++) sk.appendChild(h('i'));
    els.wNote = h('p', 'note', '');
    els.wChips = h('div', 'chips');
    w.append(sk, els.wNote, els.wChips);

    // check
    const c = view('check');
    els.checks = h('ul', 'checks');
    els.cNote = h('p', 'note', '');
    c.append(els.checks, els.cNote);

    // type
    const t = view('type');
    els.tLabel = h('div', 'label'); els.tLabel.append(h('span', '', 'Typing into Fiverr'), els.tCount = h('span', 'count', ''));
    const meter = h('div', 'meter');
    els.sweet = h('div', 'sweet'); els.fill = h('div', 'fill');
    meter.append(els.sweet, els.fill);
    els.typed = h('div', 'typed');
    t.append(els.tLabel, meter, els.typed);

    // wait (rate limit)
    const wt = view('wait');
    const waitRow = h('div', 'wait');
    waitRow.innerHTML = '<svg class="ring" viewBox="0 0 46 46"><circle class="bg" cx="23" cy="23" r="19"/><circle class="fg" cx="23" cy="23" r="19" stroke-dasharray="119.4" stroke-dashoffset="0"/></svg>';
    els.ringFg = waitRow.querySelector('.fg');
    els.waitText = h('div', '');
    waitRow.appendChild(els.waitText);
    wt.appendChild(waitRow);

    // done / error
    const d = view('done');
    els.summary = h('div', 'summary');
    els.dNote = h('p', 'note', '');
    d.append(els.summary, els.dNote);
    const e = view('error');
    els.errText = h('p', 'err', '');
    e.appendChild(els.errText);

    els.tips = h('div', 'tips');
    panel.append(head, rail, body, els.tips);
    root.append(style, panel);
    els.panel = panel;

    els.min.addEventListener('click', (ev) => { ev.stopPropagation(); panel.classList.toggle('min'); els.min.textContent = panel.classList.contains('min') ? 'Show' : 'Hide'; });
    panel.addEventListener('click', () => { if (panel.classList.contains('min')) { panel.classList.remove('min'); els.min.textContent = 'Hide'; } });
    els.stop.addEventListener('click', (ev) => { ev.stopPropagation(); state.onStop?.(); });
    document.documentElement.appendChild(host);
  }

  function statBox(parent, value, label) {
    const s = h('div', 'stat'); const b = h('b', '', value);
    s.append(b, h('span', '', label)); parent.appendChild(s); return b;
  }

  function show(view) {
    for (const [k, v] of Object.entries(els.views)) v.classList.toggle('on', k === view);
  }

  function countUp(el, to, prefix = '') {
    if (to == null) { el.textContent = '—'; return; }
    if (reduced()) { el.textContent = prefix + to; return; }
    const start = performance.now(), dur = 700;
    const tick = (now) => {
      const p = Math.min(1, (now - start) / dur);
      el.textContent = prefix + Math.round(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function rotateTip() {
    const tip = TIPS[state.tipIndex++ % TIPS.length];
    els.tips.textContent = '';
    const p = h('p'); p.append(h('b', '', 'Tip'), document.createTextNode(tip));
    els.tips.appendChild(p);
  }

  // ── Public API ─────────────────────────────────────────────────────────

  function open(fieldLabel, { onStop } = {}) {
    if (!host || !host.isConnected) build();
    clearTimeout(hideTimer); clearInterval(tipTimer); clearInterval(clockTimer); clearInterval(waitTimer);
    state = { onStop, started: Date.now(), reasoningChars: 0, tipIndex: Math.floor(Math.random() * TIPS.length) };
    host.style.display = '';
    els.panel.classList.remove('min');
    els.panel.classList.add('running');
    els.min.textContent = 'Hide';
    els.stop.style.display = '';
    els.field.textContent = fieldLabel;
    els.sub.textContent = 'Starting…';
    els.streamText.textContent = '';
    els.chips.textContent = '';
    els.wChips.textContent = '';
    els.checks.textContent = '';
    els.typed.textContent = '';
    for (const s of Object.values(els.steps)) s.className = 'step';
    rotateTip();
    tipTimer = setInterval(rotateTip, 6000);
    clockTimer = setInterval(() => { els.clock.textContent = `${Math.round((Date.now() - state.started) / 1000)}s`; }, 500);
  }

  function stage(key, sub) {
    if (!els.panel) return;
    let passed = true;
    for (const [k] of STAGES) {
      if (k === key) { els.steps[k].className = 'step active'; passed = false; }
      else els.steps[k].className = passed ? 'step done' : 'step';
    }
    show(key);
    if (sub) els.sub.textContent = sub;
  }

  function research(brief, kw, enabled) {
    stage('research', `Researching “${kw}”`);
    if (!brief) {
      for (const e of [els.rGigs, els.rMedian, els.rTerms]) e.textContent = '—';
      els.rScan.textContent = enabled === false ? 'Research is off — planning from the niche alone'
        : enabled === true ? 'No live data found for this niche — planning from the niche alone'
        : 'Reading Fiverr search results…';
      return;
    }
    countUp(els.rGigs, brief.count || null);
    countUp(els.rMedian, brief.medianPrice || null, '$');
    countUp(els.rTerms, (brief.autocompleteTerms || []).length || null);
    els.rScan.textContent = brief.webInsights ? 'Fiverr data + web search on current buyer demand' : 'Fiverr search data loaded';
  }

  function reason(delta) {
    if (!els.streamText) return;
    state.reasoningChars += delta.length;
    // Keep the visible tail short so the stream scrolls like live thought.
    const t = (els.streamText.textContent + delta).slice(-900);
    els.streamText.textContent = t;
    els.pLabel.lastChild.textContent = `${Math.round(state.reasoningChars / 4)} tokens of thought`;
  }

  function addChip(parent, k, v, key) {
    if (!v) return;
    const c = h('span', 'chip' + (key ? ' key' : ''));
    c.append(h('i', '', k), document.createTextNode(String(v)));
    c.style.animationDelay = `${parent.children.length * 90}ms`;
    parent.appendChild(c);
  }

  function plan(s) {
    if (!s) return;
    els.streamCur.style.display = 'none';
    addChip(els.chips, 'Keyword', s.primaryKeyword, true);
    addChip(els.chips, 'Buyer', s.buyer);
    addChip(els.chips, 'Angle', s.angle);
    if (s.priceAnchors) addChip(els.chips, 'Prices', `$${s.priceAnchors.basic} / $${s.priceAnchors.standard} / $${s.priceAnchors.premium}`);
  }

  function writing(note, s) {
    stage('write', note);
    els.wNote.textContent = s ? 'Writing to the plan:' : 'Writing…';
    els.wChips.textContent = '';
    if (s) {
      addChip(els.wChips, 'Keyword', s.primaryKeyword, true);
      addChip(els.wChips, 'Tone', s.tone);
      (s.secondaryKeywords || []).slice(0, 3).forEach(k => addChip(els.wChips, '+', k));
    }
  }

  function checks(list, revising) {
    stage('check', revising ? 'Fixing what didn’t pass' : 'Checking against Fiverr’s rules');
    els.checks.textContent = '';
    list.forEach((c, i) => {
      const li = h('li', c.ok ? '' : 'fix', c.label);
      li.style.animationDelay = `${i * 70}ms`;
      els.checks.appendChild(li);
    });
    const bad = list.filter(c => !c.ok).length;
    els.cNote.textContent = bad ? `${bad} to fix — rewriting those parts now` : `All ${list.length} checks passed`;
  }

  function typing(label, { limit, sweet } = {}) {
    stage('type', `Typing: ${label}`);
    state.limit = limit;
    els.typed.textContent = '';
    els.fill.style.width = '0';
    if (limit && sweet) {
      els.sweet.style.display = '';
      els.sweet.style.left = `${(sweet[0] / limit) * 100}%`;
      els.sweet.style.width = `${((sweet[1] - sweet[0]) / limit) * 100}%`;
    } else els.sweet.style.display = 'none';
    els.tCount.textContent = limit ? `0 / ${limit}` : '';
  }

  // Called by humanType for every character.
  function typed(text, sweet) {
    if (!els.typed) return;
    els.typed.textContent = text.slice(-220);
    const lim = state.limit;
    if (lim) {
      els.fill.style.width = `${Math.min(100, (text.length / lim) * 100)}%`;
      els.fill.classList.toggle('in', !!sweet && text.length >= sweet[0] && text.length <= sweet[1]);
      els.tCount.textContent = `${text.length} / ${lim}`;
    } else {
      els.tCount.textContent = `${text.length} characters`;
    }
  }

  function wait(seconds) {
    show('wait');
    els.sub.textContent = 'Groq free-tier pause';
    let left = seconds;
    const total = seconds;
    const draw = () => {
      els.waitText.textContent = `Groq's free tier allows a set amount per minute. Picking up again in ${left}s.`;
      els.ringFg.style.strokeDashoffset = String(119.4 * (1 - left / total));
    };
    draw();
    clearInterval(waitTimer);
    waitTimer = setInterval(() => { left = Math.max(0, left - 1); draw(); if (!left) clearInterval(waitTimer); }, 1000);
  }

  function done({ title, stats = [], note, target } = {}) {
    if (!els.panel) return;
    clearInterval(tipTimer); clearInterval(clockTimer); clearInterval(waitTimer);
    for (const s of Object.values(els.steps)) s.className = 'step done';
    els.panel.classList.remove('running');
    els.stop.style.display = 'none';
    show('done');
    els.sub.textContent = title || 'Done';
    els.summary.textContent = '';
    stats.slice(0, 3).forEach(([v, l]) => statBox(els.summary, v, l));
    els.dNote.textContent = note || 'Review it, then save on Fiverr.';
    burst(target);
    hideTimer = setTimeout(() => { els.panel.classList.add('min'); els.min.textContent = 'Show'; }, 7000);
  }

  function fail(message) {
    if (!els.panel) return;
    clearInterval(tipTimer); clearInterval(clockTimer); clearInterval(waitTimer);
    els.panel.classList.remove('running');
    els.stop.style.display = 'none';
    show('error');
    els.sub.textContent = 'Stopped';
    els.errText.textContent = message;
  }

  function close() { if (host) host.style.display = 'none'; }

  // Little burst of brand squares from the finished field.
  function burst(target) {
    if (reduced()) return;
    const r = (target && target.getBoundingClientRect && target.getBoundingClientRect()) || els.panel.getBoundingClientRect();
    if (!r.width) return;
    const ox = r.left + Math.min(r.width, 260) / 2, oy = r.top + Math.min(r.height, 60) / 2;
    const colors = ['#F5C518', '#1B2430', '#0F766E', '#F5C518', '#FFFFFF'];
    for (let i = 0; i < 26; i++) {
      const p = document.createElement('i');
      p.className = 'burst';
      p.style.background = colors[i % colors.length];
      p.style.left = `${ox}px`; p.style.top = `${oy}px`;
      if (colors[i % colors.length] === '#FFFFFF') p.style.boxShadow = '0 0 0 1px #1B2430';
      root.appendChild(p);
      const a = Math.random() * Math.PI * 2, d = 50 + Math.random() * 110;
      p.animate([
        { transform: 'translate(0,0) rotate(0) scale(1)', opacity: 1 },
        { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d + 40}px) rotate(${Math.random() * 540}deg) scale(.5)`, opacity: 0 },
      ], { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.15,.7,.3,1)' }).onfinish = () => p.remove();
    }
  }

  return { open, stage, research, reason, plan, writing, checks, typing, typed, wait, done, fail, close };
})();
