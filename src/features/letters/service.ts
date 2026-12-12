import type { AiConnection, AiRequest, AiResponse } from '../../services/ai';
import { DuxError } from '../../shared/errors';
import { estimateCostUsd, type ModelOption } from '../../shared/models';
import { PROVIDER_INFO } from '../../shared/providers';
import { nowIso } from '../../shared/utils';
import type { Profile } from '../../storage/schema';
import { jobDescriptionOf, type WriteDraft } from '../capture/draft';
import {
  bodyBudget, buildAskSystemPrompt, buildAskUserPrompt, buildLetterUserPrompt, fitToChars, buildRevisionSystemPrompt, buildRevisionUserPrompt, buildShortMessagePrompt,
  buildSystemPrompt, cleanModelText, defaultGreeting, finalizeLetter, maxCharsOrDefault, splitGreeting, stripSignOff,
} from './prompt';
import { clampAskMaxChars, type LetterOptions, type LetterResult } from './types';

/** What a letter call needs: something that can complete a chat, the connection (with key) and the chosen model. */
export interface ModelRun {
  ai: { complete(conn: AiConnection, req: AiRequest): Promise<AiResponse> };
  conn: AiConnection;
  model: ModelOption;
}

export function requestFor(run: ModelRun, system: string, user: string): AiRequest {
  const { config, provider } = run.model;
  return {
    model: config.id,
    system,
    messages: [{ role: 'user', content: user }],
    maxTokens: config.maxTokens ?? PROVIDER_INFO[provider].defaultMaxTokens,
    temperature: config.temperature,
    effort: PROVIDER_INFO[provider].efforts.length ? config.effort : null,
  };
}

function emptyOutputError(res: AiResponse): DuxError {
  if (res.finishReason === 'length') {
    return new DuxError(
      'bad_request',
      'The model used up its output-token limit before finishing (reasoning models spend tokens on thinking first). In Settings → AI providers, raise "Max output tokens" or lower "Reasoning effort" for this model.',
    );
  }
  return new DuxError('unknown', 'The model returned an incomplete letter. Try again, or pick another model.');
}

/** True when the model's text has a real body (not just a greeting or a sign-off). */
export function hasRealBody(raw: string, profile: Profile): boolean {
  const { body } = splitGreeting(stripSignOff(cleanModelText(raw), profile));
  const words = body.split(/\s+/).filter(Boolean).length;
  return body.length >= 120 && words >= 20;
}

const APPLICATION_HEADING = /^(how to apply|to apply|application( process| questions| instructions)?|when (you )?apply(ing)?|in your (application|cover letter|message|reply)|please (answer|include|address|tell us)|screening questions|questions)\b/i;
const NUMBERED_REQUEST = /^(\d{1,2}\s*[.)]|q\s?\d{1,2}\b)/i;

/**
 * Counts questions or numbered requests the job post asks applicants to answer: lines starting with "1.", "2)" or "Q1",
 * or lines ending in "?". Only the application section is scanned when the post has one (for example "How to apply:"),
 * so FAQ-style questions higher up do not count; otherwise the whole description is scanned.
 */
export function countApplicantQuestions(description: string): number {
  const lines = description.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim().replace(/^[#*\-•\s]+(?=\S)/, '').trim());
  const start = lines.findIndex((l) => l.length <= 80 && APPLICATION_HEADING.test(l));
  const scope = start >= 0 ? lines.slice(start + 1) : lines;
  return scope.filter((l) => l && (NUMBERED_REQUEST.test(l) || /\?["')\]]?$/.test(l))).length;
}

/** True when the post asks several questions, so the letter may run past the character limit instead of being cut. */
export const postAsksSeveralQuestions = (description: string): boolean => countApplicantQuestions(description) >= 2;

export const OVER_LIMIT_NOTICE = 'Longer than your character limit because the post asks several questions.';

/** Every "[NEEDS: …]" placeholder left in a letter, in order, without duplicates. */
export function findNeedsPlaceholders(text: string): string[] {
  return [...new Set([...text.matchAll(/\[NEEDS:[^\]]*\]/gi)].map((m) => m[0]))];
}

const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const normalizedBannedPhrases = (profile: Profile): string[] =>
  profile.bannedPhrases.map((p) => p.trim()).filter(Boolean);

/** Exact phrase match (case-insensitive), allowing whitespace differences inside the phrase. */
export function hasBannedPhrase(text: string, phrase: string): boolean {
  const p = phrase.trim();
  if (!p) return false;
  return new RegExp(escapeRx(p).replace(/\s+/g, '\\s+'), 'i').test(text);
}

async function enforceBannedPhrases(
  run: ModelRun,
  profile: Profile,
  draft: WriteDraft,
  options: LetterOptions,
  letterText: string,
  fallbackGreeting: string,
): Promise<{ text: string; usage: AiResponse[] }> {
  const banned = normalizedBannedPhrases(profile);
  if (!banned.length || !banned.some((p) => hasBannedPhrase(letterText, p))) return { text: letterText, usage: [] };

  const maxChars = maxCharsOrDefault(options.maxChars);
  const budget = bodyBudget(maxChars, profile, draft.includeSignOff);
  const current = stripSignOff(cleanModelText(letterText), profile);
  const instruction = [
    'Rewrite this letter so none of these exact phrases appear (case-insensitive):',
    ...banned.map((p) => `- ${p}`),
    'Keep all facts and intent the same, and replace only those phrases with natural alternatives.',
  ].join('\n');

  const out = await completeLetter(
    run,
    profile,
    buildRevisionSystemPrompt(profile, options, budget),
    buildRevisionUserPrompt(draft, options, current, instruction),
    'Your previous answer still used blocked phrases or was incomplete. Return the full revised letter with those phrases removed. No sign-off.',
  );

  const rewritten = finalizeLetter(out.text, profile, {
    includeSignOff: draft.includeSignOff,
    maxChars,
    fallbackGreeting,
    fitToLimit: !postAsksSeveralQuestions(jobDescriptionOf(draft)),
  });
  if (banned.some((p) => hasBannedPhrase(rewritten, p))) {
    throw new DuxError('bad_request', 'The generated letter still includes a blocked phrase. Try again or adjust Phrases to avoid.');
  }
  return { text: rewritten, usage: out.usage };
}

/** Calls the model, and retries once with a firmer note when the output has no usable body. */
async function completeLetter(run: ModelRun, profile: Profile, system: string, user: string, retryNote: string) {
  const req = requestFor(run, system, user);
  const first = await run.ai.complete(run.conn, req);
  if (hasRealBody(first.text, profile)) return { text: first.text, usage: [first] };
  if (first.finishReason === 'length' && !first.text.trim()) throw emptyOutputError(first);
  const second = await run.ai.complete(run.conn, { ...req, messages: [{ role: 'user', content: `${user}\n\n${retryNote}` }] });
  if (!hasRealBody(second.text, profile)) throw emptyOutputError(second);
  return { text: second.text, usage: [first, second] };
}

function result(run: ModelRun, text: string, calls: AiResponse[]): LetterResult {
  const inputTokens = calls.reduce((n, c) => n + c.usage.inputTokens, 0);
  const outputTokens = calls.reduce((n, c) => n + c.usage.outputTokens, 0);
  const reported = calls.every((c) => typeof c.usage.costUsd === 'number') ? calls.reduce((n, c) => n + (c.usage.costUsd ?? 0), 0) : undefined;
  return {
    text,
    model: run.model.ref,
    usage: {
      inputTokens,
      outputTokens,
      estimatedCostUsd: reported !== undefined ? Number(reported.toFixed(6)) : estimateCostUsd(run.model.config, inputTokens, outputTokens),
    },
    createdAt: nowIso(),
  };
}

export async function generateLetter(run: ModelRun, profile: Profile, draft: WriteDraft, options: LetterOptions): Promise<LetterResult> {
  const maxChars = maxCharsOrDefault(options.maxChars);
  const budget = bodyBudget(maxChars, profile, draft.includeSignOff);
  const out = await completeLetter(
    run,
    profile,
    buildSystemPrompt(profile, options, budget),
    buildLetterUserPrompt(draft, options),
    'Your previous answer was incomplete. Write the full letter now: a greeting line, then two or three body paragraphs with evidence from the resume, then one closing sentence. No sign-off.',
  );
  const fallbackGreeting = defaultGreeting(draft.recruiterForm.name);
  const finalized = finalizeLetter(out.text, profile, {
    includeSignOff: draft.includeSignOff,
    maxChars,
    fallbackGreeting,
    fitToLimit: !postAsksSeveralQuestions(jobDescriptionOf(draft)),
  });
  const enforced = await enforceBannedPhrases(run, profile, draft, options, finalized, fallbackGreeting);
  return result(run, enforced.text, [...out.usage, ...enforced.usage]);
}

/**
 * Revises the current letter (it does not regenerate from scratch). The model edits greeting + body only; the
 * greeting is restored if the model drops it and the sign-off is always re-added locally.
 */
export async function reviseLetter(
  run: ModelRun,
  profile: Profile,
  draft: WriteDraft,
  options: LetterOptions,
  currentLetter: string,
  instruction: string,
): Promise<LetterResult> {
  const request = instruction.trim();
  if (!request) throw new DuxError('bad_request', 'Describe what to change first.');
  const current = stripSignOff(cleanModelText(currentLetter), profile);
  if (!current.trim()) throw new DuxError('bad_request', 'Generate a letter first.');

  const maxChars = maxCharsOrDefault(options.maxChars);
  const budget = bodyBudget(maxChars, profile, draft.includeSignOff);
  const out = await completeLetter(
    run,
    profile,
    buildRevisionSystemPrompt(profile, options, budget),
    buildRevisionUserPrompt(draft, options, current, request),
    'Your previous answer was not a complete letter. Return the entire revised letter (greeting line and all body paragraphs) with the requested change applied. No sign-off.',
  );
  const fallbackGreeting = splitGreeting(current).greeting || defaultGreeting(draft.recruiterForm.name);
  const finalized = finalizeLetter(out.text, profile, {
    includeSignOff: draft.includeSignOff,
    maxChars,
    fallbackGreeting,
    fitToLimit: !postAsksSeveralQuestions(jobDescriptionOf(draft)),
  });
  const enforced = await enforceBannedPhrases(run, profile, draft, options, finalized, fallbackGreeting);
  return result(run, enforced.text, [...out.usage, ...enforced.usage]);
}

/** Ask mode: answers one question from the profile and the current application context. */
export async function askQuestion(run: ModelRun, profile: Profile, draft: WriteDraft, question: string, maxChars: number): Promise<LetterResult> {
  const q = question.trim();
  if (!q) throw new DuxError('bad_request', 'Type a question first.');
  const limit = clampAskMaxChars(maxChars);
  const res = await run.ai.complete(run.conn, requestFor(run, buildAskSystemPrompt(profile, limit), buildAskUserPrompt(draft, q)));
  const text = cleanModelText(res.text);
  if (!text) throw emptyOutputError(res);
  return result(run, fitToChars(text, limit), [res]);
}

export async function shortMessage(run: ModelRun, profile: Profile, letterText: string): Promise<LetterResult> {
  const res = await run.ai.complete(
    run.conn,
    requestFor(
      run,
      'You are DUX. Use only facts from the cover letter you are given. Plain text, no markdown, no sign-off, no preface.',
      buildShortMessagePrompt(stripSignOff(letterText, profile)),
    ),
  );
  const text = cleanModelText(res.text);
  if (!text) throw emptyOutputError(res);
  return result(run, text.length > 300 ? `${text.slice(0, 299).trimEnd()}…` : text, [res]);
}
