import type { Profile, Snippet, Settings } from '../storage/schema';
import type { WriteDraft } from '../features/capture/draft';
import type { CaptureKind, CaptureResult, PageType } from '../features/capture/types';
import type { LetterOptions, LetterResult } from '../features/letters/types';
import type { CompanyResearchResult } from '../features/research/types';
import type { Application } from '../storage/schema';
import type { TrackerDashboard } from '../features/tracker/service';

/** Every message between UI and background is defined here (spec section 4). Add a feature = add types. */
export interface MessageMap {
  'settings.get': { req: void; res: Settings };
  'settings.update': { req: Partial<Settings>; res: Settings };
  'profile.get': { req: void; res: Profile };
  'profile.save': { req: Partial<Profile>; res: Profile };
  /** Which secrets exist. Values are never sent to the UI. */
  'secrets.status': { req: void; res: { claudeApiKey: boolean; airtableToken: boolean } };
  'secrets.set': { req: { claudeApiKey?: string; airtableToken?: string }; res: void };
  /** Tests a typed key if given, otherwise the saved key. */
  'claude.testKey': { req: { apiKey?: string } | void; res: void };
  /** The tab the user is looking at (needs the tabs permission). */
  'tab.active': { req: void; res: { url: string; domain: string; pageType: PageType; companyWebsite: string } };
  /** Reads the active tab. Only sent when the user presses a capture button. */
  'capture.run': { req: { kind: CaptureKind }; res: CaptureResult };
  'draft.get': { req: void; res: WriteDraft };
  'draft.save': { req: WriteDraft; res: void };
  'letter.generate': { req: { draft: WriteDraft; options: LetterOptions }; res: LetterResult };
  'letter.refine': { req: { currentLetter: string; instruction: string; options: LetterOptions; includeSignOff?: boolean }; res: LetterResult };
  'letter.shortMessage': { req: { letterText: string; model: string }; res: LetterResult };
  'research.company': { req: { website: string; company: string; roleTitle: string; model: string; maxUses?: number }; res: CompanyResearchResult };
  'research.activePage': { req: { website: string; company: string; roleTitle: string; model: string; maxChars?: number }; res: CompanyResearchResult };
  'tracker.list': { req: void; res: Application[] };
  'tracker.save': { req: Application; res: Application };
  'tracker.remove': { req: { id: string }; res: void };
  'tracker.upsertFromDraft': { req: { draft: WriteDraft }; res: Application };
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
  'airtable.testConnection': { req: { token?: string; baseId?: string }; res: { ok: boolean; missing: string[] } };
  'airtable.status': { req: void; res: { enabled: boolean; connected: boolean; unsaved: number; callsThisMonth: number; month: string } };
  'airtable.saveAll': { req: void; res: { saved: number; callsThisMonth: number } };
  'airtable.reload': { req: { discardUnsaved?: boolean } | void; res: { loadedApplications: number; loadedSnippets: number; callsThisMonth: number } };
  'panel.mode': { req: void; res: { sidePanel: boolean } };
}
export type MessageType = keyof MessageMap;
export type Req<T extends MessageType> = MessageMap[T]['req'];
export type Res<T extends MessageType> = MessageMap[T]['res'];

export type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };




