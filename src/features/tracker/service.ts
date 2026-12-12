import { jobDescriptionOf, jobUrlOf, mergeQa, type WriteDraft } from '../capture/draft';
import { nowIso, newId } from '../../shared/utils';
import { APPLIED_VIA, ApplicationSchema, STATUSES, type Application } from '../../storage/schema';

export interface TrackerSaveOptions {
  status?: 'Saved' | 'Applied';
  appliedDate?: string;
  notes?: string;
  appliedVia?: Application['appliedVia'];
  contactEmail?: string;
  companyWebsite?: string;
}

export type ImportantSaveField = 'status' | 'contactEmail' | 'companyWebsite' | 'notes';

export interface ImportantSaveFieldInput {
  status?: string;
  contactEmail?: string;
  companyWebsite?: string;
  notes?: string;
}

/** Which key fields are still missing for a tracker save/update. */
export function missingImportantSaveFields(input: ImportantSaveFieldInput): ImportantSaveField[] {
  const empty = (v: string | undefined) => !String(v ?? '').trim();
  return (['status', 'contactEmail', 'companyWebsite', 'notes'] as const)
    .filter((k) => empty(input[k]));
}

export function makeApplicationFromDraft(draft: WriteDraft, options?: TrackerSaveOptions): Application {
  const now = nowIso();
  const status = options?.status ?? (draft.letterText ? 'Drafting' : 'Saved');
  const appliedDate = status === 'Applied' ? (options?.appliedDate || now.slice(0, 10)) : undefined;
  return ApplicationSchema.parse({
    id: newId(),
    createdAt: now,
    updatedAt: now,
    company: draft.jobForm.company || '(Unknown company)',
    roleTitle: draft.jobForm.roleTitle || '(Unknown role)',
    status,
    jobUrl: jobUrlOf(draft),
    source: detectSource(jobUrlOf(draft)),
    location: draft.jobForm.location,
    workType: draft.jobForm.workType || undefined,
    jobDescription: jobDescriptionOf(draft),
    recruiterName: draft.recruiterForm.name,
    recruiterTitle: draft.recruiterForm.title,
    recruiterProfileUrl: draft.recruiterForm.profileUrl,
    contactEmail: options?.contactEmail ?? '',
    companyProfileUrl: draft.jobForm.companyProfileUrl,
    companyWebsite: options?.companyWebsite ?? draft.jobForm.companyWebsite,
    companySummary: draft.companySummary,
    coverLetter: draft.letterText,
    letterVersions: draft.letterVersions,
    qa: mergeQa([], draft.qa),
    tags: [],
    notes: options?.notes ?? '',
    appliedVia: options?.appliedVia,
    appliedDate,
    activity: [{ at: now, text: 'Created from Write tab' }],
  });
}

function detectSource(url: string): Application['source'] {
  const u = url.toLowerCase();
  if (u.includes('linkedin.com')) return 'LinkedIn';
  if (u.includes('indeed.')) return 'Indeed';
  if (u) return 'Company site';
  return 'Other';
}

export function applyStatus(app: Application, status: Application['status']): Application {
  if (status === app.status) return app;
  const next: Application = {
    ...app,
    status,
    activity: [...app.activity, { at: nowIso(), text: `Status changed: ${app.status} -> ${status}` }],
  };
  if (status === 'Applied' && !next.appliedDate) next.appliedDate = nowIso().slice(0, 10);
  return next;
}

export function dueFollowUps(apps: Application[], today = nowIso().slice(0, 10)): number {
  return apps.filter((a) => a.followUpDate && a.followUpDate <= today && !['Rejected', 'Withdrawn', 'Offer'].includes(a.status)).length;
}

export interface TrackerDashboard {
  weeklyApplied: number;
  statusCounts: Record<Application['status'], number>;
  perDay: { date: string; count: number }[];
  responseBySource: { source: string; total: number; responded: number; rate: number }[];
}

export function dashboard(apps: Application[], today = new Date()): TrackerDashboard {
  const statusCounts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<Application['status'], number>;
  for (const a of apps) statusCounts[a.status] += 1;

  const monday = new Date(today);
  const day = (monday.getDay() + 6) % 7;
  monday.setDate(monday.getDate() - day);
  const dayKey = (d: Date) => d.toISOString().slice(0, 10);
  const keys = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return dayKey(d);
  });
  const perDay = keys.map((k) => ({ date: k, count: 0 }));
  let weeklyApplied = 0;
  for (const a of apps) {
    if (!a.appliedDate) continue;
    const idx = keys.indexOf(a.appliedDate);
    if (idx >= 0 && perDay[idx]) {
      perDay[idx]!.count += 1;
      weeklyApplied += 1;
    }
  }

  const bySource = new Map<string, { total: number; responded: number }>();
  for (const a of apps) {
    const cur = bySource.get(a.source) ?? { total: 0, responded: 0 };
    cur.total += 1;
    if (a.status === 'Interview' || a.status === 'Offer') cur.responded += 1;
    bySource.set(a.source, cur);
  }
  const responseBySource = Array.from(bySource.entries()).map(([source, v]) => ({ source, total: v.total, responded: v.responded, rate: v.total ? v.responded / v.total : 0 }));

  return { weeklyApplied, statusCounts, perDay, responseBySource };
}

const esc = (v: string) => /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;

export function toCsv(apps: Application[]): string {
  const headers = ['id','company','roleTitle','jobDescription','coverLetter','status','jobUrl','source','location','workType','contactEmail','companyWebsite','companyProfileUrl','recruiterProfileUrl','appliedVia','appliedDate','followUpDate','notes','tags'];
  const rows = apps.map((a) => [
    a.id, a.company, a.roleTitle, a.jobDescription, a.coverLetter, a.status, a.jobUrl, a.source, a.location, a.workType ?? '', a.contactEmail, a.companyWebsite,
    a.companyProfileUrl, a.recruiterProfileUrl, a.appliedVia ?? '', a.appliedDate ?? '', a.followUpDate ?? '', a.notes, a.tags.join('|'),
  ]);
  return [headers.join(','), ...rows.map((r) => r.map((v) => esc(String(v ?? ''))).join(','))].join('\n');
}

/** RFC 4180 parsing: quoted fields may contain commas, quotes ("") and line breaks (cover letters do). */
export function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let q = false;
  const text = csv.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      rows.push(row); row = [];
    } else cur += ch;
  }
  row.push(cur);
  rows.push(row);
  return rows.filter((r) => r.some((c) => c.trim()));
}

export function fromCsv(csv: string): Partial<Application>[] {
  const rows = parseCsv(csv);
  if (rows.length < 2) return [];
  const headers = rows[0] ?? [];
  return rows.slice(1).map((cols) => {
    const row: Record<string, string> = {};
    headers.forEach((h, i) => { if (h) row[h] = cols[i] ?? ''; });
    return {
      id: row.id || undefined,
      company: row.company || '',
      roleTitle: row.roleTitle || '',
      jobDescription: row.jobDescription || '',
      coverLetter: row.coverLetter || '',
      status: (STATUSES as readonly string[]).includes(row.status ?? '') ? ((row.status ?? 'Saved') as Application['status']) : 'Saved',
      jobUrl: row.jobUrl || '',
      source: row.source || 'Other',
      location: row.location || '',
      workType: row.workType || undefined,
      contactEmail: row.contactEmail || '',
      companyWebsite: row.companyWebsite || '',
      companyProfileUrl: row.companyProfileUrl || '',
      recruiterProfileUrl: row.recruiterProfileUrl || '',
      appliedVia: (APPLIED_VIA as readonly string[]).includes(row.appliedVia ?? '') ? (row.appliedVia as Application['appliedVia']) : undefined,
      appliedDate: row.appliedDate || undefined,
      followUpDate: row.followUpDate || undefined,
      notes: row.notes || '',
      tags: row.tags ? row.tags.split('|').filter(Boolean) : [],
    } as Partial<Application>;
  });
}
