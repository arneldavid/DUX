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
    })
    .prefault({}),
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
      maxChars: z.number().int().min(0).max(10000).default(800),
    })
    .prefault({}),
  letterText: z.string().default(''),
  shortMessage: z.string().default(''),
  letterUsage: z
    .object({ inputTokens: z.number().int().min(0), outputTokens: z.number().int().min(0), estimatedCostUsd: z.number().min(0) })
    .nullable()
    .default(null),
  letterVersions: z.array(LetterVersionSchema).default([]),
});
export type WriteDraft = z.infer<typeof WriteDraftSchema>;


