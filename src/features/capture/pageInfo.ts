import type { PageType, CaptureKind } from './types';

/** Light helpers shared by the background and the side panel (no DOM or Readability imports). */
export const PAGE_TYPE_LABEL: Record<PageType, string> = {
  'linkedin-job': 'LinkedIn job post',
  'linkedin-profile': 'LinkedIn profile',
  'linkedin-other': 'Other LinkedIn page',
  generic: 'Web page',
  unsupported: 'Not capturable',
};

export function allowedKinds(pageType: PageType): CaptureKind[] {
  switch (pageType) {
    case 'linkedin-job':
    case 'generic':
      return ['job'];
    case 'linkedin-profile':
      return ['recruiter'];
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
    : "Open the recruiter's LinkedIn profile to capture it.";
}
