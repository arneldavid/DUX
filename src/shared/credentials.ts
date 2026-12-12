/**
 * Quick format checks for pasted keys and IDs, run before saving so an obvious mix-up
 * (for example an Airtable Base ID pasted into the token field) is caught straight away.
 * Formats from the docs: Airtable tokens start with "pat" and base IDs with "app"
 * (https://airtable.com/developers/web/api/authentication, https://support.airtable.com/docs/finding-airtable-ids);
 * Anthropic keys start with "sk-ant-", OpenRouter keys with "sk-or-", OpenAI keys with "sk-".
 */
import type { ProviderId } from './providers';

export type CredentialKind = 'airtableToken' | 'airtableBaseId' | ProviderId;

/** Returns a friendly message when the value clearly doesn't fit, otherwise null. */
export function credentialProblem(kind: CredentialKind, raw: string): string | null {
  const v = raw.trim();
  if (!v) return 'Paste a value first.';
  if (/\s/.test(v)) return 'This contains spaces or line breaks. Copy just the value and try again.';

  const looksBaseId = /^app[A-Za-z0-9]{14}$/.test(v);
  const looksAirtableToken = /^pat[A-Za-z0-9]{14}\./.test(v) || /^pat[A-Za-z0-9.]{20,}$/.test(v);

  switch (kind) {
    case 'airtableToken':
      if (looksBaseId) return 'That looks like a Base ID (it starts with "app"). Paste it in the Base ID field; the token starts with "pat".';
      if (!v.startsWith('pat')) return 'Airtable personal access tokens start with "pat". Create one at airtable.com/create/tokens.';
      return null;
    case 'airtableBaseId':
      if (looksAirtableToken) return 'That looks like a token (it starts with "pat"). Paste it in the token field; the Base ID starts with "app".';
      if (/airtable\.com/i.test(v)) return null; // a base URL is accepted and converted, see normalizeBaseId
      if (!looksBaseId) return 'A Base ID starts with "app" followed by 14 letters or numbers, for example appAbC123dEf456gH.';
      return null;
    case 'anthropic':
      if (looksAirtableToken || looksBaseId) return 'That looks like an Airtable value, not a Claude key.';
      if (!v.startsWith('sk-ant-')) return 'Claude API keys start with "sk-ant-". Copy the key from platform.claude.com.';
      return null;
    case 'openrouter':
      if (looksAirtableToken || looksBaseId) return 'That looks like an Airtable value, not an OpenRouter key.';
      if (v.startsWith('sk-ant-')) return 'That looks like a Claude key. Paste it in the Claude section instead.';
      if (!v.startsWith('sk-or-')) return 'OpenRouter keys start with "sk-or-". Copy the key from openrouter.ai/keys.';
      return null;
    case 'openai':
      if (looksAirtableToken || looksBaseId) return 'That looks like an Airtable value, not an OpenAI key.';
      if (v.startsWith('sk-ant-')) return 'That looks like a Claude key. Paste it in the Claude section instead.';
      if (v.startsWith('sk-or-')) return 'That looks like an OpenRouter key. Paste it in the OpenRouter section instead.';
      if (!v.startsWith('sk-')) return 'OpenAI API keys start with "sk-". Copy the key from platform.openai.com.';
      return null;
    case 'lmstudio':
      // LM Studio tokens have no documented fixed prefix.
      if (looksAirtableToken || looksBaseId) return 'That looks like an Airtable value, not an LM Studio token.';
      return null;
  }
}

/** Accepts a Base ID or a full airtable.com URL and returns just the "app…" ID (or the trimmed input). */
export function normalizeBaseId(raw: string): string {
  const v = raw.trim();
  const m = /\b(app[A-Za-z0-9]{14})\b/.exec(v);
  return m ? m[1]! : v;
}
