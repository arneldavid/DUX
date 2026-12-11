import { ATS_HOSTS, JOB_BOARD_HOSTS, anyMatch, type CaptureConfig } from './config';
import type { PageType } from './types';

/**
 * Light page-type detection from a URL. Used by the background worker, so it must not import
 * Readability or any DOM code. Order matters: the first enabled adapter whose URL rule matches wins.
 */
const ORDER: { id: string; pageType: PageType }[] = [
  { id: 'linkedin-job', pageType: 'linkedin-job' },
  { id: 'linkedin-profile', pageType: 'linkedin-profile' },
  { id: 'linkedin-company', pageType: 'linkedin-company' },
  { id: 'linkedin-other', pageType: 'linkedin-other' },
  { id: 'generic', pageType: 'generic' },
];

export function detectPageType(url: string | undefined, config: CaptureConfig): PageType {
  if (!url || anyMatch(config.unsupportedUrlRules, url)) return 'unsupported';
  for (const { id, pageType } of ORDER) {
    const a = config.adapters[id];
    if (a?.enabled && anyMatch(a.urlRules, url)) return pageType;
  }
  // linkedin-other is a safety net: never let a LinkedIn page fall through to generic capture.
  return /^https?:\/\/([a-z0-9-]+\.)?linkedin\.com\//i.test(url) ? 'linkedin-other' : 'unsupported';
}

/** The site's own address is only a good "company website" guess when it isn't a job board or ATS. */
export function guessCompanyWebsite(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if ([...JOB_BOARD_HOSTS, ...ATS_HOSTS].some((h) => host.includes(h))) return '';
    return u.origin;
  } catch {
    return '';
  }
}

