import { CaptureResultSchema, type CaptureKind, type CaptureResult, type PageType, type ScriptOutput } from './types';
import { resolveCaptureConfig, type CaptureConfig } from './config';
import { detectPageType, guessCompanyWebsite } from './detect';
import { allowedKinds } from './pageInfo';
import { DuxError } from '../../shared/errors';

/** Background-side half of capture: checks the page, injects the script, reads the result back. */
export async function activeTabInfo(config: CaptureConfig = resolveCaptureConfig()): Promise<{ url: string; domain: string; pageType: PageType; tabId?: number }> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const url = tab?.url ?? '';
  let domain = '';
  try { domain = new URL(url).hostname.replace(/^www\./, ''); } catch { /* not a normal web page */ }
  return { url, domain, pageType: detectPageType(url, config), tabId: tab?.id };
}

export async function captureActiveTab(kind: CaptureKind, maxChars?: number): Promise<CaptureResult> {
  const config = resolveCaptureConfig({ maxChars });
  const { pageType, tabId } = await activeTabInfo(config);
  if (tabId === undefined || !allowedKinds(pageType).includes(kind)) {
    throw new DuxError('cannot_capture', "This page can't be captured. Open a job post (or the recruiter's profile) and try again.");
  }
  const target = { tabId };
  try {
    await chrome.scripting.executeScript({
      target,
      func: (input: unknown) => { (globalThis as Record<string, unknown>).__duxCaptureInput = input; },
      args: [{ kind, config }],
    });
    await chrome.scripting.executeScript({ target, files: ['/capture.js'] });
    const [read] = await chrome.scripting.executeScript({
      target,
      func: () => {
        const g = globalThis as Record<string, unknown>;
        const out = g.__duxCaptureOutput;
        delete g.__duxCaptureInput;
        delete g.__duxCaptureOutput;
        return out;
      },
    });
    const out = read?.result as ScriptOutput | undefined;
    if (!out) throw new Error('empty');
    if (!out.ok) throw new DuxError('cannot_capture', "Couldn't read this page. Try again, or paste the text in by hand.");
    return CaptureResultSchema.parse(out.result);
  } catch (e) {
    if (e instanceof DuxError) throw e;
    // The browser's own wording (e.g. missing host permission) is safe to show and makes problems much easier to diagnose.
    const reason = e instanceof Error ? e.message : '';
    throw new DuxError('no_access', `DUX isn't allowed to read this page yet.${reason ? ` (${reason})` : ''}`);
  }
}

export { guessCompanyWebsite };


