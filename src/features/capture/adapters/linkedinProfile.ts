import { firstText, textOf } from '../dom';
import { field, type SiteAdapter } from './types';
import { readMainText } from './readable';

/** LinkedIn profile (recruiter). Returns name, headline and current company when the selectors still match. */
export const linkedinProfileAdapter: SiteAdapter = {
  id: 'linkedin-profile',
  pageType: 'linkedin-profile',
  kind: 'recruiter',
  extract(doc, _url, config) {
    const sel = config.adapters['linkedin-profile']?.selectors ?? {};
    const main = doc.querySelector('main');
    const mainText = (main ? textOf(main).trim() : '') || readMainText(doc);

    const nameFromTitle = (doc.title || '').split(/\s+[|\-–]\s+/)[0]?.replace(/^\(\d+\)\s*/, '').trim();
    const name = firstText(doc, sel.name);
    const currentCompany = firstText(doc, sel.currentCompany).replace(/^Current company:\s*/i, '');

    return {
      mainText,
      mainTextSource: main ? 'selector' : 'fallback',
      fields: {
        name: name ? field(name, 'selector') : field(nameFromTitle, 'fallback'),
        headline: field(firstText(doc, sel.headline), 'selector'),
        currentCompany: field(currentCompany, 'selector'),
      },
    };
  },
};
