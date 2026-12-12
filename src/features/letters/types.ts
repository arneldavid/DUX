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

export const DEFAULT_LETTER_MAX_CHARS = 800;

export const LENGTH_WORDS: Record<Length, number> = { Short: 150, Standard: 250, Detailed: 350 };

export function wordsTarget(length: Length): number {
  return LENGTH_WORDS[length];
}