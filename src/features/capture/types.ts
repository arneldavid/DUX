import { z } from 'zod';
import { WORK_TYPES } from '../../storage/schema';

export const PAGE_TYPES = ['linkedin-job', 'linkedin-profile', 'linkedin-company', 'linkedin-other', 'generic', 'unsupported'] as const;
export type PageType = (typeof PAGE_TYPES)[number];

/** What the user asked to capture. */
export type CaptureKind = 'job' | 'recruiter' | 'company';

/** Where a captured value came from, shown in the preview so broken selectors are easy to spot (spec section 7). */
export const FIELD_SOURCES = ['selector', 'layout', 'structured', 'fallback', 'ai', 'none'] as const;
export type FieldSource = (typeof FIELD_SOURCES)[number];

export const CapturedFieldSchema = z.object({ value: z.string(), source: z.enum(FIELD_SOURCES) });
export type CapturedField = z.infer<typeof CapturedFieldSchema>;

export const CaptureResultSchema = z.object({
  pageType: z.enum(PAGE_TYPES),
  adapterId: z.string(),
  url: z.string(),
  pageTitle: z.string(),
  mainText: z.string(),
  mainTextSource: z.enum(['selector', 'layout', 'structured', 'fallback']),
  truncated: z.boolean(),
  links: z.array(z.object({ href: z.string(), text: z.string() })).max(100),
  /** Adapter-specific fields: roleTitle, company, location, workType, name, headline, ... */
  fields: z.record(z.string(), CapturedFieldSchema),
  closed: z.boolean(),
  warnings: z.array(z.string()),
});
export type CaptureResult = z.infer<typeof CaptureResultSchema>;

/** What the injected script stores for the background to read back. */
export type ScriptOutput = { ok: true; result: unknown } | { ok: false; error: string };

export { WORK_TYPES };



