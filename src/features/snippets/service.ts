import { SNIPPET_CATEGORIES, type Snippet, type Settings } from '../../storage/schema';
import { newId, nowIso } from '../../shared/utils';

const LINKEDIN_HOST = /(^|\.)linkedin\.com$/i;

export const sortSnippets = (snippets: Snippet[]): Snippet[] => [...snippets].sort((a, b) => {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  if (a.order !== b.order) return a.order - b.order;
  return a.label.localeCompare(b.label);
});

export const reorderSnippets = (snippets: Snippet[], idsInOrder: string[]): Snippet[] => {
  const rank = new Map(idsInOrder.map((id, i) => [id, i]));
  return snippets.map((snippet) => ({
    ...snippet,
    order: rank.has(snippet.id) ? rank.get(snippet.id) ?? snippet.order : snippet.order,
  }));
};

export const defaultStarterSnippets = (): Omit<Snippet, 'id' | 'createdAt' | 'updatedAt' | 'order' | 'lastUsedAt' | 'airtableRecordId' | 'syncState'>[] => [
  { label: 'Full name', icon: '👤', value: '', category: 'Contact', sensitive: false, pinned: true, useCount: 0 },
  { label: 'Email', icon: '✉️', value: '', category: 'Contact', sensitive: true, pinned: true, useCount: 0 },
  { label: 'Phone', icon: '📞', value: '', category: 'Contact', sensitive: true, pinned: true, useCount: 0 },
  { label: 'LinkedIn URL', icon: '🔗', value: '', category: 'Links', sensitive: false, pinned: false, useCount: 0 },
  { label: 'Portfolio URL', icon: '🌐', value: '', category: 'Links', sensitive: false, pinned: false, useCount: 0 },
  { label: 'GitHub URL', icon: '💻', value: '', category: 'Links', sensitive: false, pinned: false, useCount: 0 },
  { label: 'Address', icon: '🏠', value: '', category: 'Address', sensitive: true, pinned: false, useCount: 0 },
  { label: 'City and country', icon: '📍', value: '', category: 'Address', sensitive: false, pinned: false, useCount: 0 },
  { label: 'Notice period', icon: '⏳', value: '', category: 'Answers', sensitive: false, pinned: false, useCount: 0 },
  { label: 'Expected salary', icon: '💰', value: '', category: 'Answers', sensitive: true, pinned: false, useCount: 0 },
  { label: 'Work authorization', icon: '🪪', value: '', category: 'Answers', sensitive: false, pinned: false, useCount: 0 },
  { label: 'Short bio', icon: '📝', value: '', category: 'Answers', sensitive: false, pinned: false, useCount: 0 },
  { label: "Why I'm interested", icon: '✨', value: '', category: 'Answers', sensitive: false, pinned: false, useCount: 0 },
];

export const materializeStarterSnippets = (): Snippet[] => {
  const createdAt = nowIso();
  return defaultStarterSnippets().map((snippet, i) => ({
    ...snippet,
    id: newId(),
    createdAt,
    updatedAt: createdAt,
    order: i,
    airtableRecordId: null,
    syncState: 'local-only',
  }));
};

const hostMatches = (host: string, rule: string): boolean => host === rule || host.endsWith(`.${rule}`);

export function canAutofillUrl(url: string, settings: Settings): { ok: boolean; reason?: string; host: string } {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if (!/^https?:$/.test(u.protocol)) return { ok: false, reason: 'This page type is not supported for autofill.', host };
    if (LINKEDIN_HOST.test(host)) return { ok: false, reason: 'Autofill is blocked on LinkedIn.', host };
    if (settings.autofill.mode === 'off' || !settings.autofill.enabled) return { ok: false, reason: 'Autofill is turned off in settings.', host };
    if (settings.autofill.blockedSites.some((rule) => hostMatches(host, rule.toLowerCase()))) {
      return { ok: false, reason: 'This site is blocked in autofill settings.', host };
    }
    if (settings.autofill.allowedSites.length > 0 && !settings.autofill.allowedSites.some((rule) => hostMatches(host, rule.toLowerCase()))) {
      return { ok: false, reason: 'This site is not in your allowed list.', host };
    }
    return { ok: true, host };
  } catch {
    return { ok: false, reason: 'Open a normal website page first.', host: '' };
  }
}

export const validSnippetCategory = (category: string): category is (typeof SNIPPET_CATEGORIES)[number] =>
  (SNIPPET_CATEGORIES as readonly string[]).includes(category);

