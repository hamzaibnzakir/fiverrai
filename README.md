<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.svg">
    <img src="docs/banner-light.svg" alt="Brainbox Gig AI — plans your Fiverr gig from live market data, writes every field to Fiverr's limits, checks it, and types it in while you watch." width="100%">
  </picture>
</p>

<p align="center">
  <img alt="Chrome and Firefox" src="https://img.shields.io/badge/Chrome%20%2B%20Firefox-one%20build-1B2430?style=flat-square">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-1B2430?style=flat-square">
  <img alt="Groq free tier" src="https://img.shields.io/badge/AI-Groq%20free%20tier-F5C518?style=flat-square&labelColor=1B2430">
  <img alt="Version 5.1.1" src="https://img.shields.io/badge/version-5.1.1-1B2430?style=flat-square">
  <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-1B2430?style=flat-square">
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#every-fiverr-box-prebuilt">Field limits</a> ·
  <a href="#power-tools">Power tools</a> ·
  <a href="#safe-for-your-account">Safety</a>
</p>

---

Brainbox Gig AI is a browser extension for Fiverr sellers, built by **Brainbox Ecom Lab**. Type your niche once and press **Fill this step**. It looks at what's actually ranking, decides who you're selling to and what they search, writes the field to Fiverr's exact limits, checks its own work, and types it in. You watch every stage happen, then review and save.

It runs on Groq's free tier, so the writing costs nothing beyond a free API key.

<p align="center">
  <img src="docs/studio-typing.png" alt="Brainbox typing a gig title into a gig editor, with the target field highlighted and the Studio panel showing a live character meter at 40 of 74" width="100%">
  <br><sub>Typing a title on a demo gig editor. The niche bar, buttons and Studio are what you see on Fiverr.</sub>
</p>

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/pipeline-dark.svg">
    <img src="docs/pipeline-light.svg" alt="Five stages: Research, Think, Write, Check, Type" width="100%">
  </picture>
</p>

The **Think** stage is what makes the copy hang together. It runs once per niche and settles on a plan: the buyer, the exact phrase they search, the angle that separates you from the ranking gigs, the proof you can honestly show, and three price anchors from the live market. Your title, tags, packages, description and FAQs are all written to that same plan, so they agree with each other instead of reading like five separate prompts.

Choose how long it thinks in the popup: **Quick**, **Balanced** (default) or **Deep**.

## Watch it work

Brainbox Studio sits in the bottom-right corner while it works. Nothing on it is decoration:

<p align="center">
  <img src="docs/studio-stages.png" alt="Four Studio states: the model's reasoning streaming in, a checklist of nine passed Fiverr checks, a live typing meter, and a finished summary card" width="100%">
</p>

<table>
  <tr>
    <td width="25%" valign="top"><b>Thinking</b><br>The model's actual reasoning, streamed from Groq as it plans.</td>
    <td width="25%" valign="top"><b>Checking</b><br>Every rule the field must pass. Anything that fails is sent back once to fix just that part.</td>
    <td width="25%" valign="top"><b>Typing</b><br>Characters against the field's limit, ideal range in green, while the Fiverr field glows.</td>
    <td width="25%" valign="top"><b>Done</b><br>What went in and how many checks passed, then a small burst.</td>
  </tr>
</table>

If Groq's free per-minute limit kicks in, a countdown ring shows how long until it carries on. Tips about Fiverr's limits rotate while you wait. It respects reduced-motion settings, and you can hide or stop it at any point.

## Every Fiverr box, prebuilt

Each field's limits, ideal length and checks are built into [`fields.js`](fields.js). While it works, the extension also reads the real limit off Fiverr's page (the field's `maxlength`, or Fiverr's "12/80" counter), and that always wins, so a change on Fiverr's side can't make it overflow.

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

Every field is also checked for things that get gigs removed or skipped: contact details and off-platform links, emojis, unverifiable guarantees, and filler words like "seamless" or "top-notch".

<sub>Sources: Fiverr Help Center — <a href="https://help.fiverr.com/hc/en-us/articles/360010451397-Creating-a-Gig">Creating a Gig</a>, <a href="https://help.fiverr.com/hc/en-us/articles/360011421218-Requirements-and-guidelines-for-your-Gig">Requirements and guidelines</a>, <a href="https://help.fiverr.com/hc/en-us/articles/360010558598-Creating-your-seller-Profile">Creating your seller profile</a> — and <a href="https://eduearnhub.com/?p=5875">Fiverr Character Limits in 2026</a>. Checked 30 November 2026.</sub>

## Power tools

Open them from the **Power tools** button at the bottom-left of any Fiverr page, or from the popup. Pick which Fiverr tab to work on at the top of the page.

<p align="center">
  <img src="docs/power-tools.png" alt="Power tools page showing the opportunity scanner, keyword chips and smart pricing results for a Shopify niche" width="100%">
</p>

<table>
  <tr>
    <td width="33%" valign="top"><b>Research the market</b><br><br>
      <b>Opportunity scanner</b> ranks the gigs on a search page by how open the niche looks.<br><br>
      <b>Keyword intelligence</b> pulls the words and phrases that repeat across ranking titles.<br><br>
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

**1. Install**

- **Chrome:** download or clone this repo → open `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → select the folder.
- **Firefox 128+:** `about:debugging` → **This Firefox** → **Load Temporary Add-on…** → select `manifest.json`. A temporary add-on lasts until Firefox restarts; to keep it, [sign it for free](https://addons.mozilla.org/developers/) as unlisted and install the `.xpi`.

**2. Add a free Groq key.** Click the extension icon → **AI** tab → paste a key from [console.groq.com/keys](https://console.groq.com/keys) → **Save Groq** → **Test**. Backup keys from separate Groq accounts let a whole gig fill without pausing.

**3. Fill in your profile.** **Profile** tab → name, years, country and profile niche → **Save profile**.

**4. Write a gig.** On Fiverr go to Selling → Gigs → create or edit a gig. Type your niche in the **Gig niche** bar, press **Fill this step** (or any single **Write …** button), watch Studio, review, then **Save & Continue**.

<p align="center">
  <img src="docs/popup.png" alt="Extension popup: Profile tab with setup status strip, and AI tab with Groq keys and model" width="70%">
</p>

## Safe for your account

- **It only fills fields on the page you're viewing**, in your own session. It never publishes, sends messages, places orders, touches payments, or reloads Fiverr on its own. You always review and click Save yourself.
- **No Brainbox server.** The extension can only reach `fiverr.com` (filling fields and same-origin research) and `api.groq.com` (writing). There's no analytics or telemetry.
- **Your key stays in your browser** and is only sent to Groq.
- **Research is gentle:** one Fiverr search per niche, cached for 30 minutes, which is the same as running the search yourself.

What's stored and where is in [PRIVACY.md](PRIVACY.md).

<details>
<summary><b>How live market research works</b></summary>

<br>

Before planning, the extension makes one same-origin `fetch()` to Fiverr's `/search/gigs?query=…` page. It reads ranking gigs from the page's embedded JSON, falling back to visible price and title patterns. It also listens for Fiverr's own search-box suggestions through [`page-hook.js`](page-hook.js), which stays dormant until research switches it on for 30 seconds.

If nothing is found, planning carries on from the niche alone. Look for `[fai-research]` lines in DevTools → Console to see which strategy matched.

**Web insights** add a Groq `browser_search` on GPT-OSS 120B about current buyer demand, once per niche every 6 hours.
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
