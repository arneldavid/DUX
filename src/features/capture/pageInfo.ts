import type { PageType, CaptureKind } from './types';

/** Light helpers shared by the background and the side panel (no DOM or Readability imports). */
export const PAGE_TYPE_LABEL: Record<PageType, string> = {
  'linkedin-job': 'LinkedIn job post',
  'linkedin-profile': 'LinkedIn profile',
  'linkedin-company': 'LinkedIn company page',
  'linkedin-other': 'Other LinkedIn page',
  generic: 'Web page',
  unsupported: 'Not capturable',
};

/** The second capture button serves two page types, so it follows the current page. */
export const contactKind = (pageType: PageType): 'recruiter' | 'company' => (pageType === 'linkedin-company' ? 'company' : 'recruiter');

export function allowedKinds(pageType: PageType): CaptureKind[] {
  switch (pageType) {
    case 'linkedin-job':
    case 'generic':
      return ['job'];
    case 'linkedin-profile':
      return ['recruiter'];
    case 'linkedin-company':
      return ['company'];
    default:
      return [];
  }
}

/** One-line reason shown next to a disabled capture button, or null when capture is allowed. */
export function captureHint(pageType: PageType, kind: CaptureKind): string | null {
  if (allowedKinds(pageType).includes(kind)) return null;
  if (pageType === 'unsupported') return "This kind of page can't be captured (browser pages, the Web Store, PDFs).";
  return kind === 'job'
    ? 'Open a LinkedIn job post (or any other job page) to capture it.'
    : "Open a recruiter's LinkedIn profile or a company's LinkedIn page to capture it.";
}



