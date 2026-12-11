import { z } from 'zod';
import { CAPTURE_MAX_CHARS_DEFAULT } from '../../shared/constants';

/**
 * Built-in capture rules (spec sections 7 and 17: configuration over code).
 * URL rules are regular expressions. Selector lists are tried in order; the first non-empty match wins.
 * LinkedIn changes its markup often, so every field has fallbacks and the main text never depends on a selector.
 */
export const CaptureConfigSchema = z.object({
  maxChars: z.number().int().min(1000).max(100_000),
  /** Below this many characters we warn that very little text was found. */
  minTextChars: z.number().int().min(0),
  closedJobPatterns: z.array(z.string()),
  unsupportedUrlRules: z.array(z.string()),
  adapters: z.record(
    z.string(),
    z.object({
      enabled: z.boolean(),
      urlRules: z.array(z.string()),
      selectors: z.record(z.string(), z.array(z.string())),
    }),
  ),
});
export type CaptureConfig = z.infer<typeof CaptureConfigSchema>;

const LI = String.raw`^https?://([a-z0-9-]+\.)?linkedin\.com/`;

export const DEFAULT_CAPTURE_CONFIG: CaptureConfig = {
  maxChars: CAPTURE_MAX_CHARS_DEFAULT,
  minTextChars: 200,
  closedJobPatterns: [
    'no longer accepting applications',
    'this job is no longer available',
    'job (has )?(expired|closed)',
    'position (has been|is) (filled|closed)',
    'applications? (are|is) (now )?closed',
  ],
  unsupportedUrlRules: [
    String.raw`^(?!https?:)`, // chrome://, brave://, about:, file:, extension pages
    String.raw`^https?://chromewebstore\.google\.com`,
    String.raw`^https?://chrome\.google\.com/webstore`,
    String.raw`\.pdf([?#].*)?$`,
  ],
  adapters: {
    'linkedin-job': {
      enabled: true,
      urlRules: [`${LI}jobs/view/`, `${LI}jobs/.*[?&]currentJobId=`],
      selectors: {
        roleTitle: [
          '.job-details-jobs-unified-top-card__job-title h1',
          '.jobs-unified-top-card__job-title',
          'h1.top-card-layout__title',
        ],
        company: [
          '.job-details-jobs-unified-top-card__company-name a',
          '.job-details-jobs-unified-top-card__company-name',
          '.jobs-unified-top-card__company-name',
          '.topcard__org-name-link',
        ],
        companyLink: [
          '.job-details-jobs-unified-top-card__company-name a',
          '.jobs-unified-top-card__company-name a',
          '.topcard__org-name-link',
        ],
        location: [
          '.job-details-jobs-unified-top-card__primary-description-container .tvm__text',
          '.jobs-unified-top-card__bullet',
          '.topcard__flavor--bullet',
        ],
        workType: ['.job-details-fit-level-preferences button', '.jobs-unified-top-card__workplace-type'],
        description: [
          '.jobs-description__content',
          '#job-details',
          '.jobs-box__html-content',
          '.show-more-less-html__markup',
          '.description__text',
        ],
      },
    },
    'linkedin-profile': {
      enabled: true,
      urlRules: [`${LI}in/`],
      selectors: {
        name: ['main h1', 'h1'],
        headline: ['main .text-body-medium.break-words', '.top-card-layout__headline'],
        currentCompany: [
          'button[aria-label^="Current company"]',
          '.pv-text-details__right-panel .hoverable-link-text',
        ],
        mainText: ['main'],
      },
    },
    'linkedin-company': {
      enabled: true,
      urlRules: [`company/`],
      selectors: {
        name: ['main h1', 'h1'],
        mainText: ['main'],
      },
    },
    // Matches every other LinkedIn page so generic capture can never run there (spec section 3, rule 1).
    'linkedin-other': { enabled: true, urlRules: [LI], selectors: {} },
    generic: {
      enabled: true,
      urlRules: ['.*'],
      selectors: {
        roleTitle: ['h1'],
        company: ['meta[property="og:site_name"]'],
      },
    },
  },
};

export function resolveCaptureConfig(overrides: { maxChars?: number } = {}): CaptureConfig {
  return { ...DEFAULT_CAPTURE_CONFIG, maxChars: overrides.maxChars ?? DEFAULT_CAPTURE_CONFIG.maxChars };
}

/** Invalid (user-edited) patterns are ignored instead of crashing. */
export function anyMatch(rules: string[], text: string): boolean {
  return rules.some((r) => {
    try {
      return new RegExp(r, 'i').test(text);
    } catch {
      return false;
    }
  });
}

/** Sites that list jobs for many companies (so the page's own site is not "the company website"). */
export const JOB_BOARD_HOSTS = ['glassdoor.', 'ziprecruiter.', 'monster.', 'seek.', 'jobstreet.', 'indeed.', 'linkedin.'];
/** Applicant tracking systems that host careers pages for other companies. */
export const ATS_HOSTS = ['greenhouse.io', 'lever.co', 'myworkdayjobs.com', 'ashbyhq.com', 'workable.com', 'smartrecruiters.com', 'bamboohr.com'];



