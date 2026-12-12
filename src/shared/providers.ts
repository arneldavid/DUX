/**
 * AI providers DUX can talk to. Model IDs are never hard-coded here: the user adds them in Settings.
 * Parameter support was checked against each provider's docs (December 2026):
 * - Anthropic Messages API: https://platform.claude.com/docs/en/api/messages (temperature 0-1,
 *   output_config.effort low|medium|high|xhigh|max - https://platform.claude.com/docs/en/build-with-claude/effort)
 * - OpenAI Chat Completions: https://developers.openai.com/api/reference/resources/chat (temperature 0-2,
 *   max_completion_tokens; max_tokens is deprecated and rejected by reasoning models; reasoning_effort none..max)
 * - OpenRouter: https://openrouter.ai/docs/api_reference/parameters (temperature 0-2, max_tokens,
 *   reasoning.effort - https://openrouter.ai/docs/guides/best-practices/reasoning-tokens)
 * - LM Studio OpenAI-compatible server: https://lmstudio.ai/docs/developer/openai-compat/chat-completions
 *   (temperature, max_tokens, stream; no reasoning-effort parameter)
 */
export const PROVIDERS = ['anthropic', 'openai', 'openrouter', 'lmstudio'] as const;
export type ProviderId = (typeof PROVIDERS)[number];

export const REASONING_EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

export const MAX_MODELS_PER_PROVIDER = 3;

/** Where each provider's key lives inside the secrets record. */
export const PROVIDER_SECRET_KEY = {
  anthropic: 'claudeApiKey',
  openai: 'openaiApiKey',
  openrouter: 'openrouterApiKey',
  lmstudio: 'lmstudioApiKey',
} as const satisfies Record<ProviderId, string>;
export type ProviderSecretKey = (typeof PROVIDER_SECRET_KEY)[ProviderId];

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  /** API key is required (LM Studio only needs one when the user turned on authentication). */
  requiresKey: boolean;
  local: boolean;
  keyLabel: string;
  keyPlaceholder: string;
  modelPlaceholder: string;
  temperatureMax: number;
  /** Reasoning/effort values this provider accepts. Empty = no such parameter. */
  efforts: readonly ReasoningEffort[];
  /** Output-token cap used when the user leaves "Max output tokens" empty. Reasoning tokens count against it. */
  defaultMaxTokens: number;
  keyHelp: string;
}

export const PROVIDER_INFO: Record<ProviderId, ProviderInfo> = {
  anthropic: {
    id: 'anthropic',
    label: 'Claude (Anthropic)',
    requiresKey: true,
    local: false,
    keyLabel: 'Claude API key',
    keyPlaceholder: 'sk-ant-…',
    modelPlaceholder: 'e.g. claude-haiku-5-5',
    temperatureMax: 1,
    efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    defaultMaxTokens: 2000,
    keyHelp: 'Create a key at platform.claude.com and set a monthly spend limit.',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    requiresKey: true,
    local: false,
    keyLabel: 'OpenAI API key',
    keyPlaceholder: 'sk-…',
    modelPlaceholder: 'e.g. gpt-5.4-mini',
    temperatureMax: 2,
    efforts: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
    defaultMaxTokens: 8000,
    keyHelp: 'Create a key at platform.openai.com and set a usage limit.',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    requiresKey: true,
    local: false,
    keyLabel: 'OpenRouter API key',
    keyPlaceholder: 'sk-or-…',
    modelPlaceholder: 'e.g. anthropic/claude-sonnet-5.5',
    temperatureMax: 2,
    efforts: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
    defaultMaxTokens: 4000,
    keyHelp: 'Create a key at openrouter.ai/keys and set a credit limit on it.',
  },
  lmstudio: {
    id: 'lmstudio',
    label: 'LM Studio (local)',
    requiresKey: false,
    local: true,
    keyLabel: 'LM Studio API token (optional)',
    keyPlaceholder: 'Only if you turned on "Require authentication"',
    modelPlaceholder: 'e.g. qwen/qwen3-8b',
    temperatureMax: 2,
    efforts: [],
    defaultMaxTokens: 4000,
    keyHelp: 'Runs on your computer. Start the server in LM Studio (Developer tab).',
  },
};

export const API_BASE = {
  anthropic: 'https://api.anthropic.com/v1',
  openai: 'https://api.openai.com/v1',
  openrouter: 'https://openrouter.ai/api/v1',
} as const;

export const LMSTUDIO_DEFAULT_URL = 'http://localhost:1234/v1';

/** Accepts "localhost:1234", "http://localhost:1234", ".../v1/" and returns "http://host:port/v1". */
export function normalizeBaseUrl(raw: string): string {
  const input = raw.trim() || LMSTUDIO_DEFAULT_URL;
  const withScheme = /^https?:\/\//i.test(input) ? input : `http://${input}`;
  let u: URL;
  try {
    u = new URL(withScheme);
  } catch {
    return '';
  }
  if (!/^https?:$/.test(u.protocol)) return '';
  const path = u.pathname.replace(/\/+$/, '');
  return `${u.origin}${path.endsWith('/v1') ? path : `${path}/v1`}`;
}

/** Host-permission pattern for a local server (match patterns cover every port). */
export function hostPermissionPattern(baseUrl: string): string | null {
  try {
    const u = new URL(baseUrl);
    return /^https?:$/.test(u.protocol) ? `${u.protocol}//${u.hostname}/*` : null;
  } catch {
    return null;
  }
}
