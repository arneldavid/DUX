import { firstMatch, firstText, normalizeWorkType, readJobPosting, textOf } from '../dom';
import { field, type SiteAdapter } from './types';
import { readMainText } from './readable';

/** LinkedIn job post. Reads only the page already open; selectors come from config (spec sections 3 and 7). */
export const linkedinJobAdapter: SiteAdapter = {
  id: 'linkedin-job',
  pageType: 'linkedin-job',
  kind: 'job',
  extract(doc, url, config) {
    const sel = config.adapters['linkedin-job']?.selectors ?? {};
    const job = readJobPosting(doc);

    const descEl = firstMatch(doc, sel.description);
    const descText = descEl ? textOf(descEl).trim() : '';
    const fromSelector = descText.length > 100;
    const fromStructured = !fromSelector && !!job?.description && job.description.length > 100;
    const mainText = fromSelector ? descText : fromStructured ? (job!.description as string) : readMainText(doc);
    const mainTextSource = fromSelector ? 'selector' : fromStructured ? 'structured' : 'fallback';

    const pick = (selectors: string[] | undefined, structured?: string) => {
      const v = firstText(doc, selectors);
      return v ? field(v, 'selector') : field(structured, 'structured');
    };

    const wtText = normalizeWorkType(firstText(doc, sel.workType));
    const wtJob = normalizeWorkType(job?.workType);

    let companyLink = '';
    const href = firstMatch(doc, sel.companyLink)?.getAttribute('href');
    try {
      if (href) companyLink = new URL(href, url).toString();
    } catch { /* leave empty */ }

    return {
      mainText,
      mainTextSource,
      fields: {
        roleTitle: pick(sel.roleTitle, job?.title),
        company: pick(sel.company, job?.company),
        location: pick(sel.location, job?.location),
        workType: wtText ? field(wtText, 'selector') : field(wtJob, 'structured'),
        companyLink: field(companyLink, 'selector'),
      },
    };
  },
};
