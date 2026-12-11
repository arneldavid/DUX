// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { runCapture } from './capture';
import { DEFAULT_CAPTURE_CONFIG as C } from './config';

/** Adapters are tested against saved sample HTML (spec section 17). The samples are synthetic, not real LinkedIn pages. */
const fixtures = import.meta.glob('./__fixtures__/*.html', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const load = (name: string): Document =>
  new DOMParser().parseFromString(fixtures[`./__fixtures__/${name}`] ?? '', 'text/html');

describe('LinkedIn job adapter', () => {
  const url = 'https://www.linkedin.com/jobs/view/123456/';
  const r = runCapture(load('linkedin-job.html'), url, 'job', C);

  it('reads role, company, location and work type from selectors', () => {
    expect(r.fields.roleTitle).toEqual({ value: 'Senior Frontend Engineer', source: 'selector' });
    expect(r.fields.company).toEqual({ value: 'Acme Robotics', source: 'selector' });
    expect(r.fields.location?.value).toBe('Manila, Philippines');
    expect(r.fields.workType).toEqual({ value: 'Hybrid', source: 'selector' });
    expect(r.fields.companyLink?.value).toBe('https://www.linkedin.com/company/acme-robotics/');
  });
  it('returns the cleaned description without nav or cookie noise, with no duplicates', () => {
    expect(r.mainTextSource).toBe('selector');
    expect(r.mainText).toContain('React and TypeScript');
    expect(r.mainText.match(/Accept all cookies/g)).toBeNull();
    expect(r.mainText).not.toContain('Home');
  });
  it('lists absolute, de-duplicated links', () => {
    const hrefs = r.links.map((l) => l.href);
    expect(hrefs).toContain('https://acme.example/careers');
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
  it('fails gracefully when the layout changes: fields empty, text still returned', () => {
    const changed = runCapture(load('linkedin-job-changed-layout.html'), url, 'job', C);
    expect(changed.fields.company).toEqual({ value: '', source: 'none' });
    expect(changed.fields.roleTitle?.value).toBe('Senior Frontend Engineer');
    expect(changed.mainText).toContain('operator dashboard');
    expect(changed.mainTextSource).toBe('fallback');
  });
});

describe('LinkedIn job adapter, newer layout with generated class names', () => {
  const r = runCapture(load('linkedin-job-new-layout.html'), 'https://www.linkedin.com/jobs/search-results/?currentJobId=4501320235', 'job', C);
  it('reads the top card from the page layout, not from the job list beside it', () => {
    expect(r.fields.roleTitle).toEqual({ value: 'Automation Engineer', source: 'layout' });
    expect(r.fields.company).toEqual({ value: 'Northwind Systems', source: 'layout' });
    expect(r.fields.location).toEqual({ value: 'United Kingdom', source: 'layout' });
    expect(r.fields.workType).toEqual({ value: 'Remote', source: 'layout' });
    expect(r.fields.companyLink?.value).toBe('https://www.linkedin.com/company/northwind-systems/');
    expect(r.fields.companySummary?.value).toContain('Staffing and Recruiting');
    expect(r.fields.companySummary?.value).not.toContain('Responsibilities');
    expect(r.fields.recruiterName?.value).toBe('Jamie R.');
    expect(r.fields.recruiterProfileUrl?.value).toBe('https://www.linkedin.com/in/jamie-reyes/');
    expect(r.fields.recruiterTitle?.value).toContain('Technical Recruiter');
  });
  it('captures only the job description', () => {
    expect(r.mainTextSource).toBe('layout');
    expect(r.mainText).toContain('Power Automate');
    expect(r.mainText).toContain('REST APIs');
    for (const noise of ['Junior Developer', 'Kiva Brands', 'Show match details', 'Job search faster', 'Staffing and Recruiting', '… more']) {
      expect(r.mainText).not.toContain(noise);
    }
  });
});

describe('LinkedIn company page adapter', () => {
  const r = runCapture(load('linkedin-company.html'), 'https://www.linkedin.com/company/northwind-systems/home/', 'company', C);
  it('reads name, tagline, details and the real website behind LinkedIn\'s redirect link', () => {
    expect(r.fields.name?.value).toBe('Northwind Systems');
    expect(r.fields.tagline?.value).toMatch(/^Practical automation/);
    expect(r.fields.details?.value).toContain('201-500 employees');
    expect(r.fields.website?.value).toBe('https://northwind.example');
    expect(r.fields.companyUrl?.value).toBe('https://www.linkedin.com/company/northwind-systems/');
  });
  it('captures the overview text', () => {
    expect(r.mainText).toContain('workflow automation');
  });
  it('is only available on company pages', () => {
    expect(() => runCapture(load('linkedin-company.html'), 'https://www.linkedin.com/company/northwind-systems/', 'recruiter', C)).toThrow();
    expect(() => runCapture(load('linkedin-company.html'), 'https://www.linkedin.com/company/northwind-systems/', 'job', C)).toThrow();
  });
});

describe('LinkedIn profile adapter', () => {
  const r = runCapture(load('linkedin-profile.html'), 'https://www.linkedin.com/in/jamie-reyes/', 'recruiter', C);
  it('reads name, headline and current company', () => {
    expect(r.fields.name?.value).toBe('Jamie Reyes');
    expect(r.fields.headline?.value).toBe('Senior Technical Recruiter at Northwind');
    expect(r.fields.currentCompany?.value).toBe('Northwind');
  });
});

describe('generic adapter', () => {
  it('uses schema.org JobPosting data when the page has it', () => {
    const r = runCapture(load('generic-jobposting.html'), 'https://careers.globex.example/jobs/1', 'job', C);
    expect(r.mainTextSource).toBe('structured');
    expect(r.fields.roleTitle).toEqual({ value: 'Data Analyst', source: 'structured' });
    expect(r.fields.company?.value).toBe('Globex Corporation');
    expect(r.fields.location?.value).toBe('Singapore, SG');
    expect(r.fields.workType?.value).toBe('Remote');
    expect(r.fields.companyWebsite?.value).toBe('https://globex.example');
    expect(r.mainText).toContain('SQL and Python');
  });
  it('falls back to Readability text and flags closed jobs', () => {
    const r = runCapture(load('generic-article-closed.html'), 'https://initech.example/jobs/designer', 'job', C);
    expect(r.mainTextSource).toBe('fallback');
    expect(r.mainText).toContain('Figma');
    expect(r.fields.roleTitle?.value).toBe('Product Designer');
    expect(r.fields.workType?.value).toBe('Remote');
    expect(r.closed).toBe(true);
    expect(r.warnings.join(' ')).toMatch(/no longer be accepting/i);
  });
  it('warns when no description is found', () => {
    const empty = new DOMParser().parseFromString('<html><body></body></html>', 'text/html');
    const r = runCapture(empty, 'https://x.example/', 'job', C);
    expect(r.warnings.join(' ')).toMatch(/No job description/);
  });
  it('trims long pages and says so', () => {
    const long = `<html><body><main>${'<p>' + 'A line of job text that is long enough to matter. '.repeat(5) + '</p>'.repeat(1)}`.repeat(1) +
      Array.from({ length: 400 }, (_, i) => `<p>Unique paragraph ${i} about the role and its duties.</p>`).join('') + '</main></body></html>';
    const doc = new DOMParser().parseFromString(long, 'text/html');
    const r = runCapture(doc, 'https://x.example/', 'job', { ...C, maxChars: 2000 });
    expect(r.truncated).toBe(true);
    expect(r.mainText.length).toBeLessThanOrEqual(2000);
    expect(r.warnings.join(' ')).toMatch(/only the first/);
  });
});

describe('safety rule: LinkedIn (spec section 3)', () => {
  it('refuses to run job capture on a non-job LinkedIn page', () => {
    expect(() => runCapture(load('linkedin-job.html'), 'https://www.linkedin.com/feed/', 'job', C)).toThrow();
  });
  it('refuses recruiter capture on a job page and job capture on a profile', () => {
    expect(() => runCapture(load('linkedin-job.html'), 'https://www.linkedin.com/jobs/view/1/', 'recruiter', C)).toThrow();
    expect(() => runCapture(load('linkedin-profile.html'), 'https://www.linkedin.com/in/x/', 'job', C)).toThrow();
  });
});





