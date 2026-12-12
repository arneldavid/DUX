import { describe, expect, it } from 'vitest';
import { memoryKv } from '../kv';
import { localApplications, localProfile, localSecrets, localSettings, localSnippets } from './local';
import { ApplicationSchema, SnippetSchema } from '../schema';

describe('local repositories', () => {
  it('settings default to Claude Haiku and block linkedin.com for autofill', async () => {
    const s = await localSettings(memoryKv()).get();
    expect(s.defaultModel).toBe('anthropic:claude-haiku-5-5');
    expect(s.autofill.blockedSites).toContain('linkedin.com');
  });

  it('settings updates merge and persist', async () => {
    const repo = localSettings(memoryKv());
    await repo.update({ theme: 'dark' });
    expect((await repo.get()).theme).toBe('dark');
    expect((await repo.get()).weeklyGoal).toBe(10);
  });

  it('rejects invalid values and keeps the last good ones', async () => {
    const repo = localSettings(memoryKv());
    await repo.update({ weeklyGoal: 5 });
    await expect(repo.update({ weeklyGoal: -3 })).rejects.toMatchObject({ code: 'bad_request' });
    expect((await repo.get()).weeklyGoal).toBe(5);
  });

  it('secrets live under their own key, not in settings', async () => {
    const kv = memoryKv();
    await localSecrets(kv).update({ claudeApiKey: 'sk-test', openaiApiKey: 'sk-oa', openrouterApiKey: 'sk-or' });
    expect(JSON.stringify(await localSettings(kv).get())).not.toMatch(/sk-(test|oa|or)/);
    expect(JSON.stringify(await localProfile(kv).get())).not.toContain('sk-test');
  });

  it('saves, lists and removes applications', async () => {
    const repo = localApplications(memoryKv());
    const now = new Date().toISOString();
    const app = ApplicationSchema.parse({ id: 'a1', createdAt: now, updatedAt: now, company: 'Acme', roleTitle: 'Dev' });
    await repo.save(app);
    expect((await repo.list()).map((a) => a.id)).toEqual(['a1']);
    await repo.remove('a1');
    expect(await repo.list()).toEqual([]);
  });

  it('saves, gets and removes snippets', async () => {
    const repo = localSnippets(memoryKv());
    const now = new Date().toISOString();
    const snippet = SnippetSchema.parse({ id: 's1', createdAt: now, updatedAt: now, label: 'Email', value: 'a@b.com' });
    await repo.save(snippet);
    expect((await repo.get('s1'))?.label).toBe('Email');
    await repo.remove('s1');
    expect(await repo.get('s1')).toBeUndefined();
  });
});

