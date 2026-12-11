import { describe, expect, it, vi } from 'vitest';
import { ClaudeService, mapClaudeError } from './claude';
import { fetchWithRetry } from './http';

const json = (status: number, body: unknown = {}, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

describe('fetchWithRetry', () => {
  it('retries a 529 then succeeds', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(json(529)).mockResolvedValueOnce(json(200));
    const res = await fetchWithRetry('https://x', {}, { fetchImpl, baseDelayMs: 1 });
    expect(res.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
  it('does not retry a 401', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(401));
    expect((await fetchWithRetry('https://x', {}, { fetchImpl, baseDelayMs: 1 })).status).toBe(401);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it('reports offline after the retries run out', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(fetchWithRetry('https://x', {}, { fetchImpl, baseDelayMs: 1, maxRetries: 1 })).rejects.toMatchObject({ code: 'offline' });
  });
});

describe('Claude errors and key test', () => {
  it('maps status codes to friendly codes', () => {
    expect(mapClaudeError(401, {}).code).toBe('invalid_api_key');
    expect(mapClaudeError(401, { error: { message: 'CORS requests are not allowed for this Organization' } }).code).toBe('cors_blocked');
    expect(mapClaudeError(429, {}).code).toBe('rate_limited');
    expect(mapClaudeError(529, {}).code).toBe('overloaded');
  });
  it('refuses to call without a key', async () => {
    const fetchImpl = vi.fn();
    await expect(new ClaudeService({ fetchImpl }).testKey('')).rejects.toMatchObject({ code: 'no_api_key' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it('sends the key only in the x-api-key header', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { content: [], usage: { input_tokens: 1, output_tokens: 1 } }));
    await new ClaudeService({ fetchImpl }).testKey('sk-secret');
    const init = fetchImpl.mock.calls[0]![1] as RequestInit;
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('sk-secret');
    expect(String(init.body)).not.toContain('sk-secret');
  });
});
