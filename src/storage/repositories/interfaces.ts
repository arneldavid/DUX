import type { Application, Profile, Secrets, Settings, Snippet } from '../schema';

/** Each repository is an interface with a local implementation; Airtable sync works on top (spec section 4). */
export interface ApplicationRepository {
  list(): Promise<Application[]>;
  get(id: string): Promise<Application | undefined>;
  save(app: Application): Promise<Application>;
  remove(id: string): Promise<void>;
  replaceAll(apps: Application[]): Promise<void>;
}
export interface SnippetRepository {
  list(): Promise<Snippet[]>;
  get(id: string): Promise<Snippet | undefined>;
  save(snippet: Snippet): Promise<Snippet>;
  remove(id: string): Promise<void>;
  replaceAll(snippets: Snippet[]): Promise<void>;
}
export interface ProfileRepository {
  get(): Promise<Profile>;
  save(profile: Partial<Profile>): Promise<Profile>;
}
export interface SettingsRepository {
  get(): Promise<Settings>;
  update(patch: Partial<Settings>): Promise<Settings>;
}
/** Background-only. The UI never receives secret values. */
export interface SecretsRepository {
  get(): Promise<Secrets>;
  update(patch: Partial<Secrets>): Promise<void>;
}
