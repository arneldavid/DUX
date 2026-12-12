import type { AiSettings, ModelConfig } from '../storage/schema';
import { PROVIDERS, PROVIDER_INFO, type ProviderId } from './providers';

/**
 * A model is referenced as "provider:modelId", e.g. "openrouter:anthropic/claude-sonnet-5.5".
 * Only the first ":" separates them, because model IDs may contain ":" themselves (OpenRouter "…:free").
 * A reference without a known provider prefix is an older plain Claude ID.
 */
export interface ModelRef {
  provider: ProviderId;
  modelId: string;
}

export function parseModelRef(ref: string): ModelRef {
  const i = ref.indexOf(':');
  const prefix = i > 0 ? ref.slice(0, i) : '';
  if ((PROVIDERS as readonly string[]).includes(prefix)) return { provider: prefix as ProviderId, modelId: ref.slice(i + 1) };
  return { provider: 'anthropic', modelId: ref };
}

export const modelRef = (provider: ProviderId, modelId: string): string => `${provider}:${modelId}`;

export interface ModelOption {
  ref: string;
  provider: ProviderId;
  config: ModelConfig;
  /** Text for the dropdown. */
  name: string;
}

/** Every model the user configured, in provider order. */
export function listModelOptions(ai: AiSettings): ModelOption[] {
  return PROVIDERS.flatMap((provider) =>
    ai[provider].models.map((config) => ({
      ref: modelRef(provider, config.id),
      provider,
      config,
      name: config.label || config.id,
    })),
  );
}

export function findModel(ai: AiSettings, ref: string): ModelOption | undefined {
  const { provider, modelId } = parseModelRef(ref);
  const config = ai[provider].models.find((m) => m.id.trim() === modelId.trim());
  return config ? { ref: modelRef(provider, config.id.trim()), provider, config, name: config.label || config.id } : undefined;
}

/**
 * The model to use: the requested one if it still exists, otherwise the default, otherwise the first configured model.
 * Returns undefined when the user has not added any model yet.
 */
export function resolveModel(ai: AiSettings, requested: string, fallback: string): ModelOption | undefined {
  return findModel(ai, requested) ?? findModel(ai, fallback) ?? listModelOptions(ai)[0];
}

export const providerLabel = (p: ProviderId): string => PROVIDER_INFO[p].label;

/** Estimated cost from the per-model prices the user entered. Local models and unknown prices cost 0. */
export function estimateCostUsd(config: ModelConfig | undefined, inputTokens: number, outputTokens: number): number {
  if (!config) return 0;
  const cost = (inputTokens / 1_000_000) * (config.inputPrice ?? 0) + (outputTokens / 1_000_000) * (config.outputPrice ?? 0);
  return Number(cost.toFixed(6));
}
