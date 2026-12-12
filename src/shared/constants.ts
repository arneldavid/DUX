/** Single home for limits, storage keys and fixed API details (spec section 17). Model IDs live in Settings. */

// Spec value. Docs (platform.claude.com/docs/en/api/versioning) list 2026-10-21 as newest and
// 2023-06-01 as the previous version; see docs/DECISIONS.md.
export const ANTHROPIC_VERSION = '2023-06-01';

export const STORAGE_KEYS = {
  secrets: 'dux:secrets',
  settings: 'dux:settings',
  profile: 'dux:profile',
  applications: 'dux:applications',
  snippets: 'dux:snippets',
  writeDraft: 'dux:write-draft',
  /** Browser-only UI preferences (never synced to Airtable or exported). */
  localPrefs: 'dux:local-prefs',
} as const;

export const CAPTURE_MAX_CHARS_DEFAULT = 12_000;

// The AI-provider fields were added with defaults, so stored v1 data still parses (see docs/DECISIONS.md).
export const CURRENT_SCHEMA_VERSION = 1;

export const HTTP = { timeoutMs: 30_000, maxRetries: 3, baseDelayMs: 800 } as const;

/**
 * AI calls stream their answer, so a slow model (or a local LLM) keeps the connection alive.
 * This is the idle timeout between chunks, plus an overall cap.
 */
export const AI_HTTP = { idleTimeoutMs: 90_000, totalTimeoutMs: 280_000, maxRetries: 2 } as const;