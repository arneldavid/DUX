import { fetchWithRetry } from './http';
import { DuxError } from '../shared/errors';
import type { Application, Profile, Settings, Snippet } from '../storage/schema';

type OnCall = () => Promise<void> | void;

interface AirtableAuth {
  token: string;
  baseId: string;
}

interface AirtableTables {
  applicationsTable: string;
  snippetsTable: string;
  configTable: string;
}

type AirtableConfig = AirtableAuth & AirtableTables;

interface AirtableRecord {
  id: string;
  fields: Record<string, unknown>;
}

const APP_FIELDS = [
  'Company', 'Role', 'Status', 'Job URL', 'Source', 'Location', 'Work type', 'Salary',
  'Recruiter', 'Recruiter profile', 'Contact email', 'Company website', 'Company summary', 'Job description',
  'Cover letter', 'Applied via', 'Applied date', 'Follow-up date', 'Notes', 'Q&A', 'Tags', 'Local ID',
] as const;

const SNIPPET_FIELDS = ['Label', 'Value', 'Category', 'Sensitive', 'Order', 'Use count', 'Last used', 'Local ID'] as const;
const CONFIG_FIELDS = ['Key', 'Value', 'Type', 'Updated'] as const;

const chunksOf = <T,>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

/**
 * Airtable status codes (https://airtable.com/developers/web/api/errors): 401 = token not accepted,
 * 403 = token lacks a scope or access to this base, 404 = base or table not found.
 */
export function toError(res: Response, fallback: string): DuxError {
  if (res.status === 401) return new DuxError('invalid_api_key', 'Airtable did not accept the token. Check that you pasted the token (starts with "pat"), not the Base ID.');
  if (res.status === 403) {
    return new DuxError('invalid_api_key', 'The token works but can\'t use this base. In airtable.com/create/tokens, give it the scopes data.records:read, data.records:write and schema.bases:read, and add this base under Access.');
  }
  if (res.status === 404) return new DuxError('bad_request', fallback);
  if (res.status === 429) return new DuxError('rate_limited', 'Airtable rate limit reached. Try again in a moment.');
  return new DuxError('unknown', 'Airtable request failed.');
}

async function requestJson(
  cfg: AirtableAuth,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body: unknown,
  onCall: OnCall,
): Promise<{ res: Response; data: unknown }> {
  await onCall();
  const res = await fetchWithRetry(`https://api.airtable.com/v0/${cfg.baseId}/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${cfg.token}`,
      'content-type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  }, { maxRetries: 2, baseDelayMs: 900 });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { res, data };
}

async function listAllRecords(cfg: AirtableAuth, table: string, onCall: OnCall): Promise<AirtableRecord[]> {
  const rows: AirtableRecord[] = [];
  let offset = '';
  do {
    const query = offset ? `?pageSize=100&offset=${encodeURIComponent(offset)}` : '?pageSize=100';
    const { res, data } = await requestJson(cfg, 'GET', `${encodeURIComponent(table)}${query}`, undefined, onCall);
    if (!res.ok) throw toError(res, `Airtable table "${table}" was not found.`);
    const payload = data as { records?: AirtableRecord[]; offset?: string };
    rows.push(...(payload.records ?? []));
    offset = payload.offset ?? '';
  } while (offset);
  return rows;
}

function appToFields(app: Application): Record<string, unknown> {
  return {
    Company: app.company,
    Role: app.roleTitle,
    Status: app.status,
    'Job URL': app.jobUrl,
    Source: app.source,
    Location: app.location,
    'Work type': app.workType ?? '',
    Salary: app.salaryRange,
    Recruiter: app.recruiterName,
    'Recruiter profile': app.recruiterProfileUrl,
    'Contact email': app.contactEmail,
    'Company website': app.companyWebsite,
    'Company summary': app.companySummary,
    'Job description': app.jobDescription,
    'Cover letter': app.coverLetter,
    'Applied via': app.appliedVia ?? '',
    'Applied date': app.appliedDate ?? '',
    'Follow-up date': app.followUpDate ?? '',
    Notes: app.notes,
    'Q&A': JSON.stringify(app.qa),
    Tags: app.tags.join(', '),
    'Local ID': app.id,
  };
}

function snippetToFields(snippet: Snippet): Record<string, unknown> {
  return {
    Label: snippet.label,
    Value: snippet.value,
    Category: snippet.category,
    Sensitive: snippet.sensitive,
    Order: snippet.order,
    'Use count': snippet.useCount,
    'Last used': snippet.lastUsedAt ?? '',
    'Local ID': snippet.id,
  };
}

function appFromRecord(record: AirtableRecord): Partial<Application> {
  const f = record.fields;
  return {
    id: String(f['Local ID'] ?? crypto.randomUUID()),
    company: String(f.Company ?? ''),
    roleTitle: String(f.Role ?? ''),
    status: String(f.Status ?? 'Saved') as Application['status'],
    jobUrl: String(f['Job URL'] ?? ''),
    source: String(f.Source ?? 'Other') as Application['source'],
    location: String(f.Location ?? ''),
    workType: (f['Work type'] ? String(f['Work type']) : undefined) as Application['workType'],
    salaryRange: String(f.Salary ?? ''),
    recruiterName: String(f.Recruiter ?? ''),
    recruiterProfileUrl: String(f['Recruiter profile'] ?? ''),
    contactEmail: String(f['Contact email'] ?? ''),
    companyWebsite: String(f['Company website'] ?? ''),
    companySummary: String(f['Company summary'] ?? ''),
    jobDescription: String(f['Job description'] ?? ''),
    coverLetter: String(f['Cover letter'] ?? ''),
    appliedVia: (f['Applied via'] ? String(f['Applied via']) : undefined) as Application['appliedVia'],
    appliedDate: f['Applied date'] ? String(f['Applied date']) : undefined,
    followUpDate: f['Follow-up date'] ? String(f['Follow-up date']) : undefined,
    notes: String(f.Notes ?? ''),
    tags: String(f.Tags ?? '').split(',').map((v) => v.trim()).filter(Boolean),
    qa: (() => {
      try { return JSON.parse(String(f['Q&A'] ?? '[]')) as Application['qa']; } catch { return []; }
    })(),
    airtableRecordId: record.id,
    syncState: 'synced' as const,
  };
}

function snippetFromRecord(record: AirtableRecord): Partial<Snippet> {
  const f = record.fields;
  return {
    id: String(f['Local ID'] ?? crypto.randomUUID()),
    label: String(f.Label ?? ''),
    value: String(f.Value ?? ''),
    category: String(f.Category ?? 'Other'),
    sensitive: Boolean(f.Sensitive ?? false),
    order: Number(f.Order ?? 0),
    useCount: Number(f['Use count'] ?? 0),
    lastUsedAt: f['Last used'] ? String(f['Last used']) : undefined,
    pinned: false,
    airtableRecordId: record.id,
    syncState: 'synced' as const,
  };
}

async function upsertBatched(
  cfg: AirtableConfig,
  table: string,
  rows: Array<{ recordId: string | null; fields: Record<string, unknown> }>,
  onCall: OnCall,
): Promise<Array<{ recordId: string; index: number }>> {
  const createdOrUpdated: Array<{ recordId: string; index: number }> = [];
  const withIndex = rows.map((row, index) => ({ ...row, index }));
  const createRows = withIndex.filter((r) => !r.recordId);
  const patchRows = withIndex.filter((r) => !!r.recordId);

  for (const chunk of chunksOf(createRows, 10)) {
    const body = { records: chunk.map((r) => ({ fields: r.fields })), typecast: true };
    const { res, data } = await requestJson(cfg, 'POST', encodeURIComponent(table), body, onCall);
    if (!res.ok) throw toError(res, `Could not write to Airtable table "${table}".`);
    const records = ((data as { records?: AirtableRecord[] }).records ?? []);
    records.forEach((record, i) => createdOrUpdated.push({ recordId: record.id, index: chunk[i]?.index ?? 0 }));
  }

  for (const chunk of chunksOf(patchRows, 10)) {
    const body = { records: chunk.map((r) => ({ id: r.recordId, fields: r.fields })), typecast: true };
    const { res, data } = await requestJson(cfg, 'PATCH', encodeURIComponent(table), body, onCall);
    if (!res.ok) throw toError(res, `Could not update Airtable table "${table}".`);
    const records = ((data as { records?: AirtableRecord[] }).records ?? []);
    records.forEach((record, i) => createdOrUpdated.push({ recordId: record.id, index: chunk[i]?.index ?? 0 }));
  }

  return createdOrUpdated;
}

export async function airtableTestConnection(cfg: AirtableConfig, onCall: OnCall): Promise<{ ok: boolean; missing: string[] }> {
  await onCall();
  const metaRes = await fetchWithRetry(`https://api.airtable.com/v0/meta/bases/${cfg.baseId}/tables`, {
    method: 'GET',
    headers: { authorization: `Bearer ${cfg.token}` },
  }, { maxRetries: 1, baseDelayMs: 900 });
  if (!metaRes.ok) throw toError(metaRes, 'No Airtable base has this Base ID. Copy it from the base URL (the part starting with "app").');
  const meta = await metaRes.json() as { tables?: Array<{ name: string; fields: Array<{ name: string }> }> };

  const tables = new Map((meta.tables ?? []).map((t) => [t.name, new Set(t.fields.map((f) => f.name))]));
  const missing: string[] = [];

  const check = (tableName: string, fields: readonly string[]) => {
    const got = tables.get(tableName);
    if (!got) {
      missing.push(`Missing table: ${tableName}`);
      return;
    }
    for (const f of fields) {
      if (!got.has(f)) missing.push(`Missing field in ${tableName}: ${f}`);
    }
  };

  check(cfg.applicationsTable, APP_FIELDS);
  check(cfg.snippetsTable, SNIPPET_FIELDS);
  check(cfg.configTable, CONFIG_FIELDS);

  return { ok: missing.length === 0, missing };
}

export async function airtableSaveAll(
  cfg: AirtableConfig,
  input: { applications: Application[]; snippets: Snippet[]; profile: Profile; settings: Settings; includeConfig: boolean },
  onCall: OnCall,
): Promise<{ applications: Application[]; snippets: Snippet[]; configSaved: boolean }> {
  const pendingApps = input.applications.filter((a) => a.syncState !== 'synced');
  const pendingSnippets = input.snippets.filter((s) => s.syncState !== 'synced');

  const appWriteResult = await upsertBatched(
    cfg,
    cfg.applicationsTable,
    pendingApps.map((a) => ({ recordId: a.airtableRecordId, fields: appToFields(a) })),
    onCall,
  );
  const snippetWriteResult = await upsertBatched(
    cfg,
    cfg.snippetsTable,
    pendingSnippets.map((s) => ({ recordId: s.airtableRecordId, fields: snippetToFields(s) })),
    onCall,
  );

  const applications = [...input.applications];
  for (const r of appWriteResult) {
    const app = pendingApps[r.index];
    if (!app) continue;
    const i = applications.findIndex((a) => a.id === app.id);
    if (i < 0) continue;
    const current = applications[i];
    if (!current) continue;
    applications[i] = { ...current, airtableRecordId: r.recordId, syncState: 'synced' };
  }

  const snippets = [...input.snippets];
  for (const r of snippetWriteResult) {
    const snippet = pendingSnippets[r.index];
    if (!snippet) continue;
    const i = snippets.findIndex((s) => s.id === snippet.id);
    if (i < 0) continue;
    const current = snippets[i];
    if (!current) continue;
    snippets[i] = { ...current, airtableRecordId: r.recordId, syncState: 'synced' };
  }

  if (input.includeConfig) {
    const current = await listAllRecords(cfg, cfg.configTable, onCall);
    const byKey = new Map(current.map((r) => [String(r.fields.Key ?? ''), r.id]));
    const configRows: Array<{ key: string; value: string; type: 'text' | 'json' }> = [
      { key: 'resume_text', value: input.profile.resumeText, type: 'text' },
      { key: 'about_me_text', value: input.profile.aboutMeText, type: 'text' },
      { key: 'style_samples', value: JSON.stringify(input.profile.styleSamples), type: 'json' },
      { key: 'banned_phrases', value: JSON.stringify(input.profile.bannedPhrases), type: 'json' },
      { key: 'letter_defaults', value: JSON.stringify(input.settings.letterDefaults), type: 'json' },
      { key: 'autofill', value: JSON.stringify(input.settings.autofill), type: 'json' },
      // Model lists, parameters and prices only; API keys never leave this browser (spec section 10).
      { key: 'models', value: JSON.stringify({ defaultModel: input.settings.defaultModel, ai: input.settings.ai }), type: 'json' },
    ];
    await upsertBatched(
      cfg,
      cfg.configTable,
      configRows.map((r) => ({
        recordId: byKey.get(r.key) ?? null,
        fields: {
          Key: r.key,
          Value: r.value,
          Type: r.type,
          Updated: new Date().toISOString(),
        },
      })),
      onCall,
    );
  }

  return { applications, snippets, configSaved: input.includeConfig };
}

export async function airtableReloadAll(
  cfg: AirtableConfig,
  onCall: OnCall,
): Promise<{ applications: Partial<Application>[]; snippets: Partial<Snippet>[]; configRows: AirtableRecord[] }> {
  const [appsRows, snippetsRows, configRows] = await Promise.all([
    listAllRecords(cfg, cfg.applicationsTable, onCall),
    listAllRecords(cfg, cfg.snippetsTable, onCall),
    listAllRecords(cfg, cfg.configTable, onCall),
  ]);
  return {
    applications: appsRows.map(appFromRecord),
    snippets: snippetsRows.map(snippetFromRecord),
    configRows,
  };
}

