/** Single home for model IDs, prices, limits and storage keys (spec section 17). */

export const CLAUDE_API_URL = 'https://api.anthropic.com/v1/messages';
// Spec value. Docs (platform.claude.com/docs/en/api/versioning) list 2026-10-21 as newest and
// 2023-06-01 as the previous version; see docs/DECISIONS.md.
export const ANTHROPIC_VERSION = '2023-06-01';

export const MODELS = {
  haiku: 'claude-haiku-5-5',
  sonnet: 'claude-sonnet-5-5',
} as const;
export const DEFAULT_MODEL = MODELS.haiku;
/** Cheapest model, used for the key test. */
export const KEY_TEST_MODEL = MODELS.haiku;

/** Price per million tokens in USD. Placeholder values: the user can update them in Settings later. */
export const DEFAULT_PRICES: Record<string, { inputPerMTok: number; outputPerMTok: number }> = {
  [MODELS.haiku]: { inputPerMTok: 1, outputPerMTok: 5 },
  [MODELS.sonnet]: { inputPerMTok: 3, outputPerMTok: 15 },
};

export const STORAGE_KEYS = {
  secrets: 'dux:secrets',
  settings: 'dux:settings',
  profile: 'dux:profile',
  applications: 'dux:applications',
  snippets: 'dux:snippets',
  writeDraft: 'dux:write-draft',
} as const;

export const CAPTURE_MAX_CHARS_DEFAULT = 12_000;

export const CURRENT_SCHEMA_VERSION = 1;

export const HTTP = { timeoutMs: 30_000, maxRetries: 3, baseDelayMs: 800 } as const;


