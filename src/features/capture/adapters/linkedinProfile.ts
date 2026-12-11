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
    const headlineFromSelectors = firstText(doc, sel.headline);

    const inferHeadline = (): string => {
      const h1 = doc.querySelector('main h1');
      const profileName = name || nameFromTitle || (h1 ? textOf(h1).trim() : '');
      const root = h1?.closest('section, main, div') ?? doc.querySelector('main') ?? doc.body;
      if (!root) return '';
      const lines = textOf(root)
        .split('\n')
        .map((l) => l.replace(/\s+/g, ' ').trim())
        .filter(Boolean);

      const bad = /^(connect|message|follow|open to|view profile|contact info|premium|\d+ connections?)$/i;
      for (const line of lines) {
        if (!line || line === profileName) continue;
        if (line.length < 6 || line.length > 120) continue;
        if (bad.test(line)) continue;
        if (/\b(recruiter|talent|hiring|human resources|acquisition|manager|specialist|lead|engineer|developer|consultant|founder|director|partner)\b/i.test(line)) {
          return line;
        }
      }
      return '';
    };

    return {
      mainText,
      mainTextSource: main ? 'selector' : 'fallback',
      fields: {
        name: name ? field(name, 'selector') : field(nameFromTitle, 'fallback'),
        headline: headlineFromSelectors
          ? field(headlineFromSelectors, 'selector')
          : field(inferHeadline(), 'fallback'),
        currentCompany: field(currentCompany, 'selector'),
      },
    };
  },
};
