import { fetchWithRetry } from './http';
import { DuxError } from '../shared/errors';
import {
  APPLIED_VIA, ApplicationSchema, SOURCES, STATUSES, SnippetSchema, WORK_TYPES,
  type Application, type Profile, type Settings, type Snippet,
} from '../storage/schema';

export type OnCall = () => Promise<void> | void;

interface AirtableAuth {
  token: string;
  baseId: string;
}

interface AirtableTables {
  applicationsTable: string;
  snippetsTable: string;
  configTable: string;
}

export type AirtableConfig = AirtableAuth & AirtableTables;

export interface AirtableRecord {
  id: string;
  fields: Record<string, unknown>;
}

const APP_FIELDS = [
  'Company', 'Role', 'Status', 'Job URL', 'Source', 'Location', 'Work type', 'Salary',
  'Recruiter', 'Recruiter profile', 'Contact email', 'Company profile', 'Company website', 'Company summary', 'Job description',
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
function errorDetail(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const err = (data as { error?: unknown }).error;
  if (!err || typeof err !== 'object') return '';
  const message = String((err as { message?: unknown }).message ?? '').trim();
  return message;
}

export function toError(res: Response, fallback: string, data?: unknown): DuxError {
  const detail = errorDetail(data);
  if (res.status === 401) return new DuxError('invalid_api_key', 'Airtable did not accept the token. Check that you pasted the token (starts with "pat"), not the Base ID.');
  if (res.status === 403) {
    return new DuxError('invalid_api_key', 'The token works but can\'t use this base. In airtable.com/create/tokens, give it the scopes data.records:read, data.records:write and schema.bases:read, and add this base under Access.');
  }
  if (res.status === 404) return new DuxError('bad_request', fallback);
  if (res.status === 422) {
    const msg = detail || fallback;
    if (/unknown field name/i.test(msg)) {
      return new DuxError('bad_request', `${msg} Add the missing field in Airtable, then sync again.`);
    }
    return new DuxError('bad_request', msg);
  }
  if (res.status === 429) return new DuxError('rate_limited', 'Airtable rate limit reached. Try again in a moment.');
  return new DuxError('unknown', detail ? `Airtable request failed: ${detail}` : 'Airtable request failed.');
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

export async function listAllRecords(cfg: AirtableAuth, table: string, onCall: OnCall): Promise<AirtableRecord[]> {
  const rows: AirtableRecord[] = [];
  let offset = '';
  do {
    const query = offset ? `?pageSize=100&offset=${encodeURIComponent(offset)}` : '?pageSize=100';
    const { res, data } = await requestJson(cfg, 'GET', `${encodeURIComponent(table)}${query}`, undefined, onCall);
    if (!res.ok) throw toError(res, `Airtable table "${table}" was not found.`, data);
    const payload = data as { records?: AirtableRecord[]; offset?: string };
    rows.push(...(payload.records ?? []));
    offset = payload.offset ?? '';
  } while (offset);
  return rows;
}

export function appToFields(app: Application): Record<string, unknown> {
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
    'Company profile': app.companyProfileUrl,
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

export function snippetToFields(snippet: Snippet): Record<string, unknown> {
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

/* ---------- Reading rows typed or edited in Airtable ---------- */

const text = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map(text).filter(Boolean).join(', ');
  if (typeof v === 'object') return String((v as { name?: unknown }).name ?? '');
  return String(v);
};

/** Matches a cell to one of DUX's fixed options, ignoring case and spacing ("applied " → "Applied"). */
function pick<T extends string>(options: readonly T[], v: unknown, fallback: T): T;
function pick<T extends string>(options: readonly T[], v: unknown, fallback: undefined): T | undefined;
function pick<T extends string>(options: readonly T[], v: unknown, fallback: T | undefined): T | undefined {
  const key = text(v).toLowerCase().replace(/[\s_-]+/g, '');
  if (!key) return fallback;
  return options.find((o) => o.toLowerCase().replace(/[\s_-]+/g, '') === key) ?? fallback;
}

/** Airtable dates come as "2026-12-01" or a full timestamp; DUX stores YYYY-MM-DD. */
const dateOnly = (v: unknown): string | undefined => {
  const s = text(v).trim();
  if (!s) return undefined;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
};

const tagsOf = (v: unknown): string[] =>
  (Array.isArray(v) ? v.map((x) => text(x)) : text(v).split(',')).map((x) => x.trim()).filter(Boolean);

/** Rows created in Airtable have no Local ID; their record ID is stable, so it becomes the local ID. */
const localIdOf = (r: AirtableRecord): string => text(r.fields['Local ID']).trim() || r.id;

/** A complete, valid Application from an Airtable row, or null when the row is empty. */
export function appFromRecord(record: AirtableRecord, now = new Date().toISOString()): Application | null {
  const f = record.fields;
  const company = text(f.Company).trim();
  const roleTitle = text(f.Role).trim();
  if (!company && !roleTitle) return null;
  const parsed = ApplicationSchema.safeParse({
    id: localIdOf(record),
    createdAt: now,
    updatedAt: now,
    company: company || '(Unknown company)',
    roleTitle: roleTitle || '(Unknown role)',
    status: pick(STATUSES, f.Status, 'Saved'),
    jobUrl: text(f['Job URL']),
    source: pick(SOURCES, f.Source, 'Other'),
    location: text(f.Location),
    workType: pick(WORK_TYPES, f['Work type'], undefined),
    salaryRange: text(f.Salary),
    jobDescription: text(f['Job description']),
    recruiterName: text(f.Recruiter),
    recruiterProfileUrl: text(f['Recruiter profile']),
    contactEmail: text(f['Contact email']),
    companyProfileUrl: text(f['Company profile']),
    companyWebsite: text(f['Company website']),
    companySummary: text(f['Company summary']),
    coverLetter: text(f['Cover letter']),
    appliedVia: pick(APPLIED_VIA, f['Applied via'], undefined),
    appliedDate: dateOnly(f['Applied date']),
    followUpDate: dateOnly(f['Follow-up date']),
    notes: text(f.Notes),
    tags: tagsOf(f.Tags),
    qa: (() => {
      try {
        const v = JSON.parse(text(f['Q&A']) || '[]') as unknown;
        return Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && 'question' in x && 'answer' in x) : [];
      } catch {
        return [];
      }
    })(),
    activity: [],
    airtableRecordId: record.id,
    syncState: 'synced',
  });
  return parsed.success ? parsed.data : null;
}

/** A complete, valid Snippet from an Airtable row, or null when the row has no label. */
export function snippetFromRecord(record: AirtableRecord, now = new Date().toISOString()): Snippet | null {
  const f = record.fields;
  const label = text(f.Label).trim();
  if (!label) return null;
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const parsed = SnippetSchema.safeParse({
    id: localIdOf(record),
    createdAt: now,
    updatedAt: now,
    label,
    value: typeof f.Value === 'string' ? f.Value : text(f.Value),
    category: text(f.Category).trim() || 'Other',
    sensitive: f.Sensitive === true || /^(true|yes|1|checked)$/i.test(text(f.Sensitive)),
    order: n(f.Order),
    useCount: Math.max(0, Math.round(n(f['Use count']))),
    lastUsedAt: text(f['Last used']).trim() || undefined,
    airtableRecordId: record.id,
    syncState: 'synced',
  });
  return parsed.success ? parsed.data : null;
}

export async function upsertBatched(
  cfg: AirtableAuth,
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
    if (!res.ok) throw toError(res, `Could not write to Airtable table "${table}".`, data);
    const records = ((data as { records?: AirtableRecord[] }).records ?? []);
    records.forEach((record, i) => createdOrUpdated.push({ recordId: record.id, index: chunk[i]?.index ?? 0 }));
  }

  for (const chunk of chunksOf(patchRows, 10)) {
    const body = { records: chunk.map((r) => ({ id: r.recordId, fields: r.fields })), typecast: true };
    const { res, data } = await requestJson(cfg, 'PATCH', encodeURIComponent(table), body, onCall);
    if (!res.ok) throw toError(res, `Could not update Airtable table "${table}".`, data);
    const records = ((data as { records?: AirtableRecord[] }).records ?? []);
    records.forEach((record, i) => createdOrUpdated.push({ recordId: record.id, index: chunk[i]?.index ?? 0 }));
  }

  return createdOrUpdated;
}

/**
 * Deletes records, 10 per call.
 * Docs: https://airtable.com/developers/web/api/delete-multiple-records (DELETE with records[]=recXXX query params).
 * Records that are already gone (404) count as deleted.
 */
export async function deleteBatched(cfg: AirtableAuth, table: string, recordIds: string[], onCall: OnCall): Promise<string[]> {
  const done: string[] = [];
  for (const chunk of chunksOf(recordIds, 10)) {
    const query = chunk.map((id) => `records[]=${encodeURIComponent(id)}`).join('&');
    const { res, data } = await requestJson(cfg, 'DELETE', `${encodeURIComponent(table)}?${query}`, undefined, onCall);
    if (res.ok || res.status === 404) done.push(...chunk);
    else throw toError(res, `Could not delete from Airtable table "${table}".`, data);
  }
  return done;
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
