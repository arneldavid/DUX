import type { Profile, Settings } from '../storage/schema';
import type { WriteDraft } from '../features/capture/draft';
import type { CaptureKind, CaptureResult, PageType } from '../features/capture/types';
import type { LetterOptions, LetterResult } from '../features/letters/types';
import type { CompanyResearchResult } from '../features/research/types';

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
  'letter.refine': { req: { currentLetter: string; instruction: string; options: LetterOptions }; res: LetterResult };
  'letter.shortMessage': { req: { letterText: string; model: string }; res: LetterResult };
  'research.company': { req: { website: string; company: string; roleTitle: string; model: string; maxUses?: number }; res: CompanyResearchResult };
  'panel.mode': { req: void; res: { sidePanel: boolean } };
}
export type MessageType = keyof MessageMap;
export type Req<T extends MessageType> = MessageMap[T]['req'];
export type Res<T extends MessageType> = MessageMap[T]['res'];

export type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };




