import { AI_HTTP, ANTHROPIC_VERSION } from '../../shared/constants';
import { DuxError } from '../../shared/errors';
import { API_BASE } from '../../shared/providers';
import { fetchWithRetry, type HttpOptions } from '../http';
import { readSse } from '../sse';
import { mapAiError } from './errors';
import type { AiClient, AiConnection, AiRequest, AiResponse } from './types';

/**
 * Claude Messages API client (streaming). Runs only in the background worker.
 * Docs: https://platform.claude.com/docs/en/api/messages, streaming events
 * https://platform.claude.com/docs/en/build-with-claude/streaming (message_start → content_block_delta → message_delta → message_stop).
 */
export class AnthropicClient implements AiClient {
  constructor(private readonly http: HttpOptions = {}) {}

  private headers(apiKey: string): Record<string, string> {
    if (!apiKey) throw new DuxError('no_api_key', 'Add your Claude API key in Settings → AI providers first.');
    return {
      'x-api-key': apiKey,
      'anthropic-version': ANTHROPIC_VERSION,
      'content-type': 'application/json',
      // Required for calls straight from a browser extension (documented under Authentication).
      'anthropic-dangerous-direct-browser-access': 'true',
    };
  }

  static body(req: AiRequest): Record<string, unknown> {
    const body: Record<string, unknown> = {
      model: req.model,
      max_tokens: req.maxTokens,
      system: req.system,
      messages: req.messages,
      stream: true,
    };
    // Claude accepts temperature 0-1; other values are only sent when the user set them.
    if (req.temperature !== null && req.temperature !== undefined) body.temperature = Math.min(1, Math.max(0, req.temperature));
    if (req.effort && req.effort !== 'none' && req.effort !== 'minimal') body.output_config = { effort: req.effort };
    return body;
  }

  async complete(conn: AiConnection, req: AiRequest): Promise<AiResponse> {
    const res = await fetchWithRetry(
      `${API_BASE.anthropic}/messages`,
      { method: 'POST', headers: this.headers(conn.apiKey), body: JSON.stringify(AnthropicClient.body(req)) },
      { timeoutMs: AI_HTTP.totalTimeoutMs, maxRetries: AI_HTTP.maxRetries, retryNetworkErrors: false, ...this.http },
    );
    if (!res.ok) throw mapAiError('anthropic', res.status, await res.json().catch(() => undefined), req.model);
    if (!res.body) throw new DuxError('unknown', 'Claude sent an empty response.');

    let text = '';
    let inputTokens = 0;
    let outputTokens = 0;
    let stop = '';
    for await (const ev of readSse(res.body, this.http.timeoutMs ?? AI_HTTP.idleTimeoutMs)) {
      let data: Record<string, any>;
      try {
        data = JSON.parse(ev.data);
      } catch {
        continue;
      }
      switch (data.type) {
        case 'message_start':
          inputTokens = Number(data.message?.usage?.input_tokens ?? 0)
            + Number(data.message?.usage?.cache_read_input_tokens ?? 0)
            + Number(data.message?.usage?.cache_creation_input_tokens ?? 0);
          outputTokens = Number(data.message?.usage?.output_tokens ?? 0);
          break;
        case 'content_block_delta':
          if (data.delta?.type === 'text_delta' && typeof data.delta.text === 'string') text += data.delta.text;
          break;
        case 'message_delta':
          if (data.delta?.stop_reason) stop = String(data.delta.stop_reason);
          if (data.usage?.output_tokens !== undefined) outputTokens = Number(data.usage.output_tokens);
          break;
        case 'error':
          throw mapAiError('anthropic', data.error?.type === 'overloaded_error' ? 529 : 500, data, req.model);
        default:
          break;
      }
    }
    return {
      text,
      usage: { inputTokens, outputTokens },
      finishReason: stop === 'max_tokens' ? 'length' : stop === 'end_turn' || stop === 'stop_sequence' ? 'stop' : 'other',
    };
  }

  /** Lists models: proves the key works without generating (and paying for) any text. */
  async test(conn: AiConnection): Promise<{ models: string[] }> {
    const res = await fetchWithRetry(`${API_BASE.anthropic}/models?limit=100`, { method: 'GET', headers: this.headers(conn.apiKey) }, this.http);
    const body = (await res.json().catch(() => undefined)) as { data?: { id?: string }[] } | undefined;
    if (!res.ok) throw mapAiError('anthropic', res.status, body);
    return { models: (body?.data ?? []).map((m) => String(m.id ?? '')).filter(Boolean) };
  }
}
