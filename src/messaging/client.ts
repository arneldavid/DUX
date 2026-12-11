import { DuxError, type ErrorCode } from '../shared/errors';
import type { Envelope, MessageType, Req, Res } from './types';

/** Used by the UI. The UI never calls fetch or chrome.storage directly. */
export async function send<T extends MessageType>(
  type: T,
  ...payload: Req<T> extends void ? [] : [Req<T>]
): Promise<Res<T>> {
  const reply = (await chrome.runtime.sendMessage({ type, payload: payload[0] })) as Envelope<Res<T>> | undefined;
  if (!reply) throw new DuxError('unknown', 'DUX is not responding. Try reloading the extension.');
  if (!reply.ok) throw new DuxError(reply.error.code as ErrorCode, reply.error.message);
  return reply.data;
}
