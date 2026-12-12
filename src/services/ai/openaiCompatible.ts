import { AI_HTTP } from '../../shared/constants';
import { DuxError } from '../../shared/errors';
import { API_BASE, PROVIDER_INFO, normalizeBaseUrl, type ProviderId } from '../../shared/providers';
import { fetchWithRetry, type HttpOptions } from '../http';
import { readSse } from '../sse';
import { mapAiError } from './errors';
import type { AiClient, AiConnection, AiRequest, AiResponse } from './types';

type CompatProvider = Exclude<ProviderId, 'anthropic'>;

/**
 * One client for the three providers that speak the OpenAI Chat Completions format.
 * Differences handled here (checked against each provider's docs):
 * - OpenAI: `max_completion_tokens` (max_tokens is deprecated and rejected by reasoning models), `reasoning_effort`,
 *   usage in the last stream chunk only with stream_options.include_usage.
 *   https://developers.openai.com/api/reference/resources/chat
 * - OpenRouter: `max_tokens`, `reasoning: { effort }`, usage (with cost) in the last chunk, ": OPENROUTER PROCESSING"
 *   keep-alive comments, mid-stream errors as a chunk with an `error` field.
 *   https://openrouter.ai/docs/api_reference/parameters, https://openrouter.ai/docs/api_reference/streaming
 * - LM Studio: local server, `max_tokens`, optional Bearer token. https://lmstudio.ai/docs/developer/openai-compat
 */
export class OpenAiCompatibleClient implements AiClient {
  constructor(private readonly http: HttpOptions = {}) {}

  static baseUrl(conn: AiConnection): string {
    if (conn.provider === 'lmstudio') {
      const url = normalizeBaseUrl(conn.baseUrl ?? '');
      if (!url) throw new DuxError('bad_request', 'The LM Studio server address is not valid. Fix it in Settings → AI providers.');
      return url;
    }
    return API_BASE[conn.provider as 'openai' | 'openrouter'];
  }

  private headers(conn: AiConnection): Record<string, string> {
    const info = PROVIDER_INFO[conn.provider];
    if (info.requiresKey && !conn.apiKey) throw new DuxError('no_api_key', `Add your ${info.keyLabel} in Settings → AI providers first.`);
    const h: Record<string, string> = { 'content-type': 'application/json' };
    if (conn.apiKey) h.authorization = `Bearer ${conn.apiKey}`;
    if (conn.provider === 'openrouter') {
      // Optional attribution headers (https://openrouter.ai/docs/api_reference/overview#headers).
      h['X-Title'] = 'DUX';
    }
    return h;
  }

  static body(provider: CompatProvider, req: AiRequest): Record<string, unknown> {
    const body: Record<string, unknown> = {
      model: req.model,
      messages: [{ role: 'system', content: req.system }, ...req.messages],
      stream: true,
    };
    if (provider === 'openai') {
      body.max_completion_tokens = req.maxTokens;
      body.stream_options = { include_usage: true };
    } else {
      body.max_tokens = req.maxTokens;
    }
    if (req.temperature !== null && req.temperature !== undefined) {
      body.temperature = Math.min(PROVIDER_INFO[provider].temperatureMax, Math.max(0, req.temperature));
    }
    if (req.effort) {
      if (provider === 'openai') body.reasoning_effort = req.effort;
      else if (provider === 'openrouter') body.reasoning = { effort: req.effort, exclude: true };
    }
    return body;
  }

  private timeouts(provider: ProviderId): HttpOptions {
    // A local model may need a while to load into memory before the first token.
    return { timeoutMs: AI_HTTP.totalTimeoutMs, maxRetries: provider === 'lmstudio' ? 0 : AI_HTTP.maxRetries, retryNetworkErrors: false };
  }

  private offline(conn: AiConnection, e: unknown): never {
    if (conn.provider === 'lmstudio' && e instanceof DuxError && e.code === 'offline') {
      throw new DuxError(
        'offline',
        "Can't reach LM Studio. Open LM Studio, start the server (Developer tab → Status: Running), and check the address in Settings.",
      );
    }
    throw e;
  }

  async complete(conn: AiConnection, req: AiRequest): Promise<AiResponse> {
    const provider = conn.provider as CompatProvider;
    let res: Response;
    try {
      res = await fetchWithRetry(
        `${OpenAiCompatibleClient.baseUrl(conn)}/chat/completions`,
        { method: 'POST', headers: this.headers(conn), body: JSON.stringify(OpenAiCompatibleClient.body(provider, req)) },
        { ...this.timeouts(provider), ...this.http },
      );
    } catch (e) {
      this.offline(conn, e);
    }
    if (!res.ok) throw mapAiError(provider, res.status, await res.json().catch(() => undefined), req.model);
    if (!res.body) throw new DuxError('unknown', `${PROVIDER_INFO[provider].label} sent an empty response.`);

    let text = '';
    let inputTokens = 0;
    let outputTokens = 0;
    let costUsd: number | undefined;
    let finish = '';
    for await (const ev of readSse(res.body, this.http.timeoutMs ?? AI_HTTP.idleTimeoutMs)) {
      if (ev.data.trim() === '[DONE]') break;
      let data: Record<string, any>;
      try {
        data = JSON.parse(ev.data);
      } catch {
        continue;
      }
      if (data.error) {
        const code = Number(data.error.code);
        throw mapAiError(provider, Number.isFinite(code) && code >= 400 ? code : 500, data, req.model);
      }
      const choice = data.choices?.[0];
      if (typeof choice?.delta?.content === 'string') text += choice.delta.content;
      if (choice?.finish_reason) finish = String(choice.finish_reason);
      if (data.usage) {
        inputTokens = Number(data.usage.prompt_tokens ?? inputTokens);
        outputTokens = Number(data.usage.completion_tokens ?? outputTokens);
        if (typeof data.usage.cost === 'number') costUsd = data.usage.cost;
      }
    }
    return {
      text,
      usage: { inputTokens, outputTokens, ...(costUsd !== undefined ? { costUsd } : {}) },
      finishReason: finish === 'length' ? 'length' : finish === 'stop' ? 'stop' : 'other',
    };
  }

  async test(conn: AiConnection): Promise<{ models: string[] }> {
    const provider = conn.provider as CompatProvider;
    // OpenRouter's model list is public, so it can't prove a key works; /key does (https://openrouter.ai/docs/api/api-reference/api-keys/get-current-api-key).
    const path = provider === 'openrouter' ? '/key' : '/models';
    let res: Response;
    try {
      res = await fetchWithRetry(
        `${OpenAiCompatibleClient.baseUrl(conn)}${path}`,
        { method: 'GET', headers: this.headers(conn) },
        { timeoutMs: 15_000, maxRetries: 0, ...this.http },
      );
    } catch (e) {
      this.offline(conn, e);
    }
    const body = (await res.json().catch(() => undefined)) as { data?: { id?: string }[] } | undefined;
    if (!res.ok) throw mapAiError(provider, res.status, body);
    if (provider === 'openrouter') return { models: [] };
    const models = Array.isArray(body?.data) ? body.data.map((m) => String(m.id ?? '')).filter(Boolean) : [];
    // OpenAI lists hundreds of models (images, audio, embeddings); only chat-looking IDs are useful as hints.
    return { models: provider === 'openai' ? models.filter((m) => /^(gpt|o\d|chatgpt)/i.test(m)).sort() : models };
  }
}
