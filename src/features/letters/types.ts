import { DEFAULT_PRICES } from '../../shared/constants';

export type Tone = 'Professional' | 'Warm' | 'Confident' | 'Concise';
export type Length = 'Short' | 'Standard' | 'Detailed';
export type Effort = 'low' | 'medium' | 'high';

export interface LetterOptions {
  tone: Tone;
  length: Length;
  model: string;
  effort: Effort;
  emphasis: string;
  maxChars?: number;
  includeSignOff?: boolean;
}

export interface LetterUsage {
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
}

export interface LetterResult {
  text: string;
  model: string;
  usage: LetterUsage;
  createdAt: string;
}

export const DEFAULT_LETTER_MAX_CHARS = 800;

export const LENGTH_WORDS: Record<Length, number> = { Short: 150, Standard: 250, Detailed: 350 };

export function estimateCost(model: string, inputTokens: number, outputTokens: number): number {
  const p = DEFAULT_PRICES[model] ?? DEFAULT_PRICES[Object.keys(DEFAULT_PRICES)[0] as string];
  if (!p) return 0;
  return Number(((inputTokens / 1_000_000) * p.inputPerMTok + (outputTokens / 1_000_000) * p.outputPerMTok).toFixed(6));
}

export function wordsTarget(length: Length): number {
  return LENGTH_WORDS[length];
}
