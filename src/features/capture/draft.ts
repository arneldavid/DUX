import { z } from 'zod';
import { CaptureResultSchema } from './types';
import { LetterVersionSchema, WORK_TYPES } from '../../storage/schema';

/** The Write tab's work in progress, so closing the panel or switching tabs never loses it (spec section 14). */
export const WriteDraftSchema = z.object({
  job: CaptureResultSchema.nullable().default(null),
  jobForm: z
    .object({
      roleTitle: z.string().default(''),
      company: z.string().default(''),
      location: z.string().default(''),
      workType: z.enum([...WORK_TYPES, '']).default(''),
      companyWebsite: z.string().default(''),
      companyProfileUrl: z.string().default(''),
      /**
       * The job description used for the letter: captured text, edited or typed by hand.
       * Undefined only in drafts saved before it existed; read it with jobDescriptionOf().
       */
      description: z.string().optional(),
      /** Job page address. Filled by capture, or typed by hand for jobs found elsewhere. */
      jobUrl: z.string().optional(),
    })
    .prefault({}),
  /** Tracker application this draft was last saved to, so saving again updates it instead of adding a duplicate. */
  savedApplicationId: z.string().default(''),
  recruiter: CaptureResultSchema.nullable().default(null),
  /** A captured LinkedIn company page. */
  companyPage: CaptureResultSchema.nullable().default(null),
  recruiterForm: z
    .object({ name: z.string().default(''), title: z.string().default(''), profileUrl: z.string().default('')     })
    .prefault({}),
  companySummary: z.string().default(''),
  includeCompanySummary: z.boolean().default(true),
  includeSignOff: z.boolean().default(true),
  letterOptions: z
    .object({
      tone: z.enum(['Professional', 'Warm', 'Confident', 'Concise']).default('Professional'),
      length: z.enum(['Short', 'Standard', 'Detailed']).default('Standard'),
      /** "provider:modelId"; empty = the default model from Settings. Older drafts store a plain Claude ID. */
      model: z.string().default(''),
      emphasis: z.string().default(''),
      maxChars: z.number().int().min(0).max(10000).default(1000),
    })
    .prefault({}),
  letterText: z.string().default(''),
  shortMessage: z.string().default(''),
  letterUsage: z
    .object({ inputTokens: z.number().int().min(0), outputTokens: z.number().int().min(0), estimatedCostUsd: z.number().min(0) })
    .nullable()
    .default(null),
  letterVersions: z.array(LetterVersionSchema).default([]),
  /** Card 4 mode: write a cover letter, or ask a question (for example an application-form question). */
  mode: z.enum(['letter', 'ask']).default('letter'),
  askQuestion: z.string().default(''),
  askMaxChars: z.number().int().min(0).max(10000).default(500),
  askAnswer: z.string().default(''),
  askUsage: z
    .object({ inputTokens: z.number().int().min(0), outputTokens: z.number().int().min(0), estimatedCostUsd: z.number().min(0) })
    .nullable()
    .default(null),
  /** Questions answered for this application; merged into the tracker's Q&A on save. */
  qa: z.array(z.object({ question: z.string(), answer: z.string() })).default([]),
});
export type WriteDraft = z.infer<typeof WriteDraftSchema>;

type QA = { question: string; answer: string };
const qaKey = (q: string) => q.trim().toLowerCase().replace(/\s+/g, ' ');

/** Adds or replaces answers by question (case- and spacing-insensitive). Newer answers win; order is kept. */
export function mergeQa(existing: QA[], incoming: QA[]): QA[] {
  const out = existing.filter((x) => x.question.trim() && x.answer.trim()).map((x) => ({ ...x }));
  for (const item of incoming) {
    if (!item.question.trim() || !item.answer.trim()) continue;
    const i = out.findIndex((x) => qaKey(x.question) === qaKey(item.question));
    if (i >= 0) out[i] = { question: item.question.trim(), answer: item.answer.trim() };
    else out.push({ question: item.question.trim(), answer: item.answer.trim() });
  }
  return out;
}

/** Letter results kept in the Write tab's history (generate + revisions). */
export const MAX_LETTER_HISTORY = 5;

export const jobDescriptionOf = (d: WriteDraft): string => d.jobForm.description ?? d.job?.mainText ?? '';
export const jobUrlOf = (d: WriteDraft): string => (d.jobForm.jobUrl ?? d.job?.url ?? '').trim();

/** Adds a letter result to the history, keeping only the newest MAX_LETTER_HISTORY entries. */
export function pushLetterVersion(d: WriteDraft, v: WriteDraft['letterVersions'][number]): WriteDraft['letterVersions'] {
  return [...d.letterVersions, v].slice(-MAX_LETTER_HISTORY);
}


