import { z } from 'zod';
import { CaptureResultSchema } from './types';
import { WORK_TYPES } from '../../storage/schema';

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
    })
    .prefault({}),
  recruiter: CaptureResultSchema.nullable().default(null),
  /** A captured LinkedIn company page. */
  companyPage: CaptureResultSchema.nullable().default(null),
  recruiterForm: z
    .object({ name: z.string().default(''), title: z.string().default(''), profileUrl: z.string().default('') })
    .prefault({}),
});
export type WriteDraft = z.infer<typeof WriteDraftSchema>;

