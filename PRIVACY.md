# Brainbox Gig AI Privacy Notice

Last updated: November 30, 2026

Brainbox Gig AI is a browser extension for Fiverr sellers. This notice explains what the extension processes, where it goes, and how to remove it.

## Data processed

- **Fiverr page content** needed to write or check gig and profile fields (for example the current title, description or package text).
- **Market research data** from Fiverr search results for the niche you enter: visible gig titles, prices and review counts, and Fiverr's own search suggestions.
- **What you type into the extension**: profile details (name, years of experience, country), niches, and CV details.
- **Your Groq API key(s)**.
- **Local working data**: draft checkpoints of your gig and profile editor fields, competitor snapshots you choose to save, the planning summary for each niche, research caches, and a daily usage counter.

## Where data goes

- **Groq** (`api.groq.com`) is the only AI provider. When you click a Write, Fill, Optimise, Wizard or Thumbnail button, the prompt and the page or profile context it needs are sent from your browser directly to Groq using your own key. If Web insights is on, Groq's browser search tool runs a web search about your niche. Brainbox has no intermediary server.
- **Fiverr** (`www.fiverr.com`): research requests are same-origin requests made in your own logged-in session, like running one search yourself.
- Nothing is sent to Brainbox or any analytics, advertising or logging service.

Review [Groq's privacy policy](https://groq.com/privacy-policy/) and don't put secrets into prompts.

## Storage

- API keys and model settings: `chrome.storage.sync` (synced only to your own signed-in browser profile).
- Drafts, competitor snapshots, research caches and the usage counter: `chrome.storage.local`, on this device only. Up to 20 draft checkpoints are kept; older ones are removed automatically.
- The niche plan: the tab's `sessionStorage`, cleared when the tab closes.

To delete everything, remove the extension or clear its data from your browser's extension settings.

## Automation limits

The extension only acts when you click one of its buttons, except draft checkpoints, which save field values locally every 15 seconds on editor pages when something changes. It never publishes gigs, sends messages, places orders, or reloads Fiverr pages on its own.

## Advertising and data sale

There is no advertising or affiliate code. Brainbox Gig AI does not sell data.

## Contact

For privacy questions or requests, open an issue on the extension's GitHub repository.
