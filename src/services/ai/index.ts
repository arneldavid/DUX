import type { HttpOptions } from '../http';
import { AnthropicClient } from './anthropic';
import { OpenAiCompatibleClient } from './openaiCompatible';
import type { AiConnection, AiRequest, AiResponse } from './types';

export type { AiConnection, AiRequest, AiResponse } from './types';

/** Removes reasoning blocks some local/open models print inline (e.g. <think>…</think>). */
export function stripReasoning(text: string): string {
  return text.replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '').replace(/^[\s\S]*?<\/think(?:ing)?>/i, '').trim();
}

/** The one entry point the background uses for every AI provider (spec section 17: all external calls go through services/). */
export class AiService {
  private readonly anthropic: AnthropicClient;
  private readonly compat: OpenAiCompatibleClient;

  constructor(http: HttpOptions = {}) {
    this.anthropic = new AnthropicClient(http);
    this.compat = new OpenAiCompatibleClient(http);
  }

  private client(conn: AiConnection) {
    return conn.provider === 'anthropic' ? this.anthropic : this.compat;
  }

  async complete(conn: AiConnection, req: AiRequest): Promise<AiResponse> {
    const res = await this.client(conn).complete(conn, req);
    return { ...res, text: stripReasoning(res.text) };
  }

  test(conn: AiConnection): Promise<{ models: string[] }> {
    return this.client(conn).test(conn);
  }
}
