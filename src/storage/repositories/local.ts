import { z } from 'zod';
import { STORAGE_KEYS } from '../../shared/constants';
import { nowIso } from '../../shared/utils';
import { ApplicationSchema, ProfileSchema, SecretsSchema, SettingsSchema, SnippetSchema } from '../schema';
import type { KeyValueStore } from '../kv';
import { readVersioned, writeVersioned } from '../versioned';
import type {
  ApplicationRepository, ProfileRepository, SecretsRepository, SettingsRepository, SnippetRepository,
} from './interfaces';

/** Generic list-of-records repository used by applications and snippets. */
function listRepo<T extends { id: string; updatedAt: string }>(kv: KeyValueStore, key: string, item: z.ZodType<T>) {
  const schema = z.array(item);
  const read = () => readVersioned(kv, key, schema, [] as T[]);
  return {
    list: read,
    async get(id: string) {
      return (await read()).find((r) => r.id === id);
    },
    async save(record: T) {
      const all = await read();
      const next = { ...record, updatedAt: nowIso() };
      const i = all.findIndex((r) => r.id === record.id);
      if (i >= 0) all[i] = next; else all.push(next);
      await writeVersioned(kv, key, schema, all);
      return next;
    },
    async remove(id: string) {
      await writeVersioned(kv, key, schema, (await read()).filter((r) => r.id !== id));
    },
    /** Replaces the whole list in one write (used by sync). Records keep their own updatedAt. */
    async replaceAll(records: T[]) {
      await writeVersioned(kv, key, schema, records);
    },
  };
}

export const localApplications = (kv: KeyValueStore): ApplicationRepository =>
  listRepo(kv, STORAGE_KEYS.applications, ApplicationSchema as z.ZodType<z.infer<typeof ApplicationSchema>>);

export const localSnippets = (kv: KeyValueStore): SnippetRepository =>
  listRepo(kv, STORAGE_KEYS.snippets, SnippetSchema as z.ZodType<z.infer<typeof SnippetSchema>>);

function singleRepo<S extends z.ZodType>(kv: KeyValueStore, key: string, schema: S) {
  const defaults = schema.parse({}) as z.infer<S>;
  const get = () => readVersioned(kv, key, schema, defaults);
  const merge = async (patch: object) => writeVersioned(kv, key, schema, { ...((await get()) as object), ...patch });
  return { get, merge };
}

export const localProfile = (kv: KeyValueStore): ProfileRepository => {
  const r = singleRepo(kv, STORAGE_KEYS.profile, ProfileSchema);
  return { get: r.get, save: r.merge };
};
export const localSettings = (kv: KeyValueStore): SettingsRepository => {
  const r = singleRepo(kv, STORAGE_KEYS.settings, SettingsSchema);
  return { get: r.get, update: r.merge };
};
export const localSecrets = (kv: KeyValueStore): SecretsRepository => {
  const r = singleRepo(kv, STORAGE_KEYS.secrets, SecretsSchema);
  return { get: r.get, update: async (p) => void (await r.merge(p)) };
};
