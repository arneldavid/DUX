import { CaptureResultSchema, type CaptureKind, type CaptureResult } from './types';
import { anyMatch, type CaptureConfig } from './config';
import { cleanText } from './clean';
import { collectLinks, textOf } from './dom';
import { detectPageType } from './detect';
import { ADAPTERS } from './registry';
import { allowedKinds } from './pageInfo';

/**
 * CaptureService: turns the open page into a validated CaptureResult (spec section 7).
 * Pure: takes a Document, so it runs in the injected script and in tests with saved HTML.
 */
export function runCapture(doc: Document, url: string, kind: CaptureKind, config: CaptureConfig): CaptureResult {
  const pageType = detectPageType(url, config);
  if (!allowedKinds(pageType).includes(kind)) {
    // The background also checks this; repeated here so the script can never run on the wrong page (spec rule 1).
    throw new Error(`Capture "${kind}" is not available on a ${pageType} page.`);
  }
  const adapter = ADAPTERS.find((a) => a.pageType === pageType && a.kind === kind);
  if (!adapter) throw new Error('No adapter for this page.');

  const out = adapter.extract(doc, url, config);
  const { text, truncated } = cleanText(out.mainText, config.maxChars);

  const fields = Object.fromEntries(
    Object.entries(out.fields).map(([k, f]) => [k, { ...f, value: f.value.replace(/\s+/g, ' ').trim() }]),
  );

  const bodyText = doc.body ? textOf(doc.body).slice(0, 30_000) : '';
  const closed = kind === 'job' && anyMatch(config.closedJobPatterns, `${bodyText}\n${text}`);

  const warnings: string[] = [];
  if (kind === 'job') {
    if (!text) warnings.push('No job description was found on this page. Select the text and paste it in by hand.');
    else if (text.length < config.minTextChars) warnings.push('Very little text was found. Check it below, or paste the description in by hand.');
    if (closed) warnings.push('This job may no longer be accepting applications. Check before you spend time on a letter.');
  }
  if (truncated) warnings.push(`The page was long, so only the first ${config.maxChars.toLocaleString()} characters were kept.`);

  return CaptureResultSchema.parse({
    pageType,
    adapterId: adapter.id,
    url,
    pageTitle: (doc.title || '').trim(),
    mainText: text,
    mainTextSource: out.mainTextSource,
    truncated,
    links: collectLinks(doc, url),
    fields,
    closed,
    warnings,
  });
}
