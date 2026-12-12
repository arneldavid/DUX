import { DuxError } from '../../shared/errors';
import { PROVIDER_INFO, type ProviderId } from '../../shared/providers';

/** Pulls the human-readable message out of the error bodies the providers use. */
export function providerMessage(body: unknown): string {
  const b = body as { error?: { message?: unknown; metadata?: { raw?: unknown } } | string; message?: unknown } | undefined;
  if (!b) return '';
  if (typeof b.error === 'string') return b.error;
  const raw = b.error?.metadata?.raw;
  const msg = b.error?.message ?? b.message ?? '';
  const text = typeof msg === 'string' ? msg : '';
  // OpenRouter wraps the upstream provider's reason in metadata.raw.
  const extra = typeof raw === 'string' && raw && !text.includes(raw) ? ` (${raw})` : '';
  return `${text}${extra}`.replace(/\s+/g, ' ').trim().slice(0, 240);
}

/**
 * Turns an HTTP error into a short, friendly message.
 * Docs: Anthropic https://platform.claude.com/docs/en/api/errors, OpenAI https://developers.openai.com/api/docs/guides/error-codes,
 * OpenRouter https://openrouter.ai/docs/api_reference/errors (402 = out of credits).
 */
export function mapAiError(provider: ProviderId, status: number, body: unknown, model?: string): DuxError {
  const name = PROVIDER_INFO[provider].label;
  const detail = providerMessage(body);
  const withDetail = (s: string) => (detail ? `${s} ${name} said: "${detail}"` : s);

  if (status === 401 || status === 403) {
    if (/CORS requests are not allowed/i.test(detail)) {
      return new DuxError('cors_blocked', "Your Claude organisation doesn't allow calls from a browser extension.");
    }
    if (provider === 'lmstudio') {
      return new DuxError('invalid_api_key', 'LM Studio requires an API token. Add it in Settings → AI providers → LM Studio.');
    }
    return new DuxError('invalid_api_key', `${name} did not accept this API key. Check it in Settings.`);
  }
  if (status === 402) return new DuxError('no_credits', withDetail(`Your ${name} account is out of credits.`));
  if (status === 404 || /model.{0,40}(not found|does not exist|not loaded|invalid)/i.test(detail)) {
    const m = model ? `"${model}"` : 'that model';
    const hint = provider === 'lmstudio' ? ' Make sure the model is downloaded in LM Studio and the ID matches.' : ' Check the model ID in Settings.';
    return new DuxError('model_not_found', `${name} can't find ${m}.${hint}`);
  }
  if (status === 429) {
    if (/quota|billing|credit/i.test(detail)) return new DuxError('no_credits', withDetail(`Your ${name} account has no credit left.`));
    return new DuxError('rate_limited', `${name} is rate-limiting requests (or a spend limit was reached). Try again soon.`);
  }
  if (status === 529 || status === 503 || status === 502 || status === 500) {
    return new DuxError('overloaded', `${name} is busy right now. Try again in a moment.`);
  }
  if (status === 400 || status === 422) {
    return new DuxError('bad_request', withDetail(`${name} rejected the request. A model setting (temperature, effort or max tokens) may not be supported by this model.`));
  }
  return new DuxError('unknown', withDetail(`${name} returned an error (${status}).`));
}
