import { describe, expect, it } from 'vitest';
import { WriteDraftSchema } from '../capture/draft';
import { applyStatus, dashboard, fromCsv, makeApplicationFromDraft, missingImportantSaveFields, toCsv } from './service';

describe('tracker service', () => {
  it('creates application from draft', () => {
    const draft = WriteDraftSchema.parse({ jobForm: { company: 'Acme', roleTitle: 'Dev', location: 'Remote', workType: 'Remote', companyProfileUrl: 'https://linkedin.com/company/acme' } });
    const app = makeApplicationFromDraft(draft);
    expect(app.company).toBe('Acme');
    expect(app.roleTitle).toBe('Dev');
    expect(app.companyProfileUrl).toBe('https://linkedin.com/company/acme');
  });

  it('carries Ask answers from the draft into Q&A', () => {
    const draft = WriteDraftSchema.parse({ jobForm: { company: 'Acme', roleTitle: 'Dev' }, qa: [{ question: 'Why Acme?', answer: 'Great tools.' }, { question: 'Empty?', answer: ' ' }] });
    expect(makeApplicationFromDraft(draft).qa).toEqual([{ question: 'Why Acme?', answer: 'Great tools.' }]);
  });

  it('applies explicit save options from the write popup', () => {
    const draft = WriteDraftSchema.parse({ jobForm: { company: 'Acme', roleTitle: 'Dev' } });
    const app = makeApplicationFromDraft(draft, {
      status: 'Applied',
      contactEmail: 'hr@acme.com',
      notes: 'Sent with referral',
      appliedVia: 'Referral',
      companyWebsite: 'https://acme.com',
    });
    expect(app.status).toBe('Applied');
    expect(app.appliedDate ?? '').toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(app.contactEmail).toBe('hr@acme.com');
    expect(app.notes).toBe('Sent with referral');
    expect(app.appliedVia).toBe('Referral');
    expect(app.companyWebsite).toBe('https://acme.com');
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
    app.companyProfileUrl = 'https://linkedin.com/company/acme';
    app.recruiterProfileUrl = 'https://linkedin.com/in/recruiter';
    app.appliedVia = 'Email';
    app.tags = ['one', 'two'];
    const csv = toCsv([app]);
    const rows = fromCsv(csv);
    expect(rows[0]?.company).toBe('Acme');
    expect(rows[0]?.companyProfileUrl).toBe('https://linkedin.com/company/acme');
    expect(rows[0]?.recruiterProfileUrl).toBe('https://linkedin.com/in/recruiter');
    expect(rows[0]?.appliedVia).toBe('Email');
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

  it('detects missing important save fields', () => {
    expect(missingImportantSaveFields({ status: '', contactEmail: 'a@b.com', companyWebsite: '', notes: '' }))
      .toEqual(['status', 'companyWebsite', 'notes']);
    expect(missingImportantSaveFields({ status: 'Saved', contactEmail: 'a@b.com', companyWebsite: 'https://x.com', notes: 'ok' }))
      .toEqual([]);
  });
});
