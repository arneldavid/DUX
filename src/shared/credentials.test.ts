import { describe, expect, it } from 'vitest';
import { toError } from '../services/airtable';
import { credentialProblem, normalizeBaseId } from './credentials';

const TOKEN = 'patAbC123dEf456gH.0123456789abcdef0123456789abcdef';
const BASE = 'appAbC123dEf456gH';

describe('credential format checks', () => {
  it('catches a Base ID pasted as the Airtable token, and the reverse', () => {
    expect(credentialProblem('airtableToken', BASE)).toMatch(/Base ID/);
    expect(credentialProblem('airtableBaseId', TOKEN)).toMatch(/token/);
    expect(credentialProblem('airtableToken', TOKEN)).toBeNull();
    expect(credentialProblem('airtableBaseId', BASE)).toBeNull();
  });

  it('catches keys pasted into the wrong provider', () => {
    expect(credentialProblem('openai', 'sk-ant-abc123')).toMatch(/Claude/);
    expect(credentialProblem('openai', 'sk-or-v1-abc')).toMatch(/OpenRouter/);
    expect(credentialProblem('anthropic', 'sk-proj-abc')).toMatch(/sk-ant-/);
    expect(credentialProblem('openrouter', TOKEN)).toMatch(/Airtable/);
    expect(credentialProblem('openai', 'sk-proj-abc')).toBeNull();
    expect(credentialProblem('anthropic', 'sk-ant-api03-abc')).toBeNull();
    expect(credentialProblem('lmstudio', 'anything-goes')).toBeNull();
  });

  it('rejects values with spaces or line breaks', () => {
    expect(credentialProblem('openai', 'sk-abc def')).toMatch(/spaces/);
  });

  it('pulls the Base ID out of a pasted Airtable URL', () => {
    expect(normalizeBaseId(`https://airtable.com/${BASE}/tblXyz/viwAbc`)).toBe(BASE);
    expect(normalizeBaseId(`  ${BASE} `)).toBe(BASE);
  });
});

describe('Airtable errors', () => {
  it('explains 401, 403 and 404 differently', () => {
    expect(toError(new Response(null, { status: 401 }), 'x').message).toMatch(/did not accept the token/);
    expect(toError(new Response(null, { status: 403 }), 'x').message).toMatch(/scopes/);
    expect(toError(new Response(null, { status: 404 }), 'No base').message).toBe('No base');
  });

  it('shows Airtable detail for 422 unknown fields', () => {
    const msg = toError(
      new Response(null, { status: 422 }),
      'Could not write.',
      { error: { type: 'INVALID_REQUEST_UNKNOWN', message: 'Unknown field name: "Company profile"' } },
    ).message;
    expect(msg).toMatch(/Unknown field name/);
    expect(msg).toMatch(/Add the missing field/);
  });
});
