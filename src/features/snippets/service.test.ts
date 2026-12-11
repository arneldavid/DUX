import { describe, expect, it } from 'vitest';
import { SettingsSchema, type Snippet } from '../../storage/schema';
import { canAutofillUrl, reorderSnippets, sortSnippets, upsertSitePolicy } from './service';

const baseSettings = () => SettingsSchema.parse({
  autofill: {
    enabled: true,
    mode: 'icon',
    allowedSites: [],
    blockedSites: ['linkedin.com'],
  },
});

const sample = (id: string, order: number, pinned = false): Snippet => ({
  id,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  label: id,
  value: id,
  category: 'Other',
  sensitive: false,
  pinned,
  order,
  useCount: 0,
});

describe('snippet service', () => {
  it('keeps pinned snippets first while sorting', () => {
    const sorted = sortSnippets([sample('b', 5), sample('a', 8, true), sample('c', 1)]);
    expect(sorted.map((s) => s.id)).toEqual(['a', 'c', 'b']);
  });

  it('applies reorder ids to order values', () => {
    const reordered = reorderSnippets([sample('a', 0), sample('b', 1), sample('c', 2)], ['c', 'a', 'b']);
    expect(reordered.find((s) => s.id === 'c')?.order).toBe(0);
    expect(reordered.find((s) => s.id === 'a')?.order).toBe(1);
  });

  it('blocks linkedin and blocked hosts for autofill', () => {
    expect(canAutofillUrl('https://www.linkedin.com/jobs/view/1', baseSettings()).ok).toBe(false);
    const blocked = baseSettings();
    blocked.autofill.blockedSites.push('example.com');
    expect(canAutofillUrl('https://example.com/apply', blocked).ok).toBe(false);
  });

  it('updates allow/block policy lists', () => {
    const updated = upsertSitePolicy(baseSettings(), 'jobs.example.com', 'allow');
    expect(updated.autofill.allowedSites).toContain('jobs.example.com');
    const blocked = upsertSitePolicy(updated, 'jobs.example.com', 'block');
    expect(blocked.autofill.blockedSites).toContain('jobs.example.com');
    expect(blocked.autofill.allowedSites).not.toContain('jobs.example.com');
  });
});

