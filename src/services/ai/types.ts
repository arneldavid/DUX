import type { ProviderId, ReasoningEffort } from '../../shared/providers';

/** One provider-neutral chat request. Optional parameters are only sent when set, so each model's defaults apply. */
export interface AiRequest {
  model: string;
  system: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  maxTokens: number;
  temperature?: number | null;
  effort?: ReasoningEffort | null;
}

export interface AiResponse {
  text: string;
  /** costUsd is the provider-reported cost when it sends one (OpenRouter does). */
  usage: { inputTokens: number; outputTokens: number; costUsd?: number };
  /** "length" means the output-token cap cut the answer short. */
  finishReason: 'stop' | 'length' | 'other';
}

/** Everything a client needs to reach a provider. Built in the background worker only (holds the key). */
export interface AiConnection {
  provider: ProviderId;
  apiKey: string;
  /** Only used by LM Studio. */
  baseUrl?: string;
}

export interface AiClient {
  complete(conn: AiConnection, req: AiRequest): Promise<AiResponse>;
  /** Checks the key/server without generating text. Returns the model IDs the provider reports, when it has a list. */
  test(conn: AiConnection): Promise<{ models: string[] }>;
}
