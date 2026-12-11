import { describe, expect, it } from 'vitest';
import { normalizeCompanyOrigin, researchUrls, sameCompanySite } from './service';

describe('company research helpers', () => {
  it('normalizes website input to origin', () => {
    expect(normalizeCompanyOrigin('example.com/path')).toBe('https://example.com');
    expect(normalizeCompanyOrigin('https://careers.example.com/jobs')).toBe('https://careers.example.com');
  });

  it('returns up to 3 same-domain research URLs', () => {
    const urls = researchUrls('https://example.com', 3);
    expect(urls).toEqual(['https://example.com/', 'https://example.com/about', 'https://example.com/careers']);
  });

  it('caps the number of urls by maxUses', () => {
    expect(researchUrls('https://example.com', 1)).toEqual(['https://example.com/']);
  });

  it('matches same company site across subdomains', () => {
    expect(sameCompanySite('https://www.example.com/about', 'https://careers.example.com')).toBe(true);
    expect(sameCompanySite('https://example.com', 'https://other.org')).toBe(false);
  });
});
