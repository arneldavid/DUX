import { z } from 'zod';
import { CURRENT_SCHEMA_VERSION } from '../shared/constants';
import { LMSTUDIO_DEFAULT_URL, MAX_MODELS_PER_PROVIDER, REASONING_EFFORTS } from '../shared/providers';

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
  companyProfileUrl: z.string().default(''),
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

/**
 * One model the user added in Settings. Every parameter is optional: null means "don't send it, use the model's default",
 * because models differ in what they accept (see shared/providers.ts).
 */
export const ModelConfigSchema = z.object({
  id: z.string().trim().min(1).max(200),
  label: z.string().trim().max(60).default(''),
  maxTokens: z.number().int().min(16).max(200_000).nullable().default(null),
  temperature: z.number().min(0).max(2).nullable().default(null),
  effort: z.enum(REASONING_EFFORTS).nullable().default(null),
  /** USD per million tokens, used for the cost estimate. */
  inputPrice: z.number().min(0).nullable().default(null),
  outputPrice: z.number().min(0).nullable().default(null),
});
export type ModelConfig = z.infer<typeof ModelConfigSchema>;

const modelList = (defaults: ModelConfig[]) => z.array(ModelConfigSchema).max(MAX_MODELS_PER_PROVIDER).default(defaults);
const starterModel = (id: string, inputPrice: number, outputPrice: number): ModelConfig => ({
  id, label: '', maxTokens: null, temperature: null, effort: null, inputPrice, outputPrice,
});

/** Starter entries keep existing installs working; they are ordinary, editable list items. */
export const AiSettingsSchema = z.object({
  anthropic: z.object({ models: modelList([starterModel('claude-haiku-5-5', 1, 5), starterModel('claude-sonnet-5-5', 3, 15)]) }).prefault({}),
  openai: z.object({ models: modelList([]) }).prefault({}),
  openrouter: z.object({ models: modelList([]) }).prefault({}),
  lmstudio: z.object({ models: modelList([]), baseUrl: z.string().trim().default(LMSTUDIO_DEFAULT_URL) }).prefault({}),
});
export type AiSettings = z.infer<typeof AiSettingsSchema>;

/** Non-secret settings. Keys and tokens live in SecretsSchema, never here. */
export const SettingsSchema = z.object({
  /** A model reference "provider:modelId" (see shared/models.ts). Older plain IDs are read as Claude models. */
  defaultModel: z.string().default('anthropic:claude-haiku-5-5'),
  ai: AiSettingsSchema.prefault({}),
  letterDefaults: z
    .object({
      tone: z.enum(['Professional', 'Warm', 'Confident', 'Concise']).default('Professional'),
      length: z.enum(['Short', 'Standard', 'Detailed']).default('Standard'),
      language: z.string().default('English'),
    })
    .prefault({}),
  writePreferences: z
    .object({
      tone: z.enum(['Professional', 'Warm', 'Confident', 'Concise']).default('Professional'),
      length: z.enum(['Short', 'Standard', 'Detailed']).default('Standard'),
      /** "provider:modelId"; empty = use default model from settings. */
      model: z.string().default(''),
      additionalInstructions: z.string().default(''),
      maxChars: z.number().int().min(200).max(10000).default(1000),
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

/** Preferences that stay in this browser only: not synced to Airtable and not in config export. */
export const LocalPrefsSchema = z.object({
  /** Show a desktop notification when a cover letter or answer is ready. */
  notifyOnResult: z.boolean().default(true),
});
export type LocalPrefs = z.infer<typeof LocalPrefsSchema>;

/** Secrets: chrome.storage.local only, read only by the background worker (spec rule 6). */
export const SecretsSchema = z.object({
  claudeApiKey: z.string().default(''),
  openaiApiKey: z.string().default(''),
  openrouterApiKey: z.string().default(''),
  lmstudioApiKey: z.string().default(''),
  airtableToken: z.string().default(''),
});
export type Secrets = z.infer<typeof SecretsSchema>;

/** Everything is stored inside a versioned envelope so migrations can run safely. */
export const EnvelopeSchema = z.object({ schemaVersion: z.number(), data: z.unknown() });
export type Envelope = { schemaVersion: number; data: unknown };

export { CURRENT_SCHEMA_VERSION };
