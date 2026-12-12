export type Tone = 'Professional' | 'Warm' | 'Confident' | 'Concise';
export type Length = 'Short' | 'Standard' | 'Detailed';

export interface LetterOptions {
  tone: Tone;
  length: Length;
  /** Model reference "provider:modelId" (shared/models.ts). Empty = the default model from Settings. */
  model: string;
  emphasis: string;
  maxChars?: number;
}

export interface LetterUsage {
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
}

export interface LetterResult {
  text: string;
  /** The model reference actually used. */
  model: string;
  usage: LetterUsage;
  createdAt: string;
}

/** Max characters for a letter: the Write tab's only length control (the Short/Standard/Detailed choice was removed). */
export const LETTER_MAX_CHARS = { default: 1000, min: 500, max: 3000 } as const;
export const DEFAULT_LETTER_MAX_CHARS = LETTER_MAX_CHARS.default;

/** Keeps a typed or stored value inside the allowed range; anything unreadable becomes the default. */
export function clampLetterMaxChars(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').replace(/[^\d]/g, ''));
  if (!Number.isFinite(n) || n <= 0) return LETTER_MAX_CHARS.default;
  return Math.max(LETTER_MAX_CHARS.min, Math.min(LETTER_MAX_CHARS.max, Math.round(n)));
}

/** Max characters for an Ask answer. Form answers are often short, so the range starts lower than letters. */
export const ASK_MAX_CHARS = { default: 500, min: 100, max: 3000 } as const;

export function clampAskMaxChars(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').replace(/[^\d]/g, ''));
  if (!Number.isFinite(n) || n <= 0) return ASK_MAX_CHARS.default;
  return Math.max(ASK_MAX_CHARS.min, Math.min(ASK_MAX_CHARS.max, Math.round(n)));
}

/** Rough word target for a character budget (English averages about 6 characters per word, spaces included). */
export function wordsForChars(maxChars: number): number {
  return Math.max(40, Math.round(maxChars / 6 / 10) * 10);
}