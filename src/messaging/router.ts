import { toDuxError } from '../shared/errors';
import { debug } from '../shared/utils';
import type { Envelope, MessageType, Req, Res } from './types';

export type Handlers = { [T in MessageType]: (payload: Req<T>) => Promise<Res<T>> | Res<T> };

/** Dispatches a message to its handler and wraps the result or error in an envelope. */
export async function dispatch(handlers: Handlers, msg: { type?: string; payload?: unknown }): Promise<Envelope<unknown>> {
  const handler = handlers[msg.type as MessageType] as ((p: unknown) => unknown) | undefined;
  if (!handler) return { ok: false, error: { code: 'unknown', message: 'Unknown request.' } };
  try {
    return { ok: true, data: await handler(msg.payload) };
  } catch (e) {
    const err = toDuxError(e);
    debug('handler failed', msg.type, err.code);
    return { ok: false, error: { code: err.code, message: err.message } };
  }
}

/** Used by the background worker. Only accepts messages from this extension's own pages. */
export function listen(handlers: Handlers): void {
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id) return false;
    void dispatch(handlers, msg).then(sendResponse);
    return true; // keep the channel open for the async reply
  });
}
