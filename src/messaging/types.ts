import type { LocalPrefs, Profile, Secrets, Snippet, Settings } from '../storage/schema';
import type { ProviderId } from '../shared/providers';

export interface AirtableStatus {
  enabled: boolean;
  connected: boolean;
  /** Local changes not yet in Airtable (edits, new records, deletions, profile/settings). */
  unsaved: number;
  callsThisMonth: number;
  month: string;
  /** ISO time of the last successful sync, '' if never. */
  lastSyncAt: string;
}

export interface SyncStats {
  downloaded: number;
  added: number;
  updated: number;
  removed: number;
  uploaded: number;
  deleted: number;
  callsUsed: number;
  callsThisMonth: number;
}

/** Which secrets are saved (true/false only). */
export type SecretsStatus = { [K in keyof Secrets]: boolean };
import type { WriteDraft } from '../features/capture/draft';
import type { CaptureKind, CaptureResult, PageType } from '../features/capture/types';
import type { LetterOptions, LetterResult } from '../features/letters/types';
import type { CompanyResearchResult } from '../features/research/types';
import type { Application } from '../storage/schema';
import type { TrackerDashboard, TrackerSaveOptions } from '../features/tracker/service';

/** Every message between UI and background is defined here (spec section 4). Add a feature = add types. */
export interface MessageMap {
  'settings.get': { req: void; res: Settings };
  'settings.update': { req: Partial<Settings>; res: Settings };
  /** Browser-only preferences (for example desktop notifications). */
  'prefs.get': { req: void; res: LocalPrefs };
  'prefs.update': { req: Partial<LocalPrefs>; res: LocalPrefs };
  'profile.get': { req: void; res: Profile };
  'profile.save': { req: Partial<Profile>; res: Profile };
  /** Export/import non-secret config for moving setup to another browser. */
  'config.export': { req: void; res: { version: 1; exportedAt: string; settings: Settings; profile: Profile; snippets: Snippet[] } };
  'config.import': { req: { bundle: unknown }; res: { snippets: number } };
  /** Which secrets exist. Values are never sent to the UI. */
  'secrets.status': { req: void; res: SecretsStatus };
  'secrets.set': { req: Partial<Secrets>; res: void };
  /**
   * Checks a provider's saved key (or the LM Studio server) without generating text.
   * Returns model IDs the provider reports, as hints for the user (empty when it has no useful list).
   */
  'ai.testProvider': { req: { provider: ProviderId; baseUrl?: string }; res: { models: string[] } };
  /** The tab the user is looking at (needs the tabs permission). */
  'tab.active': { req: void; res: { url: string; domain: string; pageType: PageType; companyWebsite: string } };
  /** Reads the active tab. Only sent when the user presses a capture button. */
  'capture.run': { req: { kind: CaptureKind }; res: CaptureResult };
  'draft.get': { req: void; res: WriteDraft };
  'draft.save': { req: WriteDraft; res: void };
  'letter.generate': { req: { draft: WriteDraft; options: LetterOptions }; res: LetterResult };
  /** Edits the current letter according to the instruction (keeps greeting, re-adds the local sign-off). */
  'letter.revise': { req: { draft: WriteDraft; options: LetterOptions; currentLetter: string; instruction: string }; res: LetterResult };
  /** Ask mode: answers a question (for example from an application form) using the profile and the current job. */
  'letter.ask': { req: { draft: WriteDraft; question: string; maxChars: number; model: string }; res: LetterResult };
  'letter.shortMessage': { req: { letterText: string; model: string }; res: LetterResult };
  /** Adds or removes the local signature block on a letter without calling a model. */
  'letter.applySignOff': { req: { letterText: string; includeSignOff: boolean }; res: { text: string } };
  'research.company': { req: { website: string; company: string; roleTitle: string; model: string; maxUses?: number }; res: CompanyResearchResult };
  'research.activePage': { req: { website: string; company: string; roleTitle: string; model: string; maxChars?: number }; res: CompanyResearchResult };
  'tracker.list': { req: void; res: Application[] };
  'tracker.save': { req: Application; res: Application };
  'tracker.remove': { req: { id: string }; res: void };
  'tracker.upsertFromDraft': { req: { draft: WriteDraft; save?: TrackerSaveOptions }; res: Application };
  'tracker.dashboard': { req: void; res: TrackerDashboard };
  'tracker.exportCsv': { req: void; res: { csv: string } };
  'tracker.importCsv': { req: { csv: string }; res: { imported: number } };
  'tracker.bulkStatus': { req: { ids: string[]; status: Application['status'] }; res: { updated: number } };
  'tracker.bulkDelete': { req: { ids: string[] }; res: { removed: number } };
  'snippets.list': { req: void; res: Snippet[] };
  'snippets.save': { req: Snippet; res: Snippet };
  'snippets.remove': { req: { id: string }; res: void };
  'snippets.reorder': { req: { ids: string[] }; res: void };
  'snippets.seedStarter': { req: void; res: { created: number } };
  'snippets.markUsed': { req: { id: string }; res: void };
  'snippets.insertActive': { req: { id: string }; res: { inserted: boolean; message: string } };
  'snippets.popupState': {
    req: { url: string };
    res: { allowed: boolean; reason: string; popupEnabled: boolean; snippets: Array<{ id: string; label: string; icon: string; value: string; category: Snippet['category']; sensitive: boolean }> };
  };
  'snippets.popupToggle': { req: { enabled: boolean }; res: { enabled: boolean } };
  /** Tests the saved token with the Base ID and table names on screen (saved values are used for anything left out). */
  'airtable.testConnection': {
    req: { token?: string; baseId?: string; applicationsTable?: string; snippetsTable?: string; configTable?: string };
    res: { ok: boolean; missing: string[] };
  };
  'airtable.status': { req: void; res: AirtableStatus };
  /**
   * Two-way sync: brings Airtable's data into DUX and sends DUX's changes (including deletions) to Airtable.
   * mode "reload" replaces local data with Airtable's instead (unsaved local changes are dropped).
   */
  'airtable.sync': { req: { mode?: 'sync' | 'reload' } | void; res: SyncStats };
  'panel.mode': { req: void; res: { sidePanel: boolean } };
}
export type MessageType = keyof MessageMap;
export type Req<T extends MessageType> = MessageMap[T]['req'];
export type Res<T extends MessageType> = MessageMap[T]['res'];

export type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };




