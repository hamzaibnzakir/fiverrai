// ─────────────────────────────────────────────────────────────────────────
// Brainbox Gig AI — Fiverr field specs + quality checks.
//
// One entry per box in gig creation and the seller profile: hard limits,
// the "sweet spot" to aim for, and the checks every generated value must
// pass before it's typed. Limits are researched defaults; at runtime
// liveLimit() reads the real maxlength / "0/80" counter off Fiverr's page
// and that wins, so a Fiverr change can't make us overflow a field.
//
// Sources (checked 2026-11-30):
//   help.fiverr.com "Creating a Gig" — 1,200-char description, 5 tags,
//     up to 10 FAQs, 3 packages, $5 minimum, up to 3 gallery images,
//     1280×769 recommended / 712×430 minimum, avoid & / " + in titles.
//   help.fiverr.com "Requirements and guidelines for your Gig" — no
//     contact info or off-platform solicitation anywhere in a gig.
//   help.fiverr.com "Creating your seller profile" — About: no contact
//     details, URLs or company names; a space after every full stop.
//   eduearnhub.com "Fiverr Character Limits in 2026" (upd. 2026-08-07) —
//     title 80 incl. "I will ", tags 20 chars each, package description
//     100, FAQ question 70 / answer 300, requirement question 200,
//     profile About 600.
//   Package name has no published limit; 35 is a conservative estimate
//   and is overridden by the page's own limit when it has one.
// ─────────────────────────────────────────────────────────────────────────

var FAI_FIELDS = (() => {
  const CONTACT_RE = /(@[a-z0-9-]+\.[a-z]{2,}|https?:\/\/|www\.|\b(whatsapp|telegram|skype|discord|paypal|gmail|e-?mail me|phone|call me|dm me)\b|\+?\d[\d\s-]{8,}\d)/i;
  const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const BANNED = ['elevate', 'unleash', 'seamless', 'seamlessly', 'dive in', 'fast-paced', 'next level', 'unlock', 'robust', 'cutting-edge', 'game-changer', 'leverage', 'tailored solutions', 'top-notch', 'harness', 'embark', 'realm', 'world-class', 'innovative', 'passionate', '100% guaranteed', 'best in the world', '#1'];
  const GUARANTEE_RE = /100%\s*(guarantee|satisf)|\bguaranteed\b|#1\b|best in the world/i;

  const len = s => String(s || '').length;
  const words = s => String(s || '').toLowerCase().replace(/[^a-z0-9' ]/g, ' ').split(/\s+/).filter(Boolean);
  const bannedIn = s => BANNED.filter(b => String(s || '').toLowerCase().includes(b));
  const countPhrase = (text, phrase) => {
    if (!phrase) return 0;
    const t = ` ${words(text).join(' ')} `;
    const p = ` ${words(phrase).join(' ')} `;
    return p.trim() ? t.split(p).length - 1 : 0;
  };
  const STOP = new Set('the a an and or for with to of in on i ill you your youre is are will get my me it this that from by at as be have has can not no so if all up out into need want one more than then also just were was over without who what when where why how our their'.split(' '));
  const overused = (text, max = 3) => {
    const f = {};
    for (const w of words(text)) { const c = w.replace(/'/g, ''); if (c.length < 4 || STOP.has(c)) continue; f[c] = (f[c] || 0) + 1; }
    return Object.entries(f).filter(([, n]) => n > max).map(([w]) => w);
  };
  const check = (ok, label, fix) => ({ ok: !!ok, label, fix });
  const safety = (text) => [
    check(!CONTACT_RE.test(text), 'No contact info or off-platform links', 'Remove any email, phone, link, or messaging app mention.'),
    check(!EMOJI_RE.test(text), 'No emojis', 'Remove emojis.'),
    check(!GUARANTEE_RE.test(text), 'No unverifiable guarantees', 'Remove "100% guaranteed", "#1", "best in the world" style claims.'),
    check(!bannedIn(text).length, 'No AI-cliché words', `Replace these words: ${bannedIn(text).join(', ')}.`),
  ];

  const SPECS = {
    title: {
      label: 'Gig title', max: 74, sweet: [45, 68],
      rules: 'Write only what follows "I will" (the field shows it already). Fiverr allows 80 characters including the 6-character "I will" prefix, so at most 74 here; 45-68 reads fully in search results. Put the exact primary keyword in the first 3-4 words. Avoid &, /, " and + (Fiverr flags them).',
      check: (v, ctx) => {
        const t = String(v || '');
        const first = words(t).slice(0, 5).join(' ');
        const kwHead = words(ctx.primaryKeyword).slice(0, 2).join(' ');
        return [
          check(len(t) <= ctx.limit, `Fits ${ctx.limit} characters (${len(t)})`, `Shorten to under ${ctx.limit} characters.`),
          check(len(t) >= 30, 'Long enough to be specific', 'Add one concrete detail (tool, deliverable or buyer type).'),
          check(!/^i will\b/i.test(t), 'Doesn\'t repeat "I will"', 'Remove the leading "I will".'),
          check(!/[&/"+]/.test(t), 'No & / " + characters', 'Replace & / " + with words.'),
          check(!kwHead || first.includes(kwHead), 'Primary keyword up front', `Start with "${ctx.primaryKeyword}" within the first 4 words.`),
          ...safety(t),
        ];
      },
    },
    tags: {
      label: 'Search tags', max: 20, count: 5,
      rules: 'Exactly 5 tags, each 20 characters or fewer, lowercase letters, numbers and spaces only. Each tag opens a different search (tool, outcome, audience, technique) instead of 5 variations of the title.',
      check: (v) => {
        const tags = Array.isArray(v) ? v : [];
        const uniq = new Set(tags.map(t => t.toLowerCase().trim()));
        return [
          check(tags.length === 5, `5 tags (${tags.length})`, 'Return exactly 5 tags.'),
          check(tags.every(t => len(t) <= 20), 'Every tag ≤ 20 characters', 'Shorten any tag over 20 characters.'),
          check(uniq.size === tags.length, 'No duplicate tags', 'Replace duplicates with a different search angle.'),
          check(tags.every(t => /^[a-z0-9 ]+$/.test(t)), 'Lowercase letters and numbers only', 'Remove symbols and capitals.'),
        ];
      },
    },
    packageName: { label: 'Package name', max: 35 },
    packages: {
      label: 'Packages', max: 100, sweet: [70, 98],
      rules: 'Three tiers. Names are short and distinct (not Basic/Standard/Premium), at most 35 characters. Descriptions are one sentence of 70-98 characters (Fiverr caps them at 100) that lead with the concrete deliverable. Prices rise from basic to premium, each at least $5.',
      check: (v, ctx) => {
        const tiers = ['basic', 'standard', 'premium'].map(k => v?.[k] || {});
        const names = tiers.map(t => String(t.name || '').toLowerCase());
        const prices = tiers.map(t => Number(t.price) || 0);
        const nameLimit = ctx.nameLimit || 35;
        return [
          check(tiers.every(t => t.name && t.description), 'All three tiers filled', 'Fill name, description and price for every tier.'),
          check(new Set(names).size === 3 && !names.some(n => /^(basic|standard|premium)$/.test(n)), 'Distinct, custom tier names', 'Use three different names other than Basic/Standard/Premium.'),
          check(tiers.every(t => len(t.name) <= nameLimit), `Names ≤ ${nameLimit} characters`, `Shorten names to ${nameLimit} characters.`),
          check(tiers.every(t => len(t.description) <= ctx.limit), `Descriptions ≤ ${ctx.limit} characters`, `Shorten each description to ${ctx.limit} characters.`),
          check(tiers.every(t => len(t.description) >= 50), 'Descriptions are specific', 'Make each description name concrete deliverables (50+ characters).'),
          check(prices[0] >= 5 && prices[0] < prices[1] && prices[1] < prices[2], 'Prices rise, minimum $5', 'Make prices strictly increase from basic to premium, basic at least $5.'),
          ...safety(tiers.map(t => `${t.name} ${t.description}`).join(' ')),
        ];
      },
    },
    description: {
      label: 'Gig description', max: 1200, min: 120, sweet: [1000, 1180],
      rules: 'Fiverr caps the description at 1,200 characters. Aim for 1,000-1,180 visible characters across all parts so you use the space without truncation. The exact primary keyword appears in the hook or intro and at most twice in total. No content word more than 3 times.',
      check: (d, ctx) => {
        const parts = d ? [d.hook, d.intro, ...(d.develop || []), ...(d.why || []), d.scope, d.closing, d.cta] : [];
        const text = parts.filter(Boolean).join(' ');
        const total = descriptionLength(d);
        const kwCount = countPhrase(text, ctx.primaryKeyword);
        const early = countPhrase(`${d?.hook || ''} ${d?.intro || ''}`, ctx.primaryKeyword) > 0;
        const over = overused(text);
        return [
          check(total <= ctx.limit, `Fits ${ctx.limit} characters (${total})`, `Cut about ${Math.max(0, total - ctx.limit + 40)} characters, starting with the longest bullets.`),
          check(total >= 900, 'Uses the space (900+ characters)', 'Add specific detail to the bullets until the total is about 1,000-1,150 characters.'),
          check(!/^i\b/i.test(d?.hook || ''), 'Hook doesn\'t open with "I"', 'Open the hook on the buyer\'s problem or outcome.'),
          check(!ctx.primaryKeyword || early, 'Keyword early', `Use "${ctx.primaryKeyword}" once in the hook or intro.`),
          check(kwCount <= 2, `Keyword used ≤ 2 times (${kwCount})`, `Use "${ctx.primaryKeyword}" at most twice; swap the rest for synonyms.`),
          check(!over.length, 'No word repeated 4+ times', `Use synonyms for: ${over.join(', ')}.`),
          check((d?.develop || []).length === 6 && (d?.why || []).length === 4, '6 deliverables, 4 reasons', 'Return exactly 6 develop bullets and 4 why bullets.'),
          ...safety(text),
        ];
      },
    },
    faqs: {
      label: 'FAQs', qMax: 70, aMax: 300, count: 5,
      rules: 'Exactly 5 FAQs. Questions at most 70 characters, written as a buyer would ask. Answers at most 300 characters (aim 160-260), first person, with concrete numbers, tools or file types. Fiverr allows up to 10 FAQs.',
      check: (v) => {
        const faqs = Array.isArray(v) ? v : [];
        const text = faqs.map(f => `${f.question} ${f.answer}`).join(' ');
        return [
          check(faqs.length === 5, `5 FAQs (${faqs.length})`, 'Return exactly 5 FAQs.'),
          check(faqs.every(f => len(f.question) <= 70), 'Questions ≤ 70 characters', 'Shorten every question to 70 characters.'),
          check(faqs.every(f => len(f.answer) <= 300), 'Answers ≤ 300 characters', 'Shorten every answer to 300 characters.'),
          check(faqs.every(f => len(f.answer) >= 90), 'Answers are specific', 'Give each answer real specifics (90+ characters).'),
          ...safety(text),
        ];
      },
    },
    requirements: {
      label: 'Requirements', max: 200, count: 3,
      rules: 'Exactly 3 questions the buyer answers when ordering, each at most 200 characters: 1) project details, 2) technical preferences or access, 3) timeline or extras. Mark the first two required.',
      check: (v) => {
        const r = Array.isArray(v) ? v : [];
        return [
          check(r.length === 3, `3 questions (${r.length})`, 'Return exactly 3 questions.'),
          check(r.every(q => len(q.question) <= 200), 'Each ≤ 200 characters', 'Shorten each question to 200 characters.'),
          ...safety(r.map(q => q.question).join(' ')),
        ];
      },
    },
    about: {
      label: 'Profile About', max: 600, sweet: [380, 580],
      rules: 'Fiverr caps the About section at 600 characters; aim for 380-580. Plain text, no line breaks, no contact details, URLs or company names, and a space after every full stop (Fiverr won\'t save it otherwise).',
      check: (v, ctx) => {
        const t = String(v || '');
        return [
          check(len(t) <= ctx.limit, `Fits ${ctx.limit} characters (${len(t)})`, `Shorten to under ${ctx.limit} characters.`),
          check(len(t) >= 250, 'Long enough to build trust', 'Add one concrete skill, tool or result.'),
          check(!/\.[A-Za-z]/.test(t), 'Space after every full stop', 'Put a space after every full stop.'),
          ...safety(t),
        ];
      },
    },
    workExp: {
      label: 'Work experience', max: 550, sweet: [380, 540],
      rules: 'Description 380-540 characters, 3-4 sentences on what was built, tools used, problems solved and outcomes. No ratings, earnings, client counts or percentages.',
      check: (v) => {
        const t = String(v?.description || '');
        return [
          check(len(t) <= 550 && len(t) >= 250, `Description 250-550 characters (${len(t)})`, 'Adjust the description to 380-540 characters.'),
          check(!/\d+\s*%|\$\d|\bstars?\b|\brating/i.test(t), 'No ratings, earnings or percentages', 'Remove ratings, prices and percentages.'),
          ...safety(t),
        ];
      },
    },
  };

  // Visible length of the description as it will render in Fiverr's editor
  // (headings and line breaks included), so the 1,200 cap is measured right.
  function descriptionLength(d) {
    if (!d) return 0;
    const lines = [d.hook, d.intro, 'I can develop:', ...(d.develop || []), 'Why choose me?', ...(d.why || []), d.scope, d.closing, d.cta].filter(Boolean);
    return lines.join('\n').length + 6; // blank paragraph spacers
  }

  // Reads the real limit off Fiverr's page: a maxlength attribute, or a
  // nearby "12/80"-style counter. Falls back to the researched default.
  function liveLimit(el, fallback) {
    if (!el) return fallback;
    if (el.maxLength > 0 && el.maxLength < 100000) return el.maxLength;
    let node = el.parentElement;
    for (let i = 0; i < 4 && node; i++, node = node.parentElement) {
      const m = (node.textContent || '').match(/\b\d{1,4}\s*\/\s*(\d{2,4})\b/);
      if (m) return parseInt(m[1], 10);
    }
    return fallback;
  }

  // Trims to a limit on a word boundary, without cutting mid-word.
  function clamp(text, max) {
    const t = String(text || '').trim();
    if (t.length <= max) return t;
    const cut = t.slice(0, max + 1);
    const at = cut.lastIndexOf(' ');
    return (at > max * 0.6 ? cut.slice(0, at) : t.slice(0, max)).replace(/[\s,;:–-]+$/, '');
  }

  return { SPECS, liveLimit, clamp, descriptionLength, safety, BANNED };
})();
