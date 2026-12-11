import { normalizeWorkType, textOf } from './dom';

/**
 * Layout-based reader for LinkedIn job pages. LinkedIn's newer pages use generated class names that change,
 * so instead of CSS classes this follows the page's visible structure (spec section 7: adapters must fail gracefully):
 * [company link] / [job title] / "Location · 1 hour ago · ..." / chips (Remote, Full-time)
 * / optional "People you can reach out to" / "About the job" / description.
 * It only reads the page the user is already viewing.
 */
export interface LayoutJob {
  roleTitle: string;
  company: string;
  companyLink: string;
  location: string;
  workType: string;
  description: string;
  recruiterName: string;
  recruiterProfileUrl: string;
  recruiterTitle: string;
  companyAbout: string;
}

const HEADING = /^about the job$/i;
const POSTED = /\d+\s+(?:second|minute|hour|day|week|month|year)s?\s+ago/i;
const STOP = /^(about the company|meet the hiring team|company photos|similar jobs|people also viewed|job search faster with premium|activate premium)$/i;
const STOP_COMPANY = /^(similar jobs|people also viewed|job search faster with premium|meet the hiring team|company photos|learn more|show more)$/i;
const SHOW_TEXT = 4; // NodeFilter.SHOW_TEXT

function findHeading(doc: Document): Element | undefined {
  if (!doc.body) return undefined;
  const walker = doc.createTreeWalker(doc.body, SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (HEADING.test((n.nodeValue ?? '').trim()) && n.parentElement) return n.parentElement;
  }
  return undefined;
}

const linesOf = (el: Element): string[] =>
  textOf(el).split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);

const isPostedLine = (l: string) => l.includes('·') && POSTED.test(l) && l.length < 220;

function findPane(heading: Element, body: HTMLElement): Element | undefined {
  for (let el: Element | null = heading; el && el !== body; el = el.parentElement) {
    if (el.querySelector('a[href*="/company/"]') && linesOf(el).some(isPostedLine)) return el;
  }
  return undefined;
}

function findSection(heading: Element, pane: Element): Element | undefined {
  const headingLen = (heading.textContent ?? '').trim().length;
  for (let el: Element | null = heading; el && el !== pane; el = el.parentElement) {
    if ((el.textContent ?? '').trim().length > headingLen + 150) {
      return linesOf(el).some(isPostedLine) ? undefined : el;
    }
  }
  return undefined;
}

function absolute(href: string | null, base: string): string {
  try {
    return href ? new URL(href, base).toString() : '';
  } catch {
    return '';
  }
}

function parseRecruiter(pane: Element, url: string): { name: string; profileUrl: string; title: string } {
  const badNames = /^(view all|follow|message|connect|save|apply)$/i;
  for (const a of Array.from(pane.querySelectorAll('a[href*="/in/"]'))) {
    const name = textOf(a).replace(/\s+/g, ' ').trim();
    if (!name || name.length < 3 || name.length > 80 || badNames.test(name)) continue;
    const profileUrl = absolute(a.getAttribute('href'), url);
    if (!profileUrl) continue;

    const card = a.closest('li, article, section, div') as Element | null;
    const lines = linesOf(card ?? a).filter((l) => l !== name);
    const title =
      lines.find(
        (l) =>
          l.length > 6
          && l.length < 140
          && !/^(follow|message|connect)$/i.test(l)
          && !/people you can reach out to/i.test(l),
      ) ?? '';
    return { name, profileUrl, title };
  }
  return { name: '', profileUrl: '', title: '' };
}

function parseCompanyAbout(lines: string[]): string {
  const idx = Math.max(...lines.map((l, i) => (/^about the company$/i.test(l) ? i : -1)));
  if (idx < 0) return '';
  const out: string[] = [];
  let size = 0;
  for (const line of lines.slice(idx + 1)) {
    if (STOP_COMPANY.test(line)) break;
    if (line.length < 2 || /^(…\s*more|show more|learn more)$/i.test(line)) continue;
    out.push(line);
    size += line.length;
    if (size >= 1200) break;
  }
  return out.join('\n').trim();
}

export function readLinkedinLayout(doc: Document, url: string): LayoutJob | undefined {
  if (!doc.body) return undefined;
  const heading = findHeading(doc);
  if (!heading) return undefined;
  const pane = findPane(heading, doc.body);
  if (!pane) return undefined;

  const lines = linesOf(pane);
  const posted = lines.findIndex(isPostedLine);
  const headingIdx = lines.findIndex((l) => HEADING.test(l));

  const h1 = Array.from(pane.querySelectorAll('h1')).map((e) => textOf(e).replace(/\s+/g, ' ').trim()).find(Boolean);
  const roleTitle = h1 || (posted > 0 ? lines[posted - 1] ?? '' : '');

  const link = Array.from(pane.querySelectorAll('a[href*="/company/"]')).find((a) => textOf(a).trim());
  const company = link ? textOf(link).replace(/\s+/g, ' ').trim() : '';
  const companyLink = absolute((link ?? pane.querySelector('a[href*="/company/"]'))?.getAttribute('href') ?? null, url);

  const location = (lines[posted] ?? '').split('·')[0]!.trim();
  const chips = lines.slice(posted + 1, headingIdx > posted ? headingIdx : posted + 12).filter((l) => l.length <= 20);
  const workType = chips.map((c) => normalizeWorkType(c)).find(Boolean) ?? '';

  let descLines: string[];
  const section = findSection(heading, pane);
  if (section) {
    descLines = linesOf(section).filter((l) => !HEADING.test(l));
  } else {
    descLines = [];
    let size = 0;
    for (const l of lines.slice(headingIdx + 1)) {
      if (size > 300 && STOP.test(l)) break;
      descLines.push(l);
      size += l.length;
    }
  }

  const recruiter = parseRecruiter(pane, url);
  const companyAbout = parseCompanyAbout(lines);
  return {
    roleTitle,
    company,
    companyLink,
    location,
    workType,
    description: descLines.join('\n'),
    recruiterName: recruiter.name,
    recruiterProfileUrl: recruiter.profileUrl,
    recruiterTitle: recruiter.title,
    companyAbout,
  };
}
