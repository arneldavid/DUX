import { describe, expect, it } from 'vitest';
import { MAX_LETTER_HISTORY, WriteDraftSchema, jobDescriptionOf, jobUrlOf, mergeQa, pushLetterVersion } from './draft';

const job = { pageType: 'linkedin-job', adapterId: 'linkedin-job', url: 'https://x/job', pageTitle: 'x', mainText: 'Captured JD', mainTextSource: 'selector', truncated: false, links: [], fields: {}, closed: false, warnings: [] };

describe('write draft', () => {
  it('older drafts fall back to the captured text and URL', () => {
    const d = WriteDraftSchema.parse({ job });
    expect(jobDescriptionOf(d)).toBe('Captured JD');
    expect(jobUrlOf(d)).toBe('https://x/job');
  });

  it('edited or hand-typed values win, including an emptied description', () => {
    expect(jobDescriptionOf(WriteDraftSchema.parse({ job, jobForm: { description: 'Edited' } }))).toBe('Edited');
    expect(jobDescriptionOf(WriteDraftSchema.parse({ job, jobForm: { description: '' } }))).toBe('');
    expect(jobDescriptionOf(WriteDraftSchema.parse({ jobForm: { description: 'Typed' } }))).toBe('Typed');
  });

  it('keeps only the newest letter versions', () => {
    let d = WriteDraftSchema.parse({});
    for (let i = 0; i < 8; i++) d = { ...d, letterVersions: pushLetterVersion(d, { text: `v${i}`, model: 'm', createdAt: '', settings: {} }) };
    expect(d.letterVersions).toHaveLength(MAX_LETTER_HISTORY);
    expect(d.letterVersions.map((v) => v.text)).toEqual(['v3', 'v4', 'v5', 'v6', 'v7']);
  });

  it('merges Q&A by question, newest answer wins, blanks ignored', () => {
    const merged = mergeQa(
      [{ question: 'Why Acme?', answer: 'Old' }, { question: 'Notice period?', answer: '2 weeks' }],
      [{ question: '  why   ACME? ', answer: 'New' }, { question: 'Salary?', answer: '' }, { question: 'Start date?', answer: 'June' }],
    );
    expect(merged).toEqual([
      { question: 'why   ACME?', answer: 'New' },
      { question: 'Notice period?', answer: '2 weeks' },
      { question: 'Start date?', answer: 'June' },
    ]);
  });
});
