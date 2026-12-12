import { describe, expect, it } from 'vitest';
import { WriteDraftSchema } from '../capture/draft';
import { applyStatus, dashboard, fromCsv, makeApplicationFromDraft, toCsv } from './service';

describe('tracker service', () => {
  it('creates application from draft', () => {
    const draft = WriteDraftSchema.parse({ jobForm: { company: 'Acme', roleTitle: 'Dev', location: 'Remote', workType: 'Remote' } });
    const app = makeApplicationFromDraft(draft);
    expect(app.company).toBe('Acme');
    expect(app.roleTitle).toBe('Dev');
  });

  it('sets appliedDate when status becomes Applied', () => {
    const draft = WriteDraftSchema.parse({ jobForm: { company: 'Acme', roleTitle: 'Dev' } });
    const app = makeApplicationFromDraft(draft);
    const next = applyStatus(app, 'Applied');
    expect(next.appliedDate ?? '').toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('roundtrips csv basic fields', () => {
    const draft = WriteDraftSchema.parse({ jobForm: { company: 'Acme', roleTitle: 'Dev' } });
    const app = makeApplicationFromDraft(draft);
    app.tags = ['one', 'two'];
    const csv = toCsv([app]);
    const rows = fromCsv(csv);
    expect(rows[0]?.company).toBe('Acme');
    expect(rows[0]?.tags).toEqual(['one', 'two']);
  });

  it('roundtrips a multi-line cover letter with commas and quotes through csv', () => {
    const draft = WriteDraftSchema.parse({ jobForm: { company: 'Acme', roleTitle: 'Dev' }, letterText: 'Dear Sam,\n\nI "love" APIs, really.\r\n\nKind regards\nJane' });
    const second = makeApplicationFromDraft(WriteDraftSchema.parse({ jobForm: { company: 'Beta', roleTitle: 'QA' } }));
    const rows = fromCsv(toCsv([makeApplicationFromDraft(draft), second]));
    expect(rows).toHaveLength(2);
    expect(rows[0]?.coverLetter).toBe('Dear Sam,\n\nI "love" APIs, really.\r\n\nKind regards\nJane');
    expect(rows[1]?.company).toBe('Beta');
  });

  it('uses a hand-typed job description and URL', () => {
    const draft = WriteDraftSchema.parse({ jobForm: { company: 'Acme', roleTitle: 'Dev', description: 'Typed JD', jobUrl: 'https://jobs.acme.com/1' } });
    const app = makeApplicationFromDraft(draft);
    expect(app.jobDescription).toBe('Typed JD');
    expect(app.jobUrl).toBe('https://jobs.acme.com/1');
    expect(app.source).toBe('Company site');
  });

  it('builds dashboard counts', () => {
    const d = WriteDraftSchema.parse({ jobForm: { company: 'Acme', roleTitle: 'Dev' } });
    const a = makeApplicationFromDraft(d);
    const b = applyStatus(a, 'Interview');
    const m = dashboard([a, b]);
    expect(m.statusCounts.Interview).toBe(1);
  });
});
