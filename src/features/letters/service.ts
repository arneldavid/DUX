import type { ClaudeService } from '../../services/claude';
import { nowIso } from '../../shared/utils';
import type { Profile } from '../../storage/schema';
import type { WriteDraft } from '../capture/draft';
import { buildLetterUserPrompt, buildRefinePrompt, buildShortMessagePrompt, buildSystemPrompt, withLocalSignature } from './prompt';
import { estimateCost, type LetterOptions, type LetterResult } from './types';

const textOf = (content: { type: string; text?: string }[]) => content.filter((c) => c.type === 'text' && c.text).map((c) => c.text).join('\n').trim();

function fitMaxChars(text: string, maxChars?: number): string {
  if (!maxChars || maxChars <= 0 || text.length <= maxChars) return text;
  const cut = text.slice(0, maxChars);
  const sentenceEnd = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '), cut.lastIndexOf('\n'));
  const floor = Math.floor(maxChars * 0.85);
  const fitted = sentenceEnd >= floor ? cut.slice(0, sentenceEnd + 1) : cut;
  return fitted.trimEnd();
}

export async function generateLetter(
  claude: ClaudeService,
  apiKey: string,
  profile: Profile,
  draft: WriteDraft,
  options: LetterOptions,
): Promise<LetterResult> {
  const res = await claude.send(apiKey, {
    model: options.model,
    max_tokens: options.length === 'Short' ? 500 : options.length === 'Detailed' ? 1000 : 750,
    system: buildSystemPrompt(profile, options),
    messages: [{ role: 'user', content: buildLetterUserPrompt(draft, options) }],
  });
  const base = textOf(res.content);
  const text = fitMaxChars(withLocalSignature(base, profile), options.maxChars);
  return {
    text,
    model: options.model,
    usage: {
      inputTokens: res.usage.input_tokens,
      outputTokens: res.usage.output_tokens,
      estimatedCostUsd: estimateCost(options.model, res.usage.input_tokens, res.usage.output_tokens),
    },
    createdAt: nowIso(),
  };
}

export async function refineLetter(
  claude: ClaudeService,
  apiKey: string,
  profile: Profile,
  currentLetter: string,
  instruction: string,
  options: LetterOptions,
): Promise<LetterResult> {
  const res = await claude.send(apiKey, {
    model: options.model,
    max_tokens: options.length === 'Short' ? 500 : options.length === 'Detailed' ? 1000 : 750,
    system: buildSystemPrompt(profile, options),
    messages: [{ role: 'user', content: buildRefinePrompt(currentLetter, instruction) }],
  });
  const text = fitMaxChars(withLocalSignature(textOf(res.content), profile), options.maxChars);
  return {
    text,
    model: options.model,
    usage: {
      inputTokens: res.usage.input_tokens,
      outputTokens: res.usage.output_tokens,
      estimatedCostUsd: estimateCost(options.model, res.usage.input_tokens, res.usage.output_tokens),
    },
    createdAt: nowIso(),
  };
}

export async function shortMessage(
  claude: ClaudeService,
  apiKey: string,
  profile: Profile,
  letterText: string,
  model: string,
): Promise<LetterResult> {
  const res = await claude.send(apiKey, {
    model,
    max_tokens: 220,
    system: buildSystemPrompt(profile, { tone: 'Professional', length: 'Short', model, effort: 'low', emphasis: '' }),
    messages: [{ role: 'user', content: buildShortMessagePrompt(letterText) }],
  });
  const text = textOf(res.content).slice(0, 300);
  return {
    text,
    model,
    usage: {
      inputTokens: res.usage.input_tokens,
      outputTokens: res.usage.output_tokens,
      estimatedCostUsd: estimateCost(model, res.usage.input_tokens, res.usage.output_tokens),
    },
    createdAt: nowIso(),
  };
}
