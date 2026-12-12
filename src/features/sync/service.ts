import {
  appFromRecord, appToFields, deleteBatched, listAllRecords, snippetFromRecord, snippetToFields, upsertBatched,
  type AirtableConfig, type AirtableRecord, type OnCall,
} from '../../services/airtable';
import { DuxError } from '../../shared/errors';
import { newId } from '../../shared/utils';
import { AiSettingsSchema, ProfileSchema, SettingsSchema, type Application, type Profile, type Settings, type Snippet } from '../../storage/schema';
import { mergeRecords } from './merge';

/**
 * Two-way Airtable sync (spec section 10, extended so Airtable edits show up in DUX; see docs/DECISIONS.md).
 * One sync = download all three tables (about 1 call per 100 rows), merge, then upload only what changed in DUX:
 * new/edited records (10 per call) and records deleted in DUX (10 per call).
 */
export interface SyncInput {
  applications: Application[];
  snippets: Snippet[];
  profile: Profile;
  settings: Settings;
  /** Airtable record IDs of records deleted in DUX since the last sync. */
  deletedApplications: string[];
  deletedSnippets: string[];
  /** Profile/settings were edited in DUX since the last sync. */
  configDirty: boolean;
  /** "Reload from Airtable": replace local data with Airtable's, dropping unsaved local changes. */
  preferRemote: boolean;
  /** No sync has run in this browser yet: Airtable's profile/settings win, DUX only fills in what's missing. */
  firstSync: boolean;
}

export interface SyncResult {
  applications: Application[];
  snippets: Snippet[];
  /** Only the fields that came from Airtable's Config table (undefined when nothing should change). */
  profilePatch?: Partial<Profile>;
  settingsPatch?: Partial<Settings>;
  stats: { downloaded: number; added: number; updated: number; removed: number; uploaded: number; deleted: number };
}

/** Keeps DUX-only fields (activity log, letter versions, created date, icon, pin) when Airtable's version wins. */
const combineApp = (l: Application, r: Application): Application => ({
  ...r,
  id: l.id,
  createdAt: l.createdAt,
  updatedAt: l.updatedAt,
  letterVersions: l.letterVersions,
  recruiterTitle: l.recruiterTitle,
  activity: l.activity,
});
const combineSnippet = (l: Snippet, r: Snippet): Snippet => ({
  ...r,
  id: l.id,
  createdAt: l.createdAt,
  updatedAt: l.updatedAt,
  icon: l.icon,
  pinned: l.pinned,
});

const json = <T>(row: AirtableRecord | undefined, fallback: T): T => {
  if (!row) return fallback;
  try {
    return JSON.parse(String(row.fields.Value ?? '')) as T;
  } catch {
    return fallback;
  }
};

/** Reads profile and settings from Config rows that exist (missing rows leave the local value alone). */
export function configFromRows(rows: AirtableRecord[], current: Settings): { profile: Partial<Profile>; settings: Partial<Settings> } {
  // Empty cells count as missing, so an empty Airtable row never wipes local text.
  const byKey = new Map(rows.filter((r) => String(r.fields.Value ?? '').trim()).map((r) => [String(r.fields.Key ?? '').trim(), r]));
  const has = (k: string) => byKey.has(k);
  const profile: Partial<Profile> = {};
  if (has('resume_text')) profile.resumeText = String(byKey.get('resume_text')!.fields.Value ?? '');
  if (has('about_me_text')) profile.aboutMeText = String(byKey.get('about_me_text')!.fields.Value ?? '');
  const samples = json<unknown>(byKey.get('style_samples'), undefined);
  if (Array.isArray(samples)) profile.styleSamples = samples.map(String).slice(0, 3);
  const banned = json<unknown>(byKey.get('banned_phrases'), undefined);
  if (Array.isArray(banned)) profile.bannedPhrases = banned.map(String);

  const settings: Partial<Settings> = {};
  const letterDefaults = json<Settings['letterDefaults'] | undefined>(byKey.get('letter_defaults'), undefined);
  if (letterDefaults && typeof letterDefaults === 'object') settings.letterDefaults = { ...current.letterDefaults, ...letterDefaults };
  const autofill = json<Settings['autofill'] | undefined>(byKey.get('autofill'), undefined);
  if (autofill && typeof autofill === 'object') settings.autofill = { ...current.autofill, ...autofill };
  const models = json<{ defaultModel?: string; ai?: unknown }>(byKey.get('models'), {});
  // Older rows have no "ai" block; an invalid one is ignored so the local model lists stay intact.
  const ai = AiSettingsSchema.safeParse(models.ai);
  if (models.ai && ai.success) settings.ai = ai.data;
  if (typeof models.defaultModel === 'string' && models.defaultModel) settings.defaultModel = models.defaultModel;
  return { profile, settings };
}

export function configToRows(profile: Profile, settings: Settings): Array<{ key: string; value: string; type: 'text' | 'json' }> {
  return [
    { key: 'resume_text', value: profile.resumeText, type: 'text' },
    { key: 'about_me_text', value: profile.aboutMeText, type: 'text' },
    { key: 'style_samples', value: JSON.stringify(profile.styleSamples), type: 'json' },
    { key: 'banned_phrases', value: JSON.stringify(profile.bannedPhrases), type: 'json' },
    { key: 'letter_defaults', value: JSON.stringify(settings.letterDefaults), type: 'json' },
    { key: 'autofill', value: JSON.stringify(settings.autofill), type: 'json' },
    // Model lists, parameters and prices only; API keys never leave this browser (spec section 10).
    { key: 'models', value: JSON.stringify({ defaultModel: settings.defaultModel, ai: settings.ai }), type: 'json' },
  ];
}

export async function syncWithAirtable(cfg: AirtableConfig, input: SyncInput, onCall: OnCall): Promise<SyncResult> {
  const now = new Date().toISOString();
  const [appRows, snippetRows, configRows] = await Promise.all([
    listAllRecords(cfg, cfg.applicationsTable, onCall),
    listAllRecords(cfg, cfg.snippetsTable, onCall),
    listAllRecords(cfg, cfg.configTable, onCall),
  ]);
  const read = <T>(rows: AirtableRecord[], parse: (r: AirtableRecord, now: string) => T | null) => {
    const records: T[] = [];
    const unreadable = new Set<string>();
    for (const row of rows) {
      const record = parse(row, now);
      if (record) records.push(record);
      else unreadable.add(row.id);
    }
    return { records, unreadable };
  };
  const remoteApps = read(appRows, appFromRecord);
  const remoteSnippets = read(snippetRows, snippetFromRecord);
  // Most rows unreadable usually means renamed columns; syncing then would hide or duplicate data, so stop.
  const looksBroken = (rows: AirtableRecord[], unreadable: Set<string>) => rows.length >= 3 && unreadable.size > rows.length / 2;
  if (looksBroken(appRows, remoteApps.unreadable) || looksBroken(snippetRows, remoteSnippets.unreadable)) {
    throw new DuxError('bad_request', 'Most Airtable rows could not be read. Check that the column names match (Settings → Airtable → Test connection), then sync again.');
  }

  const apps = mergeRecords(input.applications, remoteApps.records, {
    preferRemote: input.preferRemote,
    deletedRecordIds: new Set(input.deletedApplications),
    unreadableRecordIds: remoteApps.unreadable,
    combine: combineApp,
    newId,
  });
  const snips = mergeRecords(input.snippets, remoteSnippets.records, {
    preferRemote: input.preferRemote,
    deletedRecordIds: new Set(input.deletedSnippets),
    unreadableRecordIds: remoteSnippets.unreadable,
    combine: combineSnippet,
    newId,
  });

  // Upload what changed in DUX.
  let uploaded = 0;
  const pendingApps = apps.records.filter((a) => a.syncState !== 'synced');
  const appWrites = await upsertBatched(cfg, cfg.applicationsTable, pendingApps.map((a) => ({ recordId: a.airtableRecordId, fields: appToFields(a) })), onCall);
  for (const w of appWrites) {
    const a = pendingApps[w.index];
    if (a) { a.airtableRecordId = w.recordId; a.syncState = 'synced'; uploaded += 1; }
  }
  const pendingSnips = snips.records.filter((s) => s.syncState !== 'synced');
  const snipWrites = await upsertBatched(cfg, cfg.snippetsTable, pendingSnips.map((s) => ({ recordId: s.airtableRecordId, fields: snippetToFields(s) })), onCall);
  for (const w of snipWrites) {
    const s = pendingSnips[w.index];
    if (s) { s.airtableRecordId = w.recordId; s.syncState = 'synced'; uploaded += 1; }
  }

  // Remove from Airtable what was deleted in DUX (skipped on Reload, which brings those records back instead).
  let deleted = 0;
  if (!input.preferRemote) {
    const stillThere = (ids: string[], rows: AirtableRecord[]) => ids.filter((id) => rows.some((r) => r.id === id));
    deleted += (await deleteBatched(cfg, cfg.applicationsTable, stillThere(input.deletedApplications, appRows), onCall)).length;
    deleted += (await deleteBatched(cfg, cfg.snippetsTable, stillThere(input.deletedSnippets, snippetRows), onCall)).length;
  }

  // Config: local edits win and are uploaded; otherwise Airtable's values are applied.
  let profilePatch: Partial<Profile> | undefined;
  let settingsPatch: Partial<Settings> | undefined;
  const rowIdByKey = new Map(configRows.map((r) => [String(r.fields.Key ?? '').trim(), r.id]));
  const filledKeys = new Set(configRows.filter((r) => String(r.fields.Value ?? '').trim()).map((r) => String(r.fields.Key ?? '').trim()));
  const uploadConfig = async (rows: ReturnType<typeof configToRows>) => {
    if (!rows.length) return;
    await upsertBatched(
      cfg,
      cfg.configTable,
      rows.map((r) => ({ recordId: rowIdByKey.get(r.key) ?? null, fields: { Key: r.key, Value: r.value, Type: r.type, Updated: now } })),
      onCall,
    );
  };
  if (input.configDirty && !input.preferRemote && !input.firstSync) {
    await uploadConfig(configToRows(input.profile, input.settings));
  } else if (input.firstSync && !input.preferRemote) {
    // First sync in this browser: whatever was filled in here is kept (and uploaded); Airtable fills in the rest.
    const defaults = new Map(configToRows(ProfileSchema.parse({}), SettingsSchema.parse({})).map((r) => [r.key, r.value]));
    const localFilled = new Set(configToRows(input.profile, input.settings).filter((r) => r.value !== defaults.get(r.key)).map((r) => r.key));
    const fromRemote = configFromRows(configRows.filter((r) => !localFilled.has(String(r.fields.Key ?? '').trim())), input.settings);
    profilePatch = fromRemote.profile;
    settingsPatch = fromRemote.settings;
    await uploadConfig(configToRows(input.profile, input.settings).filter((r) => localFilled.has(r.key) || !filledKeys.has(r.key)));
  } else {
    // Reload, or nothing edited locally: Airtable's profile/settings are applied.
    const fromRemote = configFromRows(configRows, input.settings);
    profilePatch = fromRemote.profile;
    settingsPatch = fromRemote.settings;
  }

  return {
    applications: apps.records,
    snippets: snips.records,
    profilePatch,
    settingsPatch,
    stats: {
      downloaded: appRows.length + snippetRows.length,
      added: apps.added + snips.added,
      updated: apps.updated + snips.updated,
      removed: apps.removed + snips.removed,
      uploaded,
      deleted,
    },
  };
}
