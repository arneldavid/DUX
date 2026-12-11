/** Small DOM helpers shared by the adapters. They work in a real page and in jsdom (no innerText). */

const BLOCK = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'BR', 'DD', 'DIV', 'DL', 'DT', 'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER',
  'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE',
  'TR', 'UL',
]);
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'IFRAME']);

/** Visible-ish text with line breaks at block boundaries. */
export function textOf(node: Node): string {
  const out: string[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      out.push(n.nodeValue ?? '');
    } else if (n.nodeType === 1) {
      const el = n as Element;
      if (SKIP.has(el.tagName.toUpperCase()) || el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') return;
      const block = BLOCK.has(el.tagName.toUpperCase());
      if (block) out.push('\n');
      el.childNodes.forEach(walk);
      if (block) out.push('\n');
    }
  };
  walk(node);
  return out.join('');
}

/** Tries each selector in order and returns the first element with text. Invalid selectors are skipped. */
export function firstMatch(doc: Document, selectors: string[] | undefined): Element | undefined {
  for (const sel of selectors ?? []) {
    try {
      for (const el of Array.from(doc.querySelectorAll(sel))) {
        if (textOf(el).trim() || el.getAttribute('content')) return el;
      }
    } catch {
      /* ignore a bad selector from user config */
    }
  }
  return undefined;
}

export function firstText(doc: Document, selectors: string[] | undefined): string {
  const el = firstMatch(doc, selectors);
  if (!el) return '';
  const meta = el.getAttribute('content');
  return (meta ?? textOf(el)).replace(/\s+/g, ' ').trim();
}

/** Absolute, de-duplicated links, at most `max` (spec section 7). */
export function collectLinks(doc: Document, baseUrl: string, max = 100): { href: string; text: string }[] {
  const seen = new Set<string>();
  const links: { href: string; text: string }[] = [];
  for (const a of Array.from(doc.querySelectorAll('a[href]'))) {
    let href: string;
    try {
      const u = new URL(a.getAttribute('href') ?? '', baseUrl);
      if (!/^https?:$/.test(u.protocol)) continue;
      u.hash = '';
      href = u.toString();
    } catch {
      continue;
    }
    if (seen.has(href)) continue;
    seen.add(href);
    links.push({ href, text: textOf(a).replace(/\s+/g, ' ').trim().slice(0, 120) });
    if (links.length >= max) break;
  }
  return links;
}

/** Reads schema.org JobPosting data, which many career pages embed (spec section 7, extraction layers). */
export interface JobPostingData {
  title?: string;
  company?: string;
  location?: string;
  workType?: string;
  description?: string;
  salary?: string;
  companyUrl?: string;
}

export function readJobPosting(doc: Document): JobPostingData | undefined {
  for (const s of Array.from(doc.querySelectorAll('script[type="application/ld+json"]'))) {
    let json: unknown;
    try {
      json = JSON.parse(s.textContent ?? '');
    } catch {
      continue;
    }
    const queue: unknown[] = Array.isArray(json) ? [...json] : [json];
    while (queue.length) {
      const item = queue.shift();
      if (!item || typeof item !== 'object') continue;
      const o = item as Record<string, unknown>;
      if (Array.isArray(o['@graph'])) queue.push(...o['@graph']);
      const type = o['@type'];
      if (type === 'JobPosting' || (Array.isArray(type) && type.includes('JobPosting'))) return parseJobPosting(o);
    }
  }
  return undefined;
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

function parseJobPosting(o: Record<string, unknown>): JobPostingData {
  const org = (o.hiringOrganization ?? {}) as Record<string, unknown>;
  const loc = (Array.isArray(o.jobLocation) ? o.jobLocation[0] : o.jobLocation) as Record<string, unknown> | undefined;
  const addr = (loc?.address ?? {}) as Record<string, unknown>;
  const place = [str(addr.addressLocality), str(addr.addressRegion), str(addr.addressCountry)].filter(Boolean).join(', ');
  const base = (o.baseSalary ?? {}) as Record<string, unknown>;
  const val = (base.value ?? {}) as Record<string, unknown>;
  const salary = [val.minValue, val.maxValue].filter((x) => x !== undefined).join(' - ');
  const html = str(o.description);
  let description: string | undefined;
  if (html) {
    // Descriptions are HTML; parse into an inert document so no script can run.
    const tmp = new DOMParser().parseFromString(html, 'text/html');
    description = textOf(tmp.body).trim() || undefined;
  }
  return {
    title: str(o.title),
    company: str(org.name),
    companyUrl: str(org.sameAs) ?? str(org.url),
    location: place || undefined,
    workType: str(o.jobLocationType) === 'TELECOMMUTE' ? 'Remote' : undefined,
    salary: salary ? `${salary}${str(base.currency) ? ' ' + str(base.currency) : ''}` : undefined,
    description,
  };
}

/** Maps free text such as "Hybrid" or "on site" to one of the tracker's work types. */
export function normalizeWorkType(text: string | undefined): 'Remote' | 'Hybrid' | 'On-site' | '' {
  const t = (text ?? '').toLowerCase();
  if (t.includes('remote') || t.includes('telecommute')) return 'Remote';
  if (t.includes('hybrid')) return 'Hybrid';
  if (/on[- ]?site/.test(t)) return 'On-site';
  return '';
}
