import { z } from 'zod';
import { CURRENT_SCHEMA_VERSION, DEFAULT_MODEL } from '../shared/constants';

const iso = z.string();
const base = { id: z.string(), createdAt: iso, updatedAt: iso };

export const STATUSES = [
  'Saved', 'Drafting', 'Applied', 'Followed up', 'Interview', 'Offer', 'Rejected', 'Withdrawn', 'No response',
] as const;
export const SOURCES = ['LinkedIn', 'Company site', 'Indeed', 'Referral', 'Other'] as const;
export const WORK_TYPES = ['Remote', 'Hybrid', 'On-site'] as const;
export const APPLIED_VIA = ['Email', 'Company portal', 'LinkedIn Easy Apply', 'Referral', 'Other'] as const;
export const SNIPPET_CATEGORIES = ['Contact', 'Links', 'Address', 'Answers', 'Other'] as const;

export const LetterVersionSchema = z.object({
  text: z.string(),
  model: z.string(),
  createdAt: iso,
  settings: z.record(z.string(), z.unknown()).default({}),
});

export const ApplicationSchema = z.object({
  ...base,
  company: z.string().min(1),
  roleTitle: z.string().min(1),
  status: z.enum(STATUSES).default('Saved'),
  jobUrl: z.string().default(''),
  source: z.enum(SOURCES).default('Other'),
  location: z.string().default(''),
  workType: z.enum(WORK_TYPES).optional(),
  salaryRange: z.string().default(''),
  jobDescription: z.string().default(''),
  recruiterName: z.string().default(''),
  recruiterTitle: z.string().default(''),
  recruiterProfileUrl: z.string().default(''),
  contactEmail: z.string().default(''),
  companyWebsite: z.string().default(''),
  companySummary: z.string().default(''),
  coverLetter: z.string().default(''),
  letterVersions: z.array(LetterVersionSchema).default([]),
  qa: z.array(z.object({ question: z.string(), answer: z.string() })).default([]),
  appliedVia: z.enum(APPLIED_VIA).optional(),
  appliedDate: z.string().optional(),
  followUpDate: z.string().optional(),
  notes: z.string().default(''),
  tags: z.array(z.string()).default([]),
  activity: z.array(z.object({ at: iso, text: z.string() })).default([]),
  airtableRecordId: z.string().nullable().default(null),
  syncState: z.enum(['local-only', 'synced', 'pending', 'error']).default('local-only'),
});
export type Application = z.infer<typeof ApplicationSchema>;

export const SnippetSchema = z.object({
  ...base,
  label: z.string().min(1),
  icon: z.string().default('🔖'),
  value: z.string(),
  category: z.string().min(1).default('Other'),
  sensitive: z.boolean().default(false),
  pinned: z.boolean().default(false),
  order: z.number().default(0),
  useCount: z.number().default(0),
  lastUsedAt: iso.optional(),
  airtableRecordId: z.string().nullable().default(null),
  syncState: z.enum(['local-only', 'synced', 'pending', 'error']).default('local-only'),
});
export type Snippet = z.infer<typeof SnippetSchema>;

export const ProfileSchema = z.object({
  resumeText: z.string().default(''),
  aboutMeText: z.string().default(''),
  fullName: z.string().default(''),
  signOff: z.string().default('Kind regards'),
  // Contact details stay local and are never sent to Claude (spec section 8).
  phone: z.string().default(''),
  email: z.string().default(''),
  address: z.string().default(''),
  targetRoles: z.array(z.string()).default([]),
  dealBreakers: z.array(z.string()).default([]),
  styleSamples: z.array(z.string()).max(3).default([]),
  bannedPhrases: z.array(z.string()).default([]),
});
export type Profile = z.infer<typeof ProfileSchema>;

/** Non-secret settings. Keys and tokens live in SecretsSchema, never here. */
export const SettingsSchema = z.object({
  defaultModel: z.string().default(DEFAULT_MODEL),
  effort: z.enum(['low', 'medium', 'high']).default('low'),
  letterDefaults: z
    .object({
      tone: z.enum(['Professional', 'Warm', 'Confident', 'Concise']).default('Professional'),
      length: z.enum(['Short', 'Standard', 'Detailed']).default('Standard'),
      language: z.string().default('English'),
    })
    .prefault({}),
  airtable: z
    .object({
      enabled: z.boolean().default(false),
      baseId: z.string().default(''),
      applicationsTable: z.string().default('Applications'),
      snippetsTable: z.string().default('Snippets'),
      configTable: z.string().default('Config'),
    })
    .prefault({}),
  autofill: z
    .object({
      enabled: z.boolean().default(false),
      mode: z.enum(['icon', 'shortcut', 'off']).default('icon'),
      allowedSites: z.array(z.string()).default([]),
      blockedSites: z.array(z.string()).default(['linkedin.com']), // spec rule 1
      customCategories: z.array(z.string()).default([]),
      popupCategories: z.array(z.string()).default([]),
      popupSnippetIds: z.array(z.string()).default([]),
    })
    .prefault({}),
  theme: z.enum(['system', 'light', 'dark']).default('system'),
  compact: z.boolean().default(false),
  weeklyGoal: z.number().int().min(0).default(10),
});
export type Settings = z.infer<typeof SettingsSchema>;

/** Secrets: chrome.storage.local only, read only by the background worker (spec rule 6). */
export const SecretsSchema = z.object({
  claudeApiKey: z.string().default(''),
  airtableToken: z.string().default(''),
});
export type Secrets = z.infer<typeof SecretsSchema>;

/** Everything is stored inside a versioned envelope so migrations can run safely. */
export const EnvelopeSchema = z.object({ schemaVersion: z.number(), data: z.unknown() });
export type Envelope = { schemaVersion: number; data: unknown };

export { CURRENT_SCHEMA_VERSION };
