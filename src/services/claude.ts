import { ANTHROPIC_VERSION, CLAUDE_API_URL, KEY_TEST_MODEL } from '../shared/constants';
import { DuxError } from '../shared/errors';
import { fetchWithRetry, type HttpOptions } from './http';

/**
 * Low-level Claude client. Runs only in the background worker.
 * Docs: https://platform.claude.com/docs/en/api/messages and /api/errors
 * (error body: {"type":"error","error":{"type","message"}}; 401 invalid key, 429 rate limit, 529 overloaded).
 */
export interface ClaudeRequest {
  model: string;
  max_tokens: number;
  messages: { role: 'user' | 'assistant'; content: string }[];
  system?: string;
}
export interface ClaudeResponse {
  content: { type: string; text?: string }[];
  usage: { input_tokens: number; output_tokens: number };
}

export function mapClaudeError(status: number, body: unknown): DuxError {
  const msg = (body as { error?: { message?: string } } | undefined)?.error?.message ?? '';
  if (status === 401) {
    // Orgs with some data-policy settings block browser calls even with a valid key.
    if (/CORS requests are not allowed/i.test(msg)) {
      return new DuxError('cors_blocked', "Your Claude organisation doesn't allow calls from a browser extension.");
    }
    return new DuxError('invalid_api_key', 'Claude did not accept this API key. Check it in Settings.');
  }
  if (status === 429) return new DuxError('rate_limited', 'Claude is rate-limiting requests (or your spend limit was reached). Try again soon.');
  if (status === 529 || status === 503) return new DuxError('overloaded', 'Claude is busy right now. Try again in a moment.');
  if (status === 400) return new DuxError('bad_request', 'Claude could not process that request.');
  return new DuxError('unknown', `Claude returned an error (${status}).`);
}

export class ClaudeService {
  constructor(private readonly http: HttpOptions = {}) {}

  async send(apiKey: string, req: ClaudeRequest): Promise<ClaudeResponse> {
    if (!apiKey) throw new DuxError('no_api_key', 'Add your Claude API key in Settings first.');
    const res = await fetchWithRetry(
      CLAUDE_API_URL,
      {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
          'content-type': 'application/json',
          // Required for calls straight from a browser extension (documented under Authentication).
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify(req),
      },
      this.http,
    );
    const body: unknown = await res.json().catch(() => undefined);
    if (!res.ok) throw mapClaudeError(res.status, body);
    return body as ClaudeResponse;
  }

  /** Cheapest possible call to prove the key works. */
  async testKey(apiKey: string): Promise<void> {
    await this.send(apiKey, { model: KEY_TEST_MODEL, max_tokens: 8, messages: [{ role: 'user', content: 'Hi' }] });
  }
}
