import { firstMatch, firstText, normalizeWorkType, readJobPosting, textOf } from '../dom';
import { readLinkedinLayout } from '../linkedinLayout';
import { field, type SiteAdapter } from './types';
import { readMainText } from './readable';

/**
 * LinkedIn job post. Reads only the page already open (spec sections 3 and 7).
 * Per field: configured selectors, then the page-layout reader, then schema.org data, then "not found".
 */
export const linkedinJobAdapter: SiteAdapter = {
  id: 'linkedin-job',
  pageType: 'linkedin-job',
  kind: 'job',
  extract(doc, url, config) {
    const sel = config.adapters['linkedin-job']?.selectors ?? {};
    const job = readJobPosting(doc);
    const layout = readLinkedinLayout(doc, url);

    const descEl = firstMatch(doc, sel.description);
    const descText = descEl ? textOf(descEl).trim() : '';
    const fromSelector = descText.length > 100;
    const fromLayout = !fromSelector && (layout?.description.length ?? 0) > 100;
    const fromStructured = !fromSelector && !fromLayout && (job?.description?.length ?? 0) > 100;
    const mainText = fromSelector ? descText : fromLayout ? layout!.description : fromStructured ? job!.description! : readMainText(doc);
    const mainTextSource = fromSelector ? 'selector' : fromLayout ? 'layout' : fromStructured ? 'structured' : 'fallback';

    const pick = (selectors: string[] | undefined, fromLayoutValue?: string, structured?: string) => {
      const v = firstText(doc, selectors);
      if (v) return field(v, 'selector');
      if (fromLayoutValue) return field(fromLayoutValue, 'layout');
      return field(structured, 'structured');
    };

    // Last resort for the title only, after selectors, layout and page data have all come up empty.
    const pickRole = () => {
      const f = pick(sel.roleTitle, layout?.roleTitle, job?.title);
      if (f.value) return f;
      const h1 = doc.querySelector('h1');
      return field(h1 ? textOf(h1).replace(/\s+/g, ' ').trim() : '', 'fallback');
    };

    const wtSel = normalizeWorkType(firstText(doc, sel.workType));
    const wt = wtSel
      ? field(wtSel, 'selector')
      : layout?.workType
        ? field(layout.workType, 'layout')
        : field(normalizeWorkType(job?.workType), 'structured');

    let companyLink = '';
    const href = firstMatch(doc, sel.companyLink)?.getAttribute('href');
    try {
      if (href) companyLink = new URL(href, url).toString();
    } catch { /* leave empty */ }

    return {
      mainText,
      mainTextSource,
      fields: {
        roleTitle: pickRole(),
        company: pick(sel.company, layout?.company, job?.company),
        location: pick(sel.location, layout?.location, job?.location),
        workType: wt,
        companyLink: companyLink ? field(companyLink, 'selector') : field(layout?.companyLink, 'layout'),
        companySummary: field(layout?.companyAbout, 'layout'),
        recruiterName: field(layout?.recruiterName, 'layout'),
        recruiterProfileUrl: field(layout?.recruiterProfileUrl, 'layout'),
        recruiterTitle: field(layout?.recruiterTitle, 'layout'),
      },
    };
  },
};

