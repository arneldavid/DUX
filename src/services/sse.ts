import { DuxError } from '../shared/errors';

export interface SseEvent {
  event?: string;
  data: string;
}

function parseEvent(raw: string): SseEvent | null {
  let event: string | undefined;
  const data: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line || line.startsWith(':')) continue; // comment / keep-alive line (OpenRouter sends ": OPENROUTER PROCESSING")
    const i = line.indexOf(':');
    const field = i < 0 ? line : line.slice(0, i);
    const value = i < 0 ? '' : line.slice(i + 1).replace(/^ /, '');
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
  }
  return data.length ? { event, data: data.join('\n') } : null;
}

/**
 * Reads a Server-Sent Events body (used by every provider's streaming mode).
 * Fails with a timeout if no bytes arrive for `idleMs`, so a stalled model never hangs DUX.
 * Format: https://html.spec.whatwg.org/multipage/server-sent-events.html
 */
export async function* readSse(body: ReadableStream<Uint8Array>, idleMs: number): AsyncGenerator<SseEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const idle = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new DuxError('timeout', 'The AI model stopped responding. Please try again.')), idleMs);
      });
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await Promise.race([reader.read(), idle]);
      } catch (e) {
        if (e instanceof DuxError) throw e;
        // The request's overall time limit (AbortSignal.timeout) fires here once streaming has started.
        if (e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
          throw new DuxError('timeout', 'The model took too long to finish. Try a faster model, or lower "Max output tokens" or "Reasoning effort" in Settings.');
        }
        throw new DuxError('offline', 'The connection to the AI provider dropped. Please try again.');
      } finally {
        clearTimeout(timer);
      }
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      let match: RegExpExecArray | null;
      while ((match = /\r?\n\r?\n/.exec(buffer))) {
        const ev = parseEvent(buffer.slice(0, match.index));
        buffer = buffer.slice(match.index + match[0].length);
        if (ev) yield ev;
      }
    }
    buffer += decoder.decode();
    const last = parseEvent(buffer);
    if (last) yield last;
  } finally {
    await reader.cancel().catch(() => {});
  }
}
