// ─────────────────────────────────────────────────────────────────────────
// Brainbox Gig AI — single source of truth for model IDs.
//
// Loaded by the background worker (importScripts / Firefox "scripts") and
// by popup.html, so the dropdowns, defaults and auto-migrations can never
// drift apart again (they used to be duplicated in background.js + popup.js,
// which is how qwen3.6 got missed when Groq retired it).
//
// Last verified against provider docs: 2026-11-30.
// ─────────────────────────────────────────────────────────────────────────

var FAI_MODELS = {
  claude: {
    default: 'claude-sonnet-5-5',
    options: [
      { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', note: 'Recommended' },
      { id: 'claude-haiku-5-5',  label: 'Claude Haiku 5.5',  note: 'Fastest, cheapest' },
      { id: 'claude-opus-5-5',   label: 'Claude Opus 5.5',   note: 'Most capable' },
    ],
    // Older IDs still served by Anthropic, but superseded. Saved settings
    // using these are upgraded once, in place.
    upgrades: {
      'claude-sonnet-5': 'claude-sonnet-5-5',
      'claude-opus-4-8': 'claude-opus-5-5',
      'claude-haiku-4-5-20251001': 'claude-haiku-5-5',
    },
  },
  groq: {
    default: 'openai/gpt-oss-120b',
    options: [
      { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B', note: 'Recommended' },
      { id: 'openai/gpt-oss-20b',  label: 'GPT-OSS 20B',  note: 'Fastest' },
      { id: 'qwen/qwen3.8-27b',    label: 'Qwen 3.8 27B', note: 'Preview' },
    ],
    // Retired by Groq — requests to these fail, so they are always migrated.
    upgrades: {
      'llama-3.3-70b-versatile': 'openai/gpt-oss-120b',
      'llama-3.1-8b-instant': 'openai/gpt-oss-20b',
      'qwen/qwen3-32b': 'openai/gpt-oss-120b',
      'meta-llama/llama-4-scout-17b-16e-instruct': 'openai/gpt-oss-120b',
      'qwen/qwen3.6-27b': 'qwen/qwen3.8-27b', // shut down 2026-09-14
    },
  },
};

// Returns the model to actually use for a saved value (upgraded if needed).
function faiResolveModel(provider, saved) {
  const p = FAI_MODELS[provider];
  if (!saved) return p.default;
  return p.upgrades[saved] || saved;
}
