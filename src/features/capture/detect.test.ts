import { describe, expect, it } from 'vitest';
import { DEFAULT_CAPTURE_CONFIG as C } from './config';
import { detectPageType, guessCompanyWebsite } from './detect';
import { allowedKinds, captureHint, contactKind } from './pageInfo';

describe('detectPageType', () => {
  const t = (u: string | undefined) => detectPageType(u, C);
  it('recognises LinkedIn job posts, including the jobs collection with currentJobId', () => {
    expect(t('https://www.linkedin.com/jobs/view/123456/')).toBe('linkedin-job');
    expect(t('https://www.linkedin.com/jobs/collections/recommended/?currentJobId=999')).toBe('linkedin-job');
  });
  it('recognises LinkedIn profiles and treats every other LinkedIn page as off limits', () => {
    expect(t('https://www.linkedin.com/in/jamie-reyes/')).toBe('linkedin-profile');
    expect(t('https://www.linkedin.com/company/kiva-confections/home/')).toBe('linkedin-company');
    expect(t('https://www.linkedin.com/feed/')).toBe('linkedin-other');
    expect(t('https://www.linkedin.com/jobs/search/')).toBe('linkedin-other');
    expect(allowedKinds('linkedin-other')).toEqual([]);
  });
  it('uses generic capture on other sites', () => {
    expect(t('https://boards.greenhouse.io/globex/jobs/1')).toBe('generic');
  });
  it('cannot capture browser pages, the Web Store or PDFs', () => {
    for (const u of ['chrome://extensions', 'brave://settings', 'about:blank', undefined, 'https://chromewebstore.google.com/detail/x', 'https://x.example/cv.pdf']) {
      expect(t(u)).toBe('unsupported');
    }
  });
});

describe('hints and website guess', () => {
  it('disables capture with a friendly hint when it does not apply', () => {
    expect(captureHint('linkedin-job', 'job')).toBeNull();
    expect(captureHint('linkedin-profile', 'recruiter')).toBeNull();
    expect(captureHint('linkedin-profile', 'job')).toMatch(/job/i);
    expect(captureHint('generic', 'recruiter')).toMatch(/profile/i);
    expect(captureHint('linkedin-company', 'company')).toBeNull();
    expect(captureHint('linkedin-company', 'job')).toMatch(/job/i);
    expect(contactKind('linkedin-company')).toBe('company');
    expect(contactKind('linkedin-profile')).toBe('recruiter');
    expect(captureHint('unsupported', 'job')).toMatch(/can't be captured/);
  });
  it('only guesses the company website on a non-board, non-ATS site', () => {
    expect(guessCompanyWebsite('https://careers.globex.example/jobs/1')).toBe('https://careers.globex.example');
    expect(guessCompanyWebsite('https://boards.greenhouse.io/globex')).toBe('');
    expect(guessCompanyWebsite('https://www.linkedin.com/jobs/view/1')).toBe('');
  });
});

