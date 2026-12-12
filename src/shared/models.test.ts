import { describe, expect, it } from 'vitest';
import { SettingsSchema } from '../storage/schema';
import { estimateCostUsd, listModelOptions, parseModelRef, resolveModel } from './models';
import { normalizeBaseUrl } from './providers';

describe('model references', () => {
  it('parses provider prefixes and keeps colons inside model IDs', () => {
    expect(parseModelRef('openrouter:meta/llama-4:free')).toEqual({ provider: 'openrouter', modelId: 'meta/llama-4:free' });
    expect(parseModelRef('lmstudio:qwen/qwen3-8b')).toEqual({ provider: 'lmstudio', modelId: 'qwen/qwen3-8b' });
  });

  it('reads older plain IDs as Claude models', () => {
    expect(parseModelRef('claude-haiku-5-5')).toEqual({ provider: 'anthropic', modelId: 'claude-haiku-5-5' });
  });

  it('resolves an old draft model to the starter Claude entry, and falls back when a model was removed', () => {
    const s = SettingsSchema.parse({});
    expect(resolveModel(s.ai, 'claude-sonnet-5-5', s.defaultModel)?.ref).toBe('anthropic:claude-sonnet-5-5');
    expect(resolveModel(s.ai, 'openai:gone', s.defaultModel)?.ref).toBe('anthropic:claude-haiku-5-5');
    expect(resolveModel(s.ai, '', s.defaultModel)?.ref).toBe('anthropic:claude-haiku-5-5');
  });

  it('matches model IDs saved with stray spaces and returns a trimmed reference', () => {
    const s = SettingsSchema.parse({ ai: { openai: { models: [{ id: 'gpt-x ' }] } } });
    expect(resolveModel(s.ai, 'openai:gpt-x', '')?.ref).toBe('openai:gpt-x');
  });

  it('returns nothing when no models exist', () => {
    const s = SettingsSchema.parse({ ai: { anthropic: { models: [] } } });
    expect(listModelOptions(s.ai)).toEqual([]);
    expect(resolveModel(s.ai, '', s.defaultModel)).toBeUndefined();
  });

  it('estimates cost from per-model prices', () => {
    const cfg = { id: 'x', label: '', maxTokens: null, temperature: null, effort: null, inputPrice: 3, outputPrice: 15 };
    expect(estimateCostUsd(cfg, 1_000_000, 100_000)).toBe(4.5);
    expect(estimateCostUsd({ ...cfg, inputPrice: null, outputPrice: null }, 5000, 5000)).toBe(0);
  });

  it('normalizes LM Studio addresses', () => {
    expect(normalizeBaseUrl('localhost:1234')).toBe('http://localhost:1234/v1');
    expect(normalizeBaseUrl('http://127.0.0.1:1234/v1/')).toBe('http://127.0.0.1:1234/v1');
    expect(normalizeBaseUrl('')).toBe('http://localhost:1234/v1');
  });
});

describe('settings schema', () => {
  it('existing stored settings (no ai block) still parse, with Claude starter models', () => {
    const old = { defaultModel: 'claude-haiku-5-5', effort: 'low', theme: 'dark' };
    const s = SettingsSchema.parse(old);
    expect(s.theme).toBe('dark');
    expect(s.ai.anthropic.models.map((m) => m.id)).toEqual(['claude-haiku-5-5', 'claude-sonnet-5-5']);
    expect(s.ai.lmstudio.baseUrl).toBe('http://localhost:1234/v1');
  });

  it('caps models at 3 per provider', () => {
    const m = { id: 'a' };
    expect(SettingsSchema.safeParse({ ai: { openai: { models: [m, m, m, m] } } }).success).toBe(false);
  });
});
