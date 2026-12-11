import { CURRENT_SCHEMA_VERSION } from '../shared/constants';
import type { Envelope } from './schema';

/**
 * Migrations: migrations[n] upgrades data from version n to n + 1.
 * Add a function here (and bump CURRENT_SCHEMA_VERSION) whenever a stored shape changes.
 */
export const migrations: Record<number, (data: unknown) => unknown> = {};

export function migrate(env: Envelope, target = CURRENT_SCHEMA_VERSION, table = migrations): Envelope {
  let { schemaVersion, data } = env;
  if (schemaVersion > target) throw new Error('Stored data is newer than this version of DUX.');
  while (schemaVersion < target) {
    const step = table[schemaVersion];
    if (!step) throw new Error(`No migration from version ${schemaVersion}.`);
    data = step(data);
    schemaVersion += 1;
  }
  return { schemaVersion, data };
}
