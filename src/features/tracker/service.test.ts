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

  it('builds dashboard counts', () => {
    const d = WriteDraftSchema.parse({ jobForm: { company: 'Acme', roleTitle: 'Dev' } });
    const a = makeApplicationFromDraft(d);
    const b = applyStatus(a, 'Interview');
    const m = dashboard([a, b]);
    expect(m.statusCounts.Interview).toBe(1);
  });
});
