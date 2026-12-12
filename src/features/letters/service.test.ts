import { describe, expect, it, vi } from 'vitest';
import type { AiRequest, AiResponse } from '../../services/ai';
import type { ModelOption } from '../../shared/models';
import type { Profile } from '../../storage/schema';
import { WriteDraftSchema } from '../capture/draft';
import {
  ASK_NEEDS_RETRY_NOTE, NEEDS_REWRITE_INSTRUCTION, OVER_LIMIT_NOTICE, askQuestion, countApplicantQuestions, findNeedsPlaceholders, generateLetter, limitAdjustmentFor,
  postAsksSeveralQuestions, recommendedMaxChars, reviseLetter, withAdjustedMaxChars, type ModelRun,
} from './service';

const profile: Profile = {
  resumeText: 'Built products', aboutMeText: '', fullName: 'Jane Doe', signOff: 'Kind regards', phone: '', email: 'jane@x.com', address: '',
  targetRoles: [], dealBreakers: [], styleSamples: [], bannedPhrases: ['I am writing to express my interest'],
};
const model: ModelOption = {
  ref: 'openrouter:acme/model',
  provider: 'openrouter',
  name: 'acme/model',
  config: { id: 'acme/model', label: '', maxTokens: null, temperature: 0.4, effort: 'low', inputPrice: 1, outputPrice: 5 },
};
const BODY = 'I am excited about the Developer role at Acme because your platform work matches my experience leading frontend and API projects. I shipped customer-facing improvements and improved reliability with tests.\n\nI would welcome the chance to contribute to your team.';
const reply = (text: string, extra: Partial<AiResponse> = {}): AiResponse => ({ text, usage: { inputTokens: 1000, outputTokens: 200 }, finishReason: 'stop', ...extra });
const runWith = (...replies: AiResponse[]) => {
  const complete = vi.fn<(c: unknown, r: AiRequest) => Promise<AiResponse>>();
  for (const r of replies) complete.mockResolvedValueOnce(r);
  const run: ModelRun = { ai: { complete }, conn: { provider: 'openrouter', apiKey: 'k' }, model };
  return { run, complete };
};
const options = { tone: 'Professional' as const, length: 'Standard' as const, model: model.ref, emphasis: '', maxChars: 2000 };
const draft = WriteDraftSchema.parse({ jobForm: { roleTitle: 'Developer', company: 'Acme' }, recruiterForm: { name: 'Sam Lee' } });

describe('letter service', () => {
  it('generates with the model settings, adds the local signature and estimates cost', async () => {
    const { run, complete } = runWith(reply(`Dear Sam Lee,\n\n${BODY}\n\nBest regards,\nJane`));
    const res = await generateLetter(run, profile, draft, options);
    const req = complete.mock.calls[0]![1];
    expect(req).toMatchObject({ model: 'acme/model', temperature: 0.4, effort: 'low' });
    expect(res.text.startsWith('Dear Sam Lee,')).toBe(true);
    expect(res.text.endsWith('Kind regards\nJane Doe\njane@x.com')).toBe(true);
    expect(res.text).not.toContain('Best regards');
    expect(res.model).toBe('openrouter:acme/model');
    expect(res.usage.estimatedCostUsd).toBeCloseTo(0.002);
  });

  it('prefers the provider-reported cost when available', async () => {
    const { run } = runWith(reply(`Dear Sam Lee,\n\n${BODY}`, { usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.0123 } }));
    expect((await generateLetter(run, profile, draft, options)).usage.estimatedCostUsd).toBe(0.0123);
  });

  it('retries once when the first output is only a sign-off', async () => {
    const { run, complete } = runWith(reply('Kind regards,\nJane'), reply(`Dear Hiring Team,\n\n${BODY}`));
    const res = await generateLetter(run, profile, draft, options);
    expect(complete).toHaveBeenCalledTimes(2);
    expect(res.text).toContain('platform work');
    expect(res.usage.inputTokens).toBe(2000);
  });

  it('explains a token-limit cut-off instead of returning a broken letter', async () => {
    const { run } = runWith(reply('', { finishReason: 'length' }));
    await expect(generateLetter(run, profile, draft, options)).rejects.toThrow(/Max output tokens/);
  });

  it('removes exact banned phrases with one automatic rewrite pass', async () => {
    const banned = 'Dear Sam Lee,\n\nI am writing to express my interest in the Developer role at Acme. I delivered frontend and API features and improved reliability with tests.\n\nI would welcome a conversation.';
    const clean = 'Dear Sam Lee,\n\nI am excited to apply for the Developer role at Acme. I delivered frontend and API features and improved reliability with tests.\n\nI would welcome a conversation.';
    const { run, complete } = runWith(reply(banned), reply(clean));
    const res = await generateLetter(run, profile, draft, options);
    expect(complete).toHaveBeenCalledTimes(2);
    expect(res.text).not.toMatch(/I am writing to express my interest/i);
  });

  it('fails clearly when blocked phrases remain after rewrite', async () => {
    const banned = 'Dear Sam Lee,\n\nI am writing to express my interest in the Developer role at Acme. I delivered frontend and API features and improved reliability with tests.\n\nI would welcome a conversation.';
    const { run } = runWith(reply(banned), reply(banned));
    await expect(generateLetter(run, profile, draft, options)).rejects.toThrow(/still includes a blocked phrase/i);
  });

  it('revision edits the current letter and keeps greeting and sign-off even if the model drops them', async () => {
    const current = `Dear Sam Lee,\n\n${BODY}\n\nKind regards\nJane Doe\njane@x.com`;
    const revised = BODY.replace('at Acme ', '');
    const { run, complete } = runWith(reply(revised));
    const res = await reviseLetter(run, profile, draft, options, current, "Don't mention the company name");
    const sent = complete.mock.calls[0]![1];
    expect(sent.messages[0]!.content).toContain('<revision_request>\nDon\'t mention the company name\n</revision_request>');
    expect(sent.messages[0]!.content).not.toMatch(/<current_letter>[\s\S]*Kind regards[\s\S]*<\/current_letter>/);
    expect(res.text.startsWith('Dear Sam Lee,\n\n')).toBe(true);
    expect(res.text).toContain('Developer role because');
    expect(res.text.endsWith('Kind regards\nJane Doe\njane@x.com')).toBe(true);
  });

  it('ask answers from profile + job context, without greeting or sign-off, within the limit', async () => {
    const long = `${'I have four years of React experience from my role at Acme. '.repeat(20)}`;
    const { run, complete } = runWith(reply(`Here is the answer:\n\n${long}`));
    const res = await askQuestion(run, profile, draft, 'How many years of React?', 300);
    const sent = complete.mock.calls[0]![1];
    expect(sent.system).toContain('<resume>');
    expect(sent.system).toContain('do not invent it and do not write as if it happened');
    expect(sent.system).toContain('say you are happy to discuss it');
    expect(sent.system).toContain('Never imply the candidate did something the profile does not show');
    expect(sent.system).toContain('Never leave placeholders or brackets');
    expect(sent.system).not.toMatch(/NEEDS|so the candidate can fill it in/);
    expect(sent.system).toContain('under 300 characters');
    expect(sent.messages[0]!.content).toContain('<question>\nHow many years of React?\n</question>');
    expect(sent.messages[0]!.content).toContain('company: Acme');
    expect(res.text.startsWith('I have four years')).toBe(true);
    expect(res.text.length).toBeLessThanOrEqual(300);
    expect(res.text).not.toContain('Kind regards');
  });

  it('ask rejects an empty question', async () => {
    const { run } = runWith();
    await expect(askQuestion(run, profile, draft, '   ', 500)).rejects.toThrow(/question/i);
  });

  it('revision respects the sign-off switch', async () => {
    const { run } = runWith(reply(`Dear Sam Lee,\n\n${BODY}`));
    const res = await reviseLetter(run, profile, { ...draft, includeSignOff: false }, options, `Dear Sam Lee,\n\n${BODY}`, 'Shorter');
    expect(res.text).not.toContain('Kind regards');
  });
});

describe('applicant question detection', () => {
  it('counts numbered requests and question lines in the application section only', () => {
    const jd = [
      'About us',
      'What does remote mean at Acme?',
      'It means work from anywhere.',
      '',
      'How to apply:',
      '1. Tell us about a project you shipped.',
      '2) What is your hourly rate?',
      'Q3 When can you start?',
    ].join('\n');
    expect(countApplicantQuestions(jd)).toBe(3);
    expect(postAsksSeveralQuestions(jd)).toBe(true);
  });

  it('scans the whole post when there is no application heading', () => {
    expect(postAsksSeveralQuestions('We build tools.\nWhy do you want this role?\nWhat is your availability?')).toBe(true);
    expect(postAsksSeveralQuestions('We build tools.\nWhy do you want this role?\nSend your CV.')).toBe(false);
    expect(postAsksSeveralQuestions('Build React apps. Remote.')).toBe(false);
  });

  it('lists each [NEEDS:] placeholder once, in order', () => {
    expect(findNeedsPlaceholders('My rate is [NEEDS: hourly rate]. I start [NEEDS: start date]. Again [NEEDS: hourly rate].'))
      .toEqual(['[NEEDS: hourly rate]', '[NEEDS: start date]']);
    expect(findNeedsPlaceholders('A finished letter.')).toEqual([]);
  });
});

describe('character limit with several questions', () => {
  const longBody = `${'I answer this question with a full sentence about my work. '.repeat(30).trim()}`;
  const short = { ...options, maxChars: 500 };

  it('does not cut the letter when the post asks two or more questions', async () => {
    const qDraft = WriteDraftSchema.parse({ ...draft, jobForm: { ...draft.jobForm, description: 'Apply below.\n1. Why Acme?\n2. What is your rate?' } });
    const { run } = runWith(reply(`Dear Sam Lee,\n\n${longBody}`));
    const res = await generateLetter(run, profile, qDraft, short);
    expect(res.text.length).toBeGreaterThan(500);
    expect(res.text).toContain(longBody);
  });

  it('still fits the limit when the post asks fewer than two questions', async () => {
    const plain = WriteDraftSchema.parse({ ...draft, jobForm: { ...draft.jobForm, description: 'Build React apps. Why Acme?' } });
    const { run } = runWith(reply(`Dear Sam Lee,\n\n${longBody}`));
    expect((await generateLetter(run, profile, plain, short)).text.length).toBeLessThanOrEqual(500);
  });
});

describe('[NEEDS:] safety net', () => {
  const withGap = 'Dear Sam Lee,\n\nI am excited about the Developer role at Acme because your platform work matches my frontend and API projects. I improved reliability with tests.\n\nMy rate is [NEEDS: hourly rate].';
  const honest = 'Dear Sam Lee,\n\nI am excited about the Developer role at Acme because your platform work matches my frontend and API projects. I improved reliability with tests.\n\nI am happy to discuss my rate.';

  it('rewrites placeholders once with an honest-statement instruction', async () => {
    const { run, complete } = runWith(reply(withGap), reply(honest));
    const res = await generateLetter(run, profile, draft, options);
    expect(complete).toHaveBeenCalledTimes(2);
    expect(complete.mock.calls[1]![1].messages[0]!.content).toContain(`<revision_request>\n${NEEDS_REWRITE_INSTRUCTION}\n</revision_request>`);
    expect(res.text).toContain('happy to discuss my rate');
    expect(findNeedsPlaceholders(res.text)).toEqual([]);
    expect(res.usage.inputTokens).toBe(2000);
  });

  it('keeps the letter (for the fallback warning) when placeholders survive the rewrite', async () => {
    const { run, complete } = runWith(reply(withGap), reply(withGap));
    const res = await generateLetter(run, profile, draft, options);
    expect(complete).toHaveBeenCalledTimes(2);
    expect(findNeedsPlaceholders(res.text)).toEqual(['[NEEDS: hourly rate]']);
  });

  it('makes no extra call when the letter has no placeholders', async () => {
    const { run, complete } = runWith(reply(`Dear Sam Lee,\n\n${BODY}`));
    await generateLetter(run, profile, draft, options);
    expect(complete).toHaveBeenCalledTimes(1);
  });
});

describe('recommended Max characters', () => {
  const questions = 'How to apply:\n1. Why Acme?\n2. What is your rate?';

  it('adds a 10% buffer and rounds up to the next 100', () => {
    expect(recommendedMaxChars(1000)).toBe(1100);
    expect(recommendedMaxChars(1001)).toBe(1200);
    expect(recommendedMaxChars(1234)).toBe(1400);
    expect(recommendedMaxChars(1818)).toBe(2000);
  });

  it('caps at 5000', () => {
    expect(recommendedMaxChars(2800)).toBe(3100);
    expect(recommendedMaxChars(4600)).toBe(5000);
    expect(recommendedMaxChars(6000)).toBe(5000);
  });

  it('raises the limit only for an over-limit letter on a multi-question post', () => {
    expect(limitAdjustmentFor(1234, 1000, questions)).toEqual({
      kind: 'adjusted', maxChars: 1400, notice: 'Max characters set to 1400 for this letter. Press Regenerate for a version that fits.',
    });
    expect(limitAdjustmentFor(900, 1000, questions)).toEqual({ kind: 'none' });
    expect(limitAdjustmentFor(1234, 1000, 'Build React apps.')).toEqual({ kind: 'none' });
  });

  it('keeps the old notice when even 5000 is too short', () => {
    expect(limitAdjustmentFor(4900, 1000, questions)).toEqual({ kind: 'adjusted', maxChars: 5000, notice: expect.stringContaining('5000') });
    expect(limitAdjustmentFor(5200, 1000, questions)).toEqual({ kind: 'overCap', notice: OVER_LIMIT_NOTICE });
  });

  it('changes only this draft\'s Max characters', () => {
    const d = WriteDraftSchema.parse({ ...draft, jobForm: { ...draft.jobForm, description: questions }, letterOptions: { ...options, maxChars: 1000 } });
    const next = withAdjustedMaxChars(d, limitAdjustmentFor(1234, 1000, questions));
    expect(next.letterOptions.maxChars).toBe(1400);
    expect({ ...next, letterOptions: { ...next.letterOptions, maxChars: 1000 } }).toEqual(d);
    expect(d.letterOptions.maxChars).toBe(1000);
    expect(withAdjustedMaxChars(d, { kind: 'overCap', notice: OVER_LIMIT_NOTICE })).toBe(d);
  });
});

describe('Ask placeholder safety net', () => {
  it('asks once more when the answer has a [NEEDS:] gap', async () => {
    const { run, complete } = runWith(reply('My rate is [NEEDS: hourly rate].'), reply('I am happy to discuss my rate.'));
    const res = await askQuestion(run, profile, draft, 'What is your hourly rate?', 300);
    expect(complete).toHaveBeenCalledTimes(2);
    expect(complete.mock.calls[1]![1].messages[0]!.content).toContain(ASK_NEEDS_RETRY_NOTE);
    expect(res.text).toBe('I am happy to discuss my rate.');
    expect(res.usage.inputTokens).toBe(2000);
  });

  it('makes no extra call for a clean answer', async () => {
    const { run, complete } = runWith(reply('I am happy to discuss my rate.'));
    await askQuestion(run, profile, draft, 'What is your hourly rate?', 300);
    expect(complete).toHaveBeenCalledTimes(1);
  });
});
