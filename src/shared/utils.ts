export const newId = (): string => crypto.randomUUID();
export const nowIso = (): string => new Date().toISOString();
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Dev-only logging. Never pass secrets or resume text here. */
export const debug = (...args: unknown[]): void => {
  if (import.meta.env?.DEV) console.debug('[DUX]', ...args);
};
