import { describe, expect, it } from 'vitest';
import { originPattern } from './siteAccess';

describe('originPattern', () => {
  it('asks for one site at a time', () => {
    expect(originPattern('https://www.linkedin.com/jobs/view/1/?x=2')).toBe('https://www.linkedin.com/*');
    expect(originPattern('example.com/careers')).toBe('https://example.com/*');
  });
  it('refuses browser pages', () => {
    expect(originPattern('chrome://extensions')).toBeNull();
    expect(originPattern('')).toBeNull();
  });
});
