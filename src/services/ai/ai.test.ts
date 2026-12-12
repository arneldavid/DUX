import { describe, expect, it, vi } from 'vitest';
import { fetchWithRetry } from '../http';
import { AnthropicClient } from './anthropic';
import { mapAiError } from './errors';
import { AiService, stripReasoning } from './index';
import { OpenAiCompatibleClient } from './openaiCompatible';
import type { AiRequest } from './types';

const sse = (events: string[], status = 200) =>
  new Response(events.map((e) => `${e}\n\n`).join(''), { status, headers: { 'content-type': 'text/event-stream' } });
const json = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
const req: AiRequest = { model: 'm', system: 'sys', messages: [{ role: 'user', content: 'hi' }], maxTokens: 500 };
const sentBody = (f: ReturnType<typeof vi.fn>) => JSON.parse(String((f.mock.calls[0]![1] as RequestInit).body));
const sentHeaders = (f: ReturnType<typeof vi.fn>) => (f.mock.calls[0]![1] as RequestInit).headers as Record<string, string>;

describe('fetchWithRetry', () => {
  it('retries a 529 then succeeds', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(json(529)).mockResolvedValueOnce(json(200));
    expect((await fetchWithRetry('https://x', {}, { fetchImpl, baseDelayMs: 1 })).status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
  it('does not retry a 401', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(401));
    expect((await fetchWithRetry('https://x', {}, { fetchImpl, baseDelayMs: 1 })).status).toBe(401);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it('reports offline without retrying when network retries are off', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(fetchWithRetry('https://x', {}, { fetchImpl, retryNetworkErrors: false })).rejects.toMatchObject({ code: 'offline' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('Anthropic client', () => {
  it('streams text and usage, sends effort and clamps temperature to 0-1', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(sse([
      'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":12,"output_tokens":1}}}',
      'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hello "}}',
      'event: ping\ndata: {"type":"ping"}',
      'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"world"}}',
      'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":7}}',
    ]));
    const res = await new AnthropicClient({ fetchImpl }).complete({ provider: 'anthropic', apiKey: 'sk-secret' }, { ...req, temperature: 1.5, effort: 'medium' });
    expect(res).toEqual({ text: 'Hello world', usage: { inputTokens: 12, outputTokens: 7 }, finishReason: 'stop' });
    const body = sentBody(fetchImpl);
    expect(body).toMatchObject({ model: 'm', max_tokens: 500, system: 'sys', stream: true, temperature: 1, output_config: { effort: 'medium' } });
    expect(sentHeaders(fetchImpl)['x-api-key']).toBe('sk-secret');
    expect(JSON.stringify(body)).not.toContain('sk-secret');
  });

  it('omits optional parameters when not set', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(sse([]));
    await new AnthropicClient({ fetchImpl }).complete({ provider: 'anthropic', apiKey: 'k' }, req);
    const body = sentBody(fetchImpl);
    expect(body).not.toHaveProperty('temperature');
    expect(body).not.toHaveProperty('output_config');
  });

  it('refuses to call without a key', async () => {
    const fetchImpl = vi.fn();
    await expect(new AnthropicClient({ fetchImpl }).test({ provider: 'anthropic', apiKey: '' })).rejects.toMatchObject({ code: 'no_api_key' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('OpenAI-compatible client', () => {
  const chunks = [
    'data: {"choices":[{"delta":{"role":"assistant","content":""}}]}',
    ': OPENROUTER PROCESSING',
    'data: {"choices":[{"delta":{"content":"Hi "}}]}',
    'data: {"choices":[{"delta":{"content":"there"},"finish_reason":"stop"}]}',
    'data: {"choices":[],"usage":{"prompt_tokens":20,"completion_tokens":5,"cost":0.0004}}',
    'data: [DONE]',
  ];

  it('OpenAI: uses max_completion_tokens, reasoning_effort, include_usage and Bearer auth', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(sse(chunks));
    const res = await new OpenAiCompatibleClient({ fetchImpl }).complete({ provider: 'openai', apiKey: 'sk-o' }, { ...req, effort: 'low', temperature: 0.7 });
    expect(fetchImpl.mock.calls[0]![0]).toBe('https://api.openai.com/v1/chat/completions');
    const body = sentBody(fetchImpl);
    expect(body).toMatchObject({ max_completion_tokens: 500, reasoning_effort: 'low', temperature: 0.7, stream_options: { include_usage: true } });
    expect(body).not.toHaveProperty('max_tokens');
    expect(body.messages[0]).toEqual({ role: 'system', content: 'sys' });
    expect(sentHeaders(fetchImpl).authorization).toBe('Bearer sk-o');
    expect(res.text).toBe('Hi there');
    expect(res.usage).toMatchObject({ inputTokens: 20, outputTokens: 5 });
  });

  it('OpenRouter: uses max_tokens and reasoning.effort, reports cost, skips keep-alive comments', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(sse(chunks));
    const res = await new OpenAiCompatibleClient({ fetchImpl }).complete({ provider: 'openrouter', apiKey: 'sk-or' }, { ...req, effort: 'high' });
    expect(fetchImpl.mock.calls[0]![0]).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(sentBody(fetchImpl)).toMatchObject({ max_tokens: 500, reasoning: { effort: 'high', exclude: true } });
    expect(res).toEqual({ text: 'Hi there', usage: { inputTokens: 20, outputTokens: 5, costUsd: 0.0004 }, finishReason: 'stop' });
  });

  it('OpenRouter: a mid-stream error chunk becomes a friendly error', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(sse(['data: {"error":{"code":502,"message":"Provider disconnected"},"choices":[{"delta":{"content":""},"finish_reason":"error"}]}']));
    await expect(new OpenAiCompatibleClient({ fetchImpl }).complete({ provider: 'openrouter', apiKey: 'k' }, req)).rejects.toMatchObject({ code: 'overloaded' });
  });

  it('LM Studio: uses the local address, no key needed, never sends reasoning parameters', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(sse(chunks));
    await new OpenAiCompatibleClient({ fetchImpl }).complete({ provider: 'lmstudio', apiKey: '', baseUrl: 'localhost:1234' }, { ...req, effort: 'high' });
    expect(fetchImpl.mock.calls[0]![0]).toBe('http://localhost:1234/v1/chat/completions');
    expect(sentHeaders(fetchImpl)).not.toHaveProperty('authorization');
    const body = sentBody(fetchImpl);
    expect(body).not.toHaveProperty('reasoning');
    expect(body).not.toHaveProperty('reasoning_effort');
  });

  it('LM Studio offline gives a how-to-fix message', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(new OpenAiCompatibleClient({ fetchImpl }).test({ provider: 'lmstudio', apiKey: '', baseUrl: 'http://localhost:1234/v1' }))
      .rejects.toThrow(/start the server/);
  });

  it('OpenRouter key test calls /key and OpenAI test filters chat models', async () => {
    const orFetch = vi.fn().mockResolvedValue(json(200, { data: { label: 'x' } }));
    await new OpenAiCompatibleClient({ fetchImpl: orFetch }).test({ provider: 'openrouter', apiKey: 'k' });
    expect(orFetch.mock.calls[0]![0]).toBe('https://openrouter.ai/api/v1/key');
    const oaFetch = vi.fn().mockResolvedValue(json(200, { data: [{ id: 'gpt-5.4-mini' }, { id: 'dall-e-3' }, { id: 'o4-mini' }] }));
    expect((await new OpenAiCompatibleClient({ fetchImpl: oaFetch }).test({ provider: 'openai', apiKey: 'k' })).models).toEqual(['gpt-5.4-mini', 'o4-mini']);
  });
});

describe('stream failures', () => {
  it('turns a total-time abort during streaming into a friendly timeout', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n'));
        c.error(new DOMException('signal timed out', 'TimeoutError'));
      },
    });
    const fetchImpl = vi.fn().mockResolvedValue(new Response(body, { status: 200 }));
    await expect(new OpenAiCompatibleClient({ fetchImpl }).complete({ provider: 'openai', apiKey: 'k' }, req))
      .rejects.toMatchObject({ code: 'timeout' });
  });
});

describe('errors and output cleanup', () => {
  it('maps status codes to friendly codes', () => {
    expect(mapAiError('anthropic', 401, {}).code).toBe('invalid_api_key');
    expect(mapAiError('anthropic', 401, { error: { message: 'CORS requests are not allowed for this Organization' } }).code).toBe('cors_blocked');
    expect(mapAiError('openrouter', 402, { error: { message: 'Insufficient credits' } }).code).toBe('no_credits');
    expect(mapAiError('openai', 429, { error: { message: 'You exceeded your current quota' } }).code).toBe('no_credits');
    expect(mapAiError('openai', 404, {}, 'gpt-x').message).toContain('"gpt-x"');
    expect(mapAiError('openai', 400, { error: { message: 'Unsupported value: temperature' } }).message).toContain('Unsupported value');
  });

  it('removes inline reasoning blocks from local models', async () => {
    expect(stripReasoning('<think>plan…</think>\nDear Sam,')).toBe('Dear Sam,');
    const fetchImpl = vi.fn().mockResolvedValue(sse(['data: {"choices":[{"delta":{"content":"<think>x</think>Letter"}}]}', 'data: [DONE]']));
    const res = await new AiService({ fetchImpl }).complete({ provider: 'lmstudio', apiKey: '', baseUrl: 'http://localhost:1234' }, req);
    expect(res.text).toBe('Letter');
  });
});
