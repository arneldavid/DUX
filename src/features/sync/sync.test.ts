import { describe, expect, it, vi } from 'vitest';
import { appFromRecord, snippetFromRecord } from '../../services/airtable';
import { ApplicationSchema, SettingsSchema, type Application } from '../../storage/schema';
import { mergeRecords, reconcile } from './merge';
import { configFromRows, syncWithAirtable } from './service';

const now = '2026-12-12T00:00:00.000Z';
const app = (over: Partial<Application>): Application =>
  ApplicationSchema.parse({ id: 'a', createdAt: now, updatedAt: now, company: 'Acme', roleTitle: 'Dev', ...over });
const opts = { preferRemote: false, deletedRecordIds: new Set<string>(), combine: (l: Application, r: Application) => ({ ...r, id: l.id }), newId: () => 'new-id' };

describe('reading rows typed in Airtable', () => {
  it('builds a valid application from a hand-made row (no Local ID, loose values)', () => {
    const a = appFromRecord({ id: 'recX', fields: { Company: 'Beta ', Role: 'QA', Status: 'interview', Source: 'linkedin', 'Company profile': 'https://linkedin.com/company/beta', 'Applied date': '2026-11-02T00:00:00.000Z', Tags: ['remote', 'eu'] } }, now)!;
    expect(a).toMatchObject({ id: 'recX', company: 'Beta', status: 'Interview', source: 'LinkedIn', companyProfileUrl: 'https://linkedin.com/company/beta', appliedDate: '2026-11-02', tags: ['remote', 'eu'], airtableRecordId: 'recX', syncState: 'synced' });
  });

  it('keeps unknown select values safe instead of dropping the row', () => {
    const a = appFromRecord({ id: 'r', fields: { Company: 'C', Status: 'Ghosted', 'Work type': 'Anywhere' } }, now)!;
    expect(a.status).toBe('Saved');
    expect(a.workType).toBeUndefined();
    expect(a.roleTitle).toBe('(Unknown role)');
  });

  it('skips empty rows', () => {
    expect(appFromRecord({ id: 'r', fields: {} }, now)).toBeNull();
    expect(snippetFromRecord({ id: 'r', fields: { Value: 'x' } }, now)).toBeNull();
  });

  it('reads snippets with checkbox and number cells', () => {
    expect(snippetFromRecord({ id: 'r', fields: { Label: 'Email', Value: 'a@b.c', Sensitive: true, Order: 3 } }, now))
      .toMatchObject({ id: 'r', label: 'Email', sensitive: true, order: 3, category: 'Other' });
  });
});

describe('merge', () => {
  it('adds rows that exist only in Airtable', () => {
    const r = mergeRecords([], [app({ id: 'recA', airtableRecordId: 'recA', syncState: 'synced' })], opts);
    expect(r.records.map((x) => x.id)).toEqual(['recA']);
    expect(r.added).toBe(1);
  });

  it('takes Airtable edits for records without local changes', () => {
    const local = app({ id: 'a', airtableRecordId: 'rec1', syncState: 'synced', notes: 'old' });
    const remote = app({ id: 'a', airtableRecordId: 'rec1', syncState: 'synced', notes: 'edited in Airtable' });
    const r = mergeRecords([local], [remote], opts);
    expect(r.records[0]!.notes).toBe('edited in Airtable');
    expect(r.updated).toBe(1);
  });

  it('keeps unsent local edits over Airtable', () => {
    const local = app({ id: 'a', airtableRecordId: 'rec1', syncState: 'pending', notes: 'mine' });
    const remote = app({ id: 'a', airtableRecordId: 'rec1', syncState: 'synced', notes: 'theirs' });
    expect(mergeRecords([local], [remote], opts).records[0]!.notes).toBe('mine');
  });

  it('removes synced records deleted in Airtable, but keeps ones with unsent edits', () => {
    const gone = app({ id: 'a', airtableRecordId: 'rec1', syncState: 'synced' });
    const edited = app({ id: 'b', airtableRecordId: 'rec2', syncState: 'pending' });
    const r = mergeRecords([gone, edited], [], opts);
    expect(r.records.map((x) => x.id)).toEqual(['b']);
    expect(r.records[0]!.airtableRecordId).toBeNull();
    expect(r.removed).toBe(1);
  });

  it('does not bring back records deleted in DUX', () => {
    const remote = app({ id: 'a', airtableRecordId: 'rec1', syncState: 'synced' });
    expect(mergeRecords([], [remote], { ...opts, deletedRecordIds: new Set(['rec1']) }).records).toEqual([]);
  });

  it('keeps records whose Airtable row exists but could not be read', () => {
    const local = app({ id: 'a', airtableRecordId: 'rec1', syncState: 'synced', notes: 'keep me' });
    const r = mergeRecords([local], [], { ...opts, unreadableRecordIds: new Set(['rec1']) });
    expect(r.records).toEqual([local]);
    expect(r.removed).toBe(0);
  });

  it('Reload replaces local data with Airtable', () => {
    const local = app({ id: 'a', airtableRecordId: 'rec1', syncState: 'pending', notes: 'mine' });
    const onlyLocal = app({ id: 'b', syncState: 'local-only' });
    const remote = app({ id: 'a', airtableRecordId: 'rec1', syncState: 'synced', notes: 'theirs' });
    const r = mergeRecords([local, onlyLocal], [remote], { ...opts, preferRemote: true });
    expect(r.records.map((x) => [x.id, x.notes])).toEqual([['a', 'theirs']]);
  });
});

describe('applying a sync result to edits made during the sync', () => {
  const later = '2026-12-12T00:05:00.000Z';

  it('takes the sync result for untouched records and keeps edits, additions and deletions made meanwhile', () => {
    const untouched = app({ id: 'u', syncState: 'pending' });
    const edited = app({ id: 'e', syncState: 'pending', notes: 'before' });
    const deleted = app({ id: 'd', syncState: 'pending' });
    const snapshot = [untouched, edited, deleted];
    const result = snapshot.map((a, i) => ({ ...a, airtableRecordId: `rec${i}`, syncState: 'synced' as const }));
    const current = [untouched, { ...edited, notes: 'typed during sync', updatedAt: later }, app({ id: 'n', syncState: 'pending' })];

    const r = reconcile(snapshot, current, result);
    const byId = new Map(r.records.map((a) => [a.id, a]));
    expect(byId.get('u')).toMatchObject({ syncState: 'synced', airtableRecordId: 'rec0' });
    expect(byId.get('e')).toMatchObject({ notes: 'typed during sync', syncState: 'pending', airtableRecordId: 'rec1' });
    expect(byId.has('n')).toBe(true);
    expect(byId.has('d')).toBe(false);
    expect(r.orphanRecordIds).toEqual(['rec2']);
  });

  it('adds records that came from Airtable', () => {
    const fromAirtable = app({ id: 'recA', airtableRecordId: 'recA', syncState: 'synced' });
    expect(reconcile([], [], [fromAirtable]).records).toEqual([fromAirtable]);
  });
});

describe('config rows', () => {
  it('applies filled rows and ignores empty ones', () => {
    const rows = [
      { id: '1', fields: { Key: 'resume_text', Value: 'My resume' } },
      { id: '2', fields: { Key: 'about_me_text', Value: '' } },
    ];
    const { profile } = configFromRows(rows, SettingsSchema.parse({}));
    expect(profile).toEqual({ resumeText: 'My resume' });
  });

  it('reads extended non-secret profile/settings rows', () => {
    const rows = [
      { id: '1', fields: { Key: 'full_name', Value: 'Jane Doe' } },
      { id: '2', fields: { Key: 'target_roles', Value: '["Frontend","Platform"]' } },
      { id: '3', fields: { Key: 'write_preferences', Value: '{"length":"Detailed","additionalInstructions":"Use concise language","maxChars":1200}' } },
      { id: '4', fields: { Key: 'theme', Value: 'dark' } },
      { id: '5', fields: { Key: 'weekly_goal', Value: '22' } },
    ];
    const { profile, settings } = configFromRows(rows, SettingsSchema.parse({}));
    expect(profile).toMatchObject({ fullName: 'Jane Doe', targetRoles: ['Frontend', 'Platform'] });
    expect(settings).toMatchObject({
      theme: 'dark',
      weeklyGoal: 22,
      writePreferences: { length: 'Detailed', additionalInstructions: 'Use concise language', maxChars: 1200 },
    });
  });
});

describe('syncWithAirtable', () => {
  const cfg = { token: 't', baseId: 'appX', applicationsTable: 'Applications', snippetsTable: 'Snippets', configTable: 'Config' };

  it('downloads Airtable rows, uploads local ones and deletes rows removed in DUX', async () => {
    const calls: Array<{ method: string; url: string; body?: unknown }> = [];
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ method: String(init.method), url, body: init.body ? JSON.parse(String(init.body)) : undefined });
      if (init.method === 'GET' && url.includes('/Applications')) {
        return new Response(JSON.stringify({ records: [
          { id: 'recNew', fields: { Company: 'From Airtable', Role: 'PM' } },
          { id: 'recDel', fields: { Company: 'Deleted in DUX', Role: 'X' } },
        ] }));
      }
      if (init.method === 'GET') return new Response(JSON.stringify({ records: [] }));
      if (init.method === 'POST') {
        const recs = (JSON.parse(String(init.body)) as { records: unknown[] }).records;
        return new Response(JSON.stringify({ records: recs.map((_, i) => ({ id: `recCreated${i}`, fields: {} })) }));
      }
      return new Response(JSON.stringify({ records: [] }));
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const res = await syncWithAirtable(cfg, {
        applications: [app({ id: 'local1', company: 'Typed in DUX', syncState: 'local-only' })],
        snippets: [],
        profile: { resumeText: '', aboutMeText: '', fullName: '', signOff: '', phone: '', email: '', address: '', targetRoles: [], dealBreakers: [], styleSamples: [], bannedPhrases: [] },
        settings: SettingsSchema.parse({}),
        deletedApplications: ['recDel'],
        deletedSnippets: [],
        configDirty: false,
        preferRemote: false,
        firstSync: false,
      }, () => {});
      expect(res.applications.map((a) => a.company).sort()).toEqual(['From Airtable', 'Typed in DUX']);
      expect(res.applications.every((a) => a.syncState === 'synced')).toBe(true);
      expect(calls.some((c) => c.method === 'DELETE' && c.url.includes('records[]=recDel'))).toBe(true);
      expect(res.stats).toMatchObject({ added: 1, uploaded: 1, deleted: 1 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  const emptyProfile = { resumeText: '', aboutMeText: '', fullName: '', signOff: '', phone: '', email: '', address: '', targetRoles: [], dealBreakers: [], styleSamples: [], bannedPhrases: [] };
  const baseInput = {
    applications: [], snippets: [], profile: emptyProfile, settings: SettingsSchema.parse({}),
    deletedApplications: [], deletedSnippets: [], configDirty: true, preferRemote: false, firstSync: true,
  };

  it('on the first sync keeps what was filled in locally and takes the rest from Airtable', async () => {
    const posted: Array<{ fields: { Key: string; Value: string } }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (init.method === 'GET' && url.includes('/Config')) {
        return new Response(JSON.stringify({ records: [
          { id: 'c1', fields: { Key: 'resume_text', Value: 'Resume in Airtable' } },
          { id: 'c2', fields: { Key: 'about_me_text', Value: 'About me in Airtable' } },
        ] }));
      }
      if (init.method === 'GET') return new Response(JSON.stringify({ records: [] }));
      const recs = (JSON.parse(String(init.body)) as { records: Array<{ fields: { Key: string; Value: string } }> }).records;
      posted.push(...recs);
      return new Response(JSON.stringify({ records: recs.map((_, i) => ({ id: `x${i}`, fields: {} })) }));
    }));
    try {
      const res = await syncWithAirtable(cfg, { ...baseInput, profile: { ...emptyProfile, resumeText: 'Resume typed in DUX' } }, () => {});
      expect(res.profilePatch).toEqual({ aboutMeText: 'About me in Airtable' });
      expect(posted.find((r) => r.fields.Key === 'resume_text')?.fields.Value).toBe('Resume typed in DUX');
      expect(posted.some((r) => r.fields.Key === 'about_me_text')).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('stops when most Airtable rows cannot be read (e.g. renamed columns)', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify({
      records: url.includes('/Applications') ? [1, 2, 3].map((i) => ({ id: `r${i}`, fields: { Firma: 'x' } })) : [],
    }))));
    try {
      await expect(syncWithAirtable(cfg, { ...baseInput, firstSync: false, configDirty: false }, () => {})).rejects.toThrow(/could not be read/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
