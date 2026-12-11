import type { CaptureConfig } from '../config';
import type { CaptureKind, CapturedField, FieldSource, PageType } from '../types';

/** What an adapter hands back before the shared pipeline cleans and validates it. */
export interface AdapterOutput {
  mainText: string;
  mainTextSource: 'selector' | 'layout' | 'structured' | 'fallback';
  fields: Record<string, CapturedField>;
}

/** A small module that knows how to read one kind of page (spec section 4, site adapters). */
export interface SiteAdapter {
  id: string;
  pageType: PageType;
  kind: CaptureKind;
  extract(doc: Document, url: string, config: CaptureConfig): AdapterOutput;
}

export const field = (value: string | undefined, source: FieldSource): CapturedField =>
  value ? { value, source } : { value: '', source: 'none' };

