<p align="center">
  <img src="docs/hero.svg" alt="Brainbox Gig AI. Fiverr gigs, written to the character. A gig title types into an 'I will' field, the character meter fills to 52 of 74, five checks pass, and a 'Written.' card appears." width="100%">
</p>

<p align="center">
  <img alt="Chrome and Firefox" src="https://img.shields.io/badge/Chrome%20%2B%20Firefox-one%20build-1B2430?style=flat-square">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-1B2430?style=flat-square">
  <img alt="Groq free tier" src="https://img.shields.io/badge/AI-Groq%20free%20tier-F5C518?style=flat-square&labelColor=1B2430">
  <img alt="Version 5.1.2" src="https://img.shields.io/badge/version-5.1.2-1B2430?style=flat-square">
  <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-1B2430?style=flat-square">
</p>

<p align="center">
  <a href="#watch-it-work">Watch it work</a> ·
  <a href="#real-fiverr-real-numbers">Real numbers</a> ·
  <a href="#every-box-drawn-to-its-own-limit">Field limits</a> ·
  <a href="#power-tools">Power tools</a> ·
  <a href="#quick-start">Quick start</a>
</p>

<br>

**Type your niche once. Press Fill this step.** Brainbox reads what's ranking on Fiverr right now, decides who you're selling to and what they search, writes each field to Fiverr's exact limit, checks its own work, and types it into your gig. You watch it happen, then review and save.

Free to run: it uses Groq's free tier, so all you need is a free API key.

<br>

## Watch it work

<table>
  <tr>
    <td width="42%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/studio-dark.gif">
        <img src="docs/studio-light.gif" alt="Brainbox Studio writing a gig title: research finds 40 ranking gigs at a $60 median, the model's reasoning streams in, the plan appears as chips, nine checks pass, and the title types in at 65 of 74 characters" width="100%">
      </picture>
    </td>
    <td width="58%" valign="top">
      <br>
      <b>Research.</b> Reads page one of Fiverr's search for your niche: here, 40 real gigs at a $60 median.<br><br>
      <b>Think.</b> The model's actual reasoning streams in while it plans: who buys, the exact phrase they search, the angle, three price anchors.<br><br>
      <b>Write.</b> Each field is written to that one plan, so title, tags, packages and FAQs agree.<br><br>
      <b>Check.</b> Every rule the field must pass. Anything that fails is rewritten once, just that part.<br><br>
      <b>Type.</b> Typed into Fiverr against a live character meter. Green means it's in the sweet spot.<br><br>
      <sub>Studio sits in the corner of your gig editor. Hide it, stop it, or let it run. It respects reduced-motion settings.</sub>
    </td>
  </tr>
</table>

## Real Fiverr, real numbers

The planning step works from what's actually ranking, not guesses. This is page one of a live search, read on 2 December 2026:

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/market-dark.svg">
    <img src="docs/market-light.svg" alt="Chart of 40 page-one gigs for 'shopify landing page': 16 have under 100 reviews; median price $60; PageFly appears in 23 titles and GemPages in 22" width="100%">
  </picture>
</p>

Three things the plan took from that page: **name the page builder** (PageFly and GemPages are in over half the titles), **a new seller can still rank** (16 of 40 have under 100 reviews), and **price around a $60 median**. The title in the Studio recording above follows all three.

The same search in **Power tools**, produced by the extension's own scanner:

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/tools-dark.png">
    <img src="docs/tools-light.png" alt="Power tools page on the live 'shopify landing page' search: opportunity scores, repeated phrases, and suggested tiers of $30, $60 and $132" width="100%">
  </picture>
</p>

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/pipeline-dark.svg">
    <img src="docs/pipeline-light.svg" alt="Five stages: Research, Think, Write, Check, Type" width="100%">
  </picture>
</p>

**Think** runs once per niche and is reused by every field, so later buttons are faster and everything stays consistent. Set how long it thinks in the popup: **Quick**, **Balanced** (default) or **Deep**.

## Every box, drawn to its own limit

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/limits-dark.svg">
    <img src="docs/limits-light.svg" alt="Fiverr field limits with Brainbox's target range: title 74 (45 to 68), search tag 20 times 5, package name 35, package description 100 (70 to 98), description 1,200 (1,000 to 1,180), FAQ question 70, FAQ answer 300 (160 to 260), requirement 200, profile About 600 (380 to 580), work experience 550 (380 to 540)" width="100%">
  </picture>
</p>

All of this lives in [`fields.js`](fields.js). While it works, the extension also reads the real limit off Fiverr's page (the field's `maxlength`, or Fiverr's "12/80" counter), and that always wins.

<sub>Sources: Fiverr Help Center — <a href="https://help.fiverr.com/hc/en-us/articles/360010451397-Creating-a-Gig">Creating a Gig</a>, <a href="https://help.fiverr.com/hc/en-us/articles/360011421218-Requirements-and-guidelines-for-your-Gig">Requirements and guidelines</a>, <a href="https://help.fiverr.com/hc/en-us/articles/360010558598-Creating-your-seller-Profile">Creating your seller profile</a> — and <a href="https://eduearnhub.com/?p=5875">Fiverr Character Limits in 2026</a>. Checked 30 November 2026.</sub>

## Power tools

Open them from the **Power tools** button at the bottom-left of any Fiverr page, or from the popup. Pick which Fiverr tab to work on at the top.

<table>
  <tr>
    <td width="33%" valign="top"><b>Research the market</b><br><br>
      <b>Opportunity scanner</b> ranks the gigs on a search page by how open the niche looks.<br><br>
      <b>Keyword intelligence</b> pulls the phrases that repeat across ranking titles.<br><br>
      <b>Smart pricing</b> gives low, median and high, plus a three-tier range.
    </td>
    <td width="33%" valign="top"><b>Improve your gig</b><br><br>
      <b>Gig health</b> runs the same checks Brainbox writes with, on what's in your editor now.<br><br>
      <b>Gig optimiser</b> suggests a better title, description, tags, pricing and FAQs.<br><br>
      <b>Thumbnail concepts</b> gives three ideas, each with a 1280 × 769 image prompt.
    </td>
    <td width="33%" valign="top"><b>Plan and protect</b><br><br>
      <b>Gig wizard</b> outlines a whole gig before you open the editor.<br><br>
      <b>Draft recovery</b> checkpoints your editor every 15 seconds and puts it back if Fiverr loses it.<br><br>
      <b>Competitor watch</b> snapshots a rival's gig and shows what changed later.
    </td>
  </tr>
</table>

## Quick start

**1. Install.**
**Chrome:** download or clone this repo → `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → pick the folder.
**Firefox 128+:** `about:debugging` → **This Firefox** → **Load Temporary Add-on…** → pick `manifest.json` (lasts until Firefox restarts; [sign it free](https://addons.mozilla.org/developers/) as unlisted to keep it).

**2. Add a free Groq key.** Extension icon → **AI** tab → paste a key from [console.groq.com/keys](https://console.groq.com/keys) → **Save Groq** → **Test**. A backup key from a second Groq account lets a whole gig fill without pausing.

**3. Fill in your profile.** **Profile** tab → name, years, country, profile niche → **Save profile**.

**4. Open a gig on Fiverr.** Selling → Gigs → create or edit. This bar appears at the top of every step:

<p align="center">
  <img src="docs/live-niche-bar.png" alt="The Gig niche bar on a live Fiverr gig editor, with Re-plan and Fill this step buttons" width="85%">
</p>

Type your niche, press **Fill this step** (or any single **Write …** button), watch Studio, review, then **Save & Continue** on Fiverr.

<p align="center">
  <img src="docs/popup.png" alt="Extension popup: Profile tab with setup status, and AI tab with Groq keys and model" width="62%">
</p>

## Safe for your account

- **Fills only the page you're on**, in your own session. Never publishes, messages buyers, places orders, touches payments, or reloads Fiverr by itself. You always review and click Save.
- **No Brainbox server.** It can only reach `fiverr.com` and `api.groq.com`. No analytics, no telemetry.
- **Your key stays in your browser** and is only ever sent to Groq.
- **Research is gentle:** one Fiverr search per niche, cached for 30 minutes, the same as searching once yourself.

What's stored and where: [PRIVACY.md](PRIVACY.md).

<details>
<summary><b>How live market research works</b></summary>

<br>

Before planning, the extension makes one same-origin `fetch()` to Fiverr's `/search/gigs?query=…` page. It reads ranking gigs from the page's embedded JSON, falling back to visible price and title patterns. It also listens for Fiverr's own search-box suggestions through [`page-hook.js`](page-hook.js), which stays dormant until research switches it on for 30 seconds.

If nothing is found, planning carries on from the niche alone. Look for `[fai-research]` lines in DevTools → Console to see which strategy matched.

**Web insights** add a Groq `browser_search` on GPT-OSS 120B about current buyer demand, once per niche every 6 hours.
</details>

<details>
<summary><b>Field limits as a table</b></summary>

<br>

| Field | Fiverr limit | Brainbox aims for | Checked for |
|---|---|---|---|
| Title | 80 incl. "I will " → 74 | 45–68 | keyword in first 4 words, no `&` `/` `"` `+` |
| Search tags | 5 tags × 20 characters | 5 different searches | lowercase, no duplicates |
| Package name | not published (35 used; page value wins) | short and distinct | not Basic / Standard / Premium |
| Package description | 100 | 70–98 | leads with the deliverable; prices rise; min $5 |
| Description | 1,200 | 1,000–1,180 | keyword early and at most twice; no word 4+ times |
| FAQ | question 70 · answer 300 · up to 10 | 5 FAQs, answers 160–260 | specific answers |
| Requirement question | 200 | 3 questions | first two marked required |
| Profile About | 600 | 380–580 | space after every full stop; no URLs |
| Work experience | 550 | 380–540 | no ratings, earnings or percentages |

Every field is also checked for contact details, off-platform links, emojis, unverifiable guarantees and filler words like "seamless" or "top-notch".
</details>

<details>
<summary><b>Models and settings</b></summary>

<br>

| Setting | Options |
|---|---|
| Model | `openai/gpt-oss-120b` (default, shows its reasoning) · `openai/gpt-oss-20b` (fastest) · `qwen/qwen3.8-27b` (preview) |
| Thinking depth | Quick · Balanced · Deep |
| Typing speed | Natural (human pace, the odd corrected typo) · Fast |
| Creativity | 0.0–1.0 |
| Keys | Up to 3, rotated automatically on rate limits |

Retired Groq models saved in older versions (Llama 3.x, Qwen 3 / 3.6) are switched to their replacements automatically.
</details>

<details>
<summary><b>Project structure</b></summary>

<br>

```
├── manifest.json     MV3 config (Chrome + Firefox)
├── models.js         Groq model IDs, retired-model upgrades, thinking depths
├── schemas.js        Strict JSON schemas for every generated field
├── fields.js         Fiverr field limits, ideal ranges, checks, live limit reader
├── studio.js         Brainbox Studio live panel (Shadow DOM)
├── background.js     Groq calls: one-shot, streamed reasoning, browser search, key rotation
├── content.js        Research → think → write → check → type pipeline
├── content_tools.js  Power tools page side: scanner, keywords, health, drafts, launcher
├── page-hook.js      Page-context network listener, dormant until switched on
├── styles.css        Niche bar, field buttons, typing glow, launcher
├── popup.html/js     Popup: Profile, AI, CV
├── tools.html/js     Power tools page
├── cv.html/js        Printable CV page
├── fetch-lists.js    One-time console script to refresh skills and companies
├── data/             Bundled Fiverr skills and companies
└── docs/             README images
```
</details>

<details>
<summary><b>Version history</b></summary>

<br>

- **5.1.2** · 2 Dec 2026 — Studio now shows the research numbers before planning starts (they were replaced the instant they arrived). New README.
- **5.1.1** · 30 Nov 2026 — Fix “Failed to validate JSON” on packages: recovers Groq's `failed_generation`, steps down to JSON mode, retries cut-off replies, more room for writing.
- **5.1.0** · 30 Nov 2026 — Power tools merged from `brainbox-power-features` and rebuilt on v5 (page watcher left out: timed reloads of Fiverr read as bot traffic). PRIVACY.md. Firefox data-collection declaration.
- **5.0.0** · 30 Nov 2026 — Groq only. Research → think → write → check → type pipeline. Researched field specs. Brainbox Studio. Fill this step.
- **4.0.0** · 30 Nov 2026 — Retired Qwen 3.6 replaced, structured outputs, CSP-safe page hook, redesigned popup and buttons, fast typing.
- **3.x** — Claude + Groq, live market research, human-voice prompts, thumbnail prompts, CV generator.
</details>

---

<p align="center">
  MIT licensed — free to use, modify and distribute.<br>
  Made by <b>Brainbox Ecom Lab</b> · <a href="https://brainboxecomlab.com">brainboxecomlab.com</a>
</p>
