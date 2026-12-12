import { HTTP } from '../shared/constants';
import { DuxError } from '../shared/errors';
import { sleep } from '../shared/utils';

export interface HttpOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  /** Retry after a timeout or network failure. Off for AI calls, which are slow and would multiply the wait. */
  retryNetworkErrors?: boolean;
}

/**
 * Shared fetch with timeout and retry/backoff for 429, 5xx and 529 (overloaded).
 * Honours the retry-after header when present. Returns the final Response (which may be an error status);
 * callers turn that into a friendly DuxError.
 */
export async function fetchWithRetry(url: string, init: RequestInit, opts: HttpOptions = {}): Promise<Response> {
  const doFetch = opts.fetchImpl ?? fetch;
  const max = opts.maxRetries ?? HTTP.maxRetries;
  const base = opts.baseDelayMs ?? HTTP.baseDelayMs;
  for (let attempt = 0; ; attempt++) {
    let res: Response | undefined;
    try {
      res = await doFetch(url, { ...init, signal: AbortSignal.timeout(opts.timeoutMs ?? HTTP.timeoutMs) });
    } catch (e) {
      const timedOut = e instanceof DOMException && e.name === 'TimeoutError';
      if (attempt >= max || opts.retryNetworkErrors === false) {
        throw timedOut
          ? new DuxError('timeout', 'The request took too long. Please try again.')
          : new DuxError('offline', "Can't reach the server. Check your internet connection.");
      }
    }
    if (res) {
      const retryable = res.status === 429 || res.status === 529 || res.status >= 500;
      if (!retryable || attempt >= max) return res;
      const ra = Number(res.headers.get('retry-after'));
      await sleep(ra > 0 ? ra * 1000 : base * 2 ** attempt);
    } else {
      await sleep(base * 2 ** attempt);
    }
  }
}
