// ─────────────────────────────────────────────────────────────────────────
// Brainbox Gig AI — single source of truth for model IDs (Groq only).
//
// Loaded by the background worker (importScripts / Firefox "scripts") and
// by popup.html, so dropdowns, defaults and auto-migrations can't drift.
// Last verified against console.groq.com docs: 2026-11-30.
// ─────────────────────────────────────────────────────────────────────────

var FAI_MODELS = {
  groq: {
    default: 'openai/gpt-oss-120b',
    options: [
      { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B', note: 'Recommended, shows its thinking' },
      { id: 'openai/gpt-oss-20b',  label: 'GPT-OSS 20B',  note: 'Fastest' },
      { id: 'qwen/qwen3.8-27b',    label: 'Qwen 3.8 27B', note: 'Preview' },
    ],
    // Retired by Groq — requests to these fail, so saved values are migrated.
    upgrades: {
      'llama-3.3-70b-versatile': 'openai/gpt-oss-120b',
      'llama-3.1-8b-instant': 'openai/gpt-oss-20b',
      'qwen/qwen3-32b': 'openai/gpt-oss-120b',
      'meta-llama/llama-4-scout-17b-16e-instruct': 'openai/gpt-oss-120b',
      'qwen/qwen3.6-27b': 'qwen/qwen3.8-27b', // shut down 2026-09-14
    },
  },
};

// How hard the planning step thinks before any copy is written.
var FAI_DEPTH = {
  quick:    { label: 'Quick',    plan: 'low',    write: 'low',    planTokens: 2500 },
  balanced: { label: 'Balanced', plan: 'medium', write: 'medium', planTokens: 3500 },
  deep:     { label: 'Deep',     plan: 'high',   write: 'medium', planTokens: 5500 },
};

function faiResolveModel(provider, saved) {
  const p = FAI_MODELS[provider];
  if (!saved) return p.default;
  return p.upgrades[saved] || saved;
}
