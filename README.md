# Brainbox Gig AI

A browser extension — **works in Chrome and Firefox from the same build** — owned and operated by **Brainbox Ecom Lab**. It plans your Fiverr gig from live market research, writes every field to Fiverr's real limits using free **Groq** models, checks the result, and types it in while you watch it work.

![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)
![Firefox Add-on](https://img.shields.io/badge/Firefox-Add--on-FF7139?style=for-the-badge&logo=firefoxbrowser&logoColor=white)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-green?style=for-the-badge)
![Groq](https://img.shields.io/badge/Groq-GPT--OSS%20120B-orange?style=for-the-badge)

---

## Is this safe for my Fiverr account?

- **It only fills fields on pages you're already viewing.** It types into the same boxes you would, under your own session. It never navigates, never publishes, and never touches orders, messages, payments or settings. You review and click Save yourself.
- **There is no Brainbox server.** `manifest.json` allows exactly two hosts: `fiverr.com` (filling fields, same-origin market research) and `api.groq.com` (writing). No analytics, no telemetry.
- **Your Groq key stays in your browser** (`chrome.storage.sync`) and is only ever sent to Groq.
- **Every field is checked for things that get gigs removed** — contact details, off-platform links, emojis, unverifiable guarantees — before anything is typed.

---

## What's new in v5

**Groq only.** Claude has been removed. Everything runs on Groq's free tier: GPT-OSS 120B (default, shows its reasoning), GPT-OSS 20B (fastest) or Qwen 3.8 27B (preview). Up to 3 keys rotate automatically, and short rate-limit pauses are waited out instead of failing.

**It thinks before it writes.** Every gig now goes through five stages:

1. **Research** — real ranking gigs, prices and Fiverr's own search suggestions for the niche, plus a Groq web search on current buyer demand (once per niche every 6 hours).
2. **Think** — one planning call per niche. The model reasons about who buys this, the exact words they search, where competitors are generic, what buyers worry about, and how to price three tiers against the real market. It settles on a plan: buyer, primary keyword, secondary keywords, angle, proof points, tone, tier scope, price anchors and phrases to avoid. Thinking depth is adjustable (Quick / Balanced / Deep).
3. **Write** — each field is written to that same plan, so title, tags, packages, description and FAQs all agree, with that field's Fiverr rules and a strict JSON schema.
4. **Check** — the output is validated against the field spec below. Anything that fails goes back for one targeted revision; anything still over a hard limit is trimmed on a word boundary.
5. **Type** — typed into Fiverr with a live character meter.

**Every gig box, prebuilt.** `fields.js` holds the researched limits, sweet spots and checks for each field. At runtime the extension also reads each field's real limit off the page (`maxlength` or Fiverr's "12/80" counter), and that wins, so a Fiverr change can't make it overflow.

| Field | Limit | Aims for | Checks include |
|---|---|---|---|
| Title | 80 incl. "I will " → 74 | 45–68 | keyword in first 4 words, no & / " + |
| Search tags | 5 × 20 characters | 5 different searches | lowercase, no duplicates |
| Package name | 35 (no published limit; page value wins) | short, distinct | not Basic/Standard/Premium |
| Package description | 100 | 70–98 | leads with the deliverable, prices rise, min $5 |
| Description | 1,200 | 1,000–1,180 | keyword early and ≤ 2×, no word 4+ times |
| FAQ | question 70, answer 300, up to 10 | 5 FAQs, 160–260 answers | specific answers |
| Requirement question | 200 | 3 questions | first two required |
| Profile About | 600 | 380–580 | space after every full stop, no URLs |
| Work experience | 550 | 380–540 | no ratings, earnings or percentages |

Sources: Fiverr Help Center ([Creating a Gig](https://help.fiverr.com/hc/en-us/articles/360010451397-Creating-a-Gig), [Requirements and guidelines](https://help.fiverr.com/hc/en-us/articles/360011421218-Requirements-and-guidelines-for-your-Gig), [Creating your seller profile](https://help.fiverr.com/hc/en-us/articles/360010558598-Creating-your-seller-Profile)) and [Fiverr Character Limits in 2026](https://eduearnhub.com/?p=5875). Checked 2026-11-30.

**Brainbox Studio.** A live panel (bottom-right) shows the work as it happens, and every part of it is real:
- research stats counting up from the actual scrape,
- the model's reasoning streaming in as Groq sends it,
- the plan appearing as chips,
- the checklist ticking off (and the fixes when something fails),
- a character meter with the sweet-spot band while it types, with the target field glowing,
- a summary card and a small burst when it finishes,
- a countdown ring if Groq's free per-minute limit needs a pause,
- rotating tips about Fiverr's limits while you wait.

It respects reduced-motion settings, can be hidden, and has a Stop button.

**Fill this step.** The niche bar now shows on every gig step and has a button that runs every AI field on that step in order. **Re-plan** pulls fresh market data and thinks again.

---

## Power tools

Open them from the **Power tools** button (bottom-left on Fiverr pages) or the popup. The page works on whichever Fiverr tab you pick at the top.

- **Opportunity scanner** — ranks the gigs on a search page by how open the niche looks (low reviews and fair prices on page one).
- **Keyword intelligence** — words and two-word phrases that repeat across ranking titles.
- **Smart pricing** — low, median and high from visible gigs, plus a suggested three-tier range.
- **Gig health** — runs the same field checks Brainbox uses when writing, on whatever is in your editor now.
- **Gig optimiser**, **Thumbnail concepts**, **Gig wizard** — Groq-written suggestions, kept inside Fiverr's limits.
- **Draft recovery** — editors are checkpointed locally every 15 seconds when something changes; restore puts the values back into the same step.
- **Competitor watch** — snapshot a competitor's gig and compare it later.

Merged from the `brainbox-power-features` branch in v5.1. Its page watcher (auto-reloading Fiverr on a timer) was left out on purpose: it reads as bot traffic and breaks the extension's promise never to act on Fiverr by itself. See [PRIVACY.md](PRIVACY.md) for what's stored and where.

---

## Installation

### Chrome
1. Download or clone this repo
2. Open `chrome://extensions/` → enable **Developer mode**
3. **Load unpacked** → select this folder

### Firefox (128+)
1. `about:debugging` → **This Firefox** → **Load Temporary Add-on…** → select `manifest.json`

A temporary add-on lasts until Firefox restarts. To keep it, sign it for free at https://addons.mozilla.org/developers/ (unlisted) and install the signed `.xpi`.

---

## Setup

1. Click the extension icon → **AI** tab → paste a free Groq key from [console.groq.com/keys](https://console.groq.com/keys) → **Save Groq** → **Test**
2. Optional: add backup keys from separate Groq accounts, so a whole gig fills without pausing
3. Pick a **Thinking depth** (Balanced is the default)
4. **Profile** tab → name, years, country and profile niche → **Save profile**
5. Choose Live market research, Web insights and Typing speed (Natural or Fast)

---

## How to use

### Gig pages
1. Open Fiverr → Selling → Gigs → create or edit a gig
2. Type your niche in the **Gig niche** bar at the top of the step
3. Click **Fill this step**, or any single **Write …** button
4. Watch Brainbox Studio, review what it typed, then **Save & Continue** on Fiverr
5. On Gallery, **Write image prompt** copies a 1280 × 769 thumbnail prompt for any image tool

### Profile page (`fiverr.com/sellers/…/edit`)
- **Write About**, **Write work experience**, **Add skills**

---

## Live market research — how it works and its limits

Before planning, the extension makes **one** same-origin `fetch()` to Fiverr's `/search/gigs?query=…` page, exactly like you searching once. It reads ranking gigs from the page's embedded JSON, falling back to visible price/title patterns, and listens for Fiverr's own search-box suggestions through `page-hook.js`. Results are cached per niche for 30 minutes.

If nothing is found, planning continues from the niche alone. Look for `[fai-research]` lines in DevTools → Console to see which strategy matched.

The web insights layer uses Groq's built-in `browser_search` tool on GPT-OSS 120B, capped by low reasoning effort and cached for 6 hours per niche.

---

## Security / No API leaks

- Keys are stored only in `chrome.storage.sync` and sent only to `api.groq.com`.
- `background.js` is the only file that calls an AI API. The usage counter in the popup is stored locally.
- Permissions: `storage`, `tabs` (only to open the generated CV page) and host access to Fiverr and Groq. No `<all_urls>`.
- Keys never appear in console output or in errors shown on the page.

---

## Project structure

```
├── manifest.json   # MV3 config
├── models.js       # Groq model IDs, retired-model upgrades, thinking depths (shared)
├── schemas.js      # Strict JSON schemas for every generated field (shared)
├── fields.js       # Fiverr field limits, sweet spots, quality checks, live limit reader
├── studio.js       # Brainbox Studio live panel (Shadow DOM)
├── background.js   # Groq calls: one-shot, streamed reasoning, browser search, key rotation
├── content.js      # Research → think → write → check → type pipeline, Fiverr automation
├── content_tools.js # Power tools page side: scanner, keywords, health, drafts, launcher
├── tools.html/js   # Power tools page
├── page-hook.js    # MAIN-world fetch/XHR listener, dormant until switched on
├── styles.css      # Niche bar, field buttons, typing glow
├── popup.html/js   # Popup: Profile, AI, CV
├── cv.html/js      # Printable CV page
├── fetch-lists.js  # One-time console script to refresh skills/company lists
└── data/           # Bundled Fiverr skills and companies
```

---

## Tech stack

| | |
|---|---|
| Platform | Manifest V3, Chrome + Firefox 128+ |
| AI | Groq — `openai/gpt-oss-120b` default, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b` |
| Planning | Streamed reasoning (`include_reasoning` / `reasoning_format: parsed`) |
| Output | Strict `json_schema` structured outputs |
| Research | Same-origin Fiverr search + Groq `browser_search` |

---

## Version history

- **v5.1.0** (2026-11-30) — Power tools merged from `brainbox-power-features` and rebuilt on v5; PRIVACY.md; Firefox data-collection declaration.
- **v5.0.0** (2026-11-30) — Groq only; think → write → check pipeline; researched field specs; Brainbox Studio live panel; Fill this step.
- **v4.0.0** (2026-11-30) — retired Groq Qwen 3.6 replaced; structured outputs; CSP-safe page hook; redesigned popup and on-page buttons; fast typing.
- **v3** — Claude + Groq, live market research, human-voice prompts, thumbnail prompt generator, CV generator.

---

## License

MIT — free to use, modify, and distribute.

## Owner

**Brainbox Ecom Lab** — [brainboxecomlab.com](https://brainboxecomlab.com)
