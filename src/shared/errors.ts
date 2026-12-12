/** Errors the UI can show as-is: short, friendly, with a machine-readable code. */
export type ErrorCode =
  | 'no_api_key'
  | 'invalid_api_key'
  | 'rate_limited'
  | 'overloaded'
  | 'offline'
  | 'timeout'
  | 'cors_blocked'
  | 'no_credits'
  | 'model_not_found'
  | 'no_model'
  | 'bad_request'
  | 'cannot_capture'
  | 'no_access'
  | 'storage'
  | 'unknown';

export class DuxError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'DuxError';
  }
}

export function toDuxError(e: unknown): DuxError {
  if (e instanceof DuxError) return e;
  return new DuxError('unknown', 'Something went wrong. Please try again.');
}

