import { firstText, textOf } from '../dom';
import { field, type SiteAdapter } from './types';
import { readMainText } from './readable';

const SHOW_TEXT = 4; // NodeFilter.SHOW_TEXT

/** Company websites on LinkedIn are often wrapped in a redirect link: linkedin.com/redir/redirect?url=... */
function unwrap(href: string, base: string): string {
  try {
    const u = new URL(href, base);
    const inner = u.searchParams.get('url');
    const target = inner ? new URL(inner) : u;
    return /^https?:$/.test(target.protocol) && !/(^|\.)linkedin\.com$/i.test(target.hostname) ? target.origin : '';
  } catch {
    return '';
  }
}

/** The link that sits next to a "Website" label (shown on the company's About section). */
function findWebsite(doc: Document, url: string): string {
  if (!doc.body) return '';
  const walker = doc.createTreeWalker(doc.body, SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!/^website$/i.test((n.nodeValue ?? '').trim())) continue;
    let el: Element | null = n.parentElement;
    for (let i = 0; el && i < 4; i++, el = el.parentElement) {
      for (const a of Array.from(el.querySelectorAll('a[href]'))) {
        const site = unwrap(a.getAttribute('href') ?? '', url);
        if (site) return site;
      }
    }
  }
  return '';
}

/**
 * LinkedIn company page: name, tagline, website and overview text. Reads only the page already open.
 * Layout: [name h1] / [tagline] / "Industry · Place · 40K followers · 201-500 employees" / ... Overview.
 */
export const linkedinCompanyAdapter: SiteAdapter = {
  id: 'linkedin-company',
  pageType: 'linkedin-company',
  kind: 'company',
  extract(doc, url, config) {
    const sel = config.adapters['linkedin-company']?.selectors ?? {};
    const main = doc.querySelector('main');
    const mainText = (main ? textOf(main).trim() : '') || readMainText(doc);

    const nameFromTitle = (doc.title || '').split(/\s+[|\-–]\s+/)[0]?.replace(/^\(\d+\)\s*/, '').trim();
    const name = firstText(doc, sel.name);

    // The tagline is the first sentence-like line after the name, before the "followers" line.
    const lines = (main ? textOf(main) : '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const nameIdx = name ? lines.indexOf(name) : -1;
    const metaIdx = lines.findIndex((l) => /followers/i.test(l) && l.includes('·'));
    const taglineLine = nameIdx >= 0 ? lines.slice(nameIdx + 1, metaIdx > nameIdx ? metaIdx : nameIdx + 4).find((l) => l.length > 15) : undefined;
    const meta = metaIdx >= 0 ? lines[metaIdx] : '';

    const page = new URL(url);
    const pageUrl = /^\/company\/[^/]+/.test(page.pathname) ? `${page.origin}${page.pathname.split('/').slice(0, 3).join('/')}/` : url;
    const website = findWebsite(doc, url);

    return {
      mainText,
      mainTextSource: main ? 'selector' : 'fallback',
      fields: {
        name: name ? field(name, 'selector') : field(nameFromTitle, 'fallback'),
        tagline: field(taglineLine, 'layout'),
        details: field(meta, 'layout'),
        website: field(website, 'layout'),
        companyUrl: field(pageUrl, 'selector'),
      },
    };
  },
};
