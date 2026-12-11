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

export const defaultStarterSnippets = (): Omit<Snippet, 'id' | 'createdAt' | 'updatedAt' | 'order'>[] => [
  { label: 'Full name', value: '', category: 'Contact', sensitive: false, pinned: true, useCount: 0 },
  { label: 'Email', value: '', category: 'Contact', sensitive: true, pinned: true, useCount: 0 },
  { label: 'Phone', value: '', category: 'Contact', sensitive: true, pinned: true, useCount: 0 },
  { label: 'LinkedIn URL', value: '', category: 'Links', sensitive: false, pinned: false, useCount: 0 },
  { label: 'Portfolio URL', value: '', category: 'Links', sensitive: false, pinned: false, useCount: 0 },
  { label: 'GitHub URL', value: '', category: 'Links', sensitive: false, pinned: false, useCount: 0 },
  { label: 'Address', value: '', category: 'Address', sensitive: true, pinned: false, useCount: 0 },
  { label: 'City and country', value: '', category: 'Address', sensitive: false, pinned: false, useCount: 0 },
  { label: 'Notice period', value: '', category: 'Answers', sensitive: false, pinned: false, useCount: 0 },
  { label: 'Expected salary', value: '', category: 'Answers', sensitive: true, pinned: false, useCount: 0 },
  { label: 'Work authorization', value: '', category: 'Answers', sensitive: false, pinned: false, useCount: 0 },
  { label: 'Short bio', value: '', category: 'Answers', sensitive: false, pinned: false, useCount: 0 },
  { label: "Why I'm interested", value: '', category: 'Answers', sensitive: false, pinned: false, useCount: 0 },
];

export const materializeStarterSnippets = (): Snippet[] => {
  const createdAt = nowIso();
  return defaultStarterSnippets().map((snippet, i) => ({
    ...snippet,
    id: newId(),
    createdAt,
    updatedAt: createdAt,
    order: i,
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

export function upsertSitePolicy(settings: Settings, host: string, mode: 'allow' | 'block' | 'reset'): Settings {
  const normalized = host.trim().toLowerCase().replace(/^www\./, '');
  if (!normalized) return settings;
  const allowed = settings.autofill.allowedSites.filter((h) => h.toLowerCase() !== normalized);
  const blocked = settings.autofill.blockedSites.filter((h) => h.toLowerCase() !== normalized);
  if (mode === 'allow') allowed.push(normalized);
  if (mode === 'block') blocked.push(normalized);
  return {
    ...settings,
    autofill: {
      ...settings.autofill,
      enabled: true,
      mode: settings.autofill.mode === 'off' ? 'icon' : settings.autofill.mode,
      allowedSites: Array.from(new Set(allowed)),
      blockedSites: Array.from(new Set(blocked)),
    },
  };
}

export const validSnippetCategory = (category: string): category is (typeof SNIPPET_CATEGORIES)[number] =>
  (SNIPPET_CATEGORIES as readonly string[]).includes(category);

