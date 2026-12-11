import type { ClaudeService } from '../../services/claude';
import { DuxError } from '../../shared/errors';
import { nowIso } from '../../shared/utils';
import type { Profile } from '../../storage/schema';
import type { WriteDraft } from '../capture/draft';
import { buildLetterUserPrompt, buildRefinePrompt, buildShortMessagePrompt, buildSystemPrompt, withLocalSignature } from './prompt';
import { DEFAULT_LETTER_MAX_CHARS, estimateCost, type LetterOptions, type LetterResult } from './types';

const textOf = (content: { type: string; text?: string }[]) => content.filter((c) => c.type === 'text' && c.text).map((c) => c.text).join('\n').trim();

function fitMaxChars(text: string, maxChars?: number): string {
  if (!maxChars || maxChars <= 0 || text.length <= maxChars) return text;
  const cut = text.slice(0, maxChars);
  const sentenceEnd = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '), cut.lastIndexOf('\n'));
  const floor = Math.floor(maxChars * 0.85);
  const fitted = sentenceEnd >= floor ? cut.slice(0, sentenceEnd + 1) : cut;
  return fitted.trimEnd();
}

const MIN_BODY_CHARS = 120;
const SIGNOFF_ONLY = /^(kind regards|best regards|regards|sincerely|thanks|thank you)\b[\s\S]*$/i;

function validBody(text: string): boolean {
  const body = text.trim();
  if (body.length < MIN_BODY_CHARS) return false;
  if (SIGNOFF_ONLY.test(body)) return false;
  return /[.!?]/.test(body);
}

function maxCharsOrDefault(maxChars?: number): number {
  return maxChars && maxChars > 0 ? maxChars : DEFAULT_LETTER_MAX_CHARS;
}

export async function generateLetter(
  claude: ClaudeService,
  apiKey: string,
  profile: Profile,
  draft: WriteDraft,
  options: LetterOptions,
): Promise<LetterResult> {
  const maxChars = maxCharsOrDefault(options.maxChars);
  const userPrompt = buildLetterUserPrompt(draft, { ...options, maxChars });
  const req = {
    model: options.model,
    max_tokens: options.length === 'Short' ? 500 : options.length === 'Detailed' ? 1000 : 750,
    system: buildSystemPrompt(profile, { ...options, maxChars }),
    messages: [{ role: 'user' as const, content: userPrompt }],
  };
  let res = await claude.send(apiKey, req);
  let base = textOf(res.content);
  if (!validBody(base)) {
    res = await claude.send(apiKey, {
      ...req,
      messages: [{
        role: 'user',
        content: `${userPrompt}\n\nYour previous output was incomplete. Write a full cover letter with greeting, 2-3 evidence paragraphs, and a closing call to action.`,
      }],
    });
    base = textOf(res.content);
  }
  if (!validBody(base)) throw new DuxError('unknown', 'Claude returned an incomplete letter. Try Regenerate or add more job details.');
  const text = fitMaxChars(withLocalSignature(base, profile), maxChars);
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
  const maxChars = maxCharsOrDefault(options.maxChars);
  const refinePrompt = buildRefinePrompt(currentLetter, instruction);
  const req = {
    model: options.model,
    max_tokens: options.length === 'Short' ? 500 : options.length === 'Detailed' ? 1000 : 750,
    system: buildSystemPrompt(profile, { ...options, maxChars }),
    messages: [{ role: 'user' as const, content: refinePrompt }],
  };
  let res = await claude.send(apiKey, req);
  let base = textOf(res.content);
  if (!validBody(base)) {
    res = await claude.send(apiKey, {
      ...req,
      messages: [{ role: 'user', content: `${refinePrompt}\n\nReturn a full revised cover letter, not just a sign-off.` }],
    });
    base = textOf(res.content);
  }
  if (!validBody(base)) throw new DuxError('unknown', 'Claude returned an incomplete revision. Try another revision instruction.');
  const text = fitMaxChars(withLocalSignature(base, profile), maxChars);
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
    system: buildSystemPrompt(profile, { tone: 'Professional', length: 'Short', model, effort: 'low', emphasis: '', maxChars: 300 }),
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
