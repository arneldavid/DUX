import type { z } from 'zod';
import { CURRENT_SCHEMA_VERSION } from '../shared/constants';
import { DuxError } from '../shared/errors';
import { migrate } from './migrations';
import type { Envelope } from './schema';
import type { KeyValueStore } from './kv';

/** Reads a value from storage, migrating and validating it. Missing or invalid data falls back to `fallback`. */
export async function readVersioned<S extends z.ZodType>(
  kv: KeyValueStore, key: string, schema: S, fallback: z.infer<S>,
): Promise<z.infer<S>> {
  const raw = (await kv.get(key)) as Envelope | undefined;
  if (!raw || typeof raw !== 'object' || typeof raw.schemaVersion !== 'number') return fallback;
  const parsed = schema.safeParse(migrate(raw).data);
  return parsed.success ? parsed.data : fallback;
}

export async function writeVersioned<S extends z.ZodType>(
  kv: KeyValueStore, key: string, schema: S, value: unknown,
): Promise<z.infer<S>> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new DuxError('bad_request', 'Those values are not valid, so nothing was saved.');
  try {
    await kv.set(key, { schemaVersion: CURRENT_SCHEMA_VERSION, data: parsed.data });
  } catch {
    throw new DuxError('storage', 'Could not save to browser storage. It may be full.');
  }
  return parsed.data;
}
