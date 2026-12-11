import { ClaudeService } from '../services/claude';
import { listen, type Handlers } from '../messaging/router';
import { chromeKv } from '../storage/kv';
import { localApplications, localProfile, localSecrets, localSettings } from '../storage/repositories/local';
import { STORAGE_KEYS } from '../shared/constants';
import { readVersioned, writeVersioned } from '../storage/versioned';
import { WriteDraftSchema } from '../features/capture/draft';
import { DuxError } from '../shared/errors';
import { activeTabInfo, captureActiveTab, guessCompanyWebsite } from '../features/capture/service';
import { generateLetter, refineLetter, shortMessage } from '../features/letters/service';
import { normalizeCompanyOrigin, researchCompany, sameCompanySite, summarizeCompanyText } from '../features/research/service';
import { applyStatus, dashboard, dueFollowUps, fromCsv, makeApplicationFromDraft, toCsv } from '../features/tracker/service';
import type { Application } from '../storage/schema';

/** Background service worker: the only place that calls external APIs and reads secrets (spec section 4). */
export default defineBackground(() => {
  const settings = localSettings(chromeKv);
  const profile = localProfile(chromeKv);
  const secrets = localSecrets(chromeKv);
  const applications = localApplications(chromeKv);
  const claude = new ClaudeService();
  const hasSidePanel = typeof chrome.sidePanel?.open === 'function';

  const updateBadge = async () => {
    const count = dueFollowUps(await applications.list());
    await chrome.action.setBadgeText({ text: count > 0 ? String(count) : '' });
    await chrome.action.setBadgeBackgroundColor({ color: '#F59E0B' });
  };

  const handlers: Handlers = {
    'settings.get': () => settings.get(),
    'settings.update': (p) => settings.update(p),
    'profile.get': () => profile.get(),
    'profile.save': (p) => profile.save(p),
    'secrets.status': async () => {
      const s = await secrets.get();
      return { claudeApiKey: !!s.claudeApiKey, airtableToken: !!s.airtableToken };
    },
    'secrets.set': (p) => secrets.update(p),
    'claude.testKey': async (p) => {
      const key = p?.apiKey?.trim() || (await secrets.get()).claudeApiKey;
      if (!key) throw new DuxError('no_api_key', 'Add your Claude API key in Settings first.');
      await claude.testKey(key);
    },
    'tab.active': async () => {
      const { url, domain, pageType } = await activeTabInfo();
      return { url, domain, pageType, companyWebsite: guessCompanyWebsite(url) };
    },
    'capture.run': ({ kind }) => captureActiveTab(kind),
    'draft.get': () => readVersioned(chromeKv, STORAGE_KEYS.writeDraft, WriteDraftSchema, WriteDraftSchema.parse({})),
    'draft.save': async (d) => void (await writeVersioned(chromeKv, STORAGE_KEYS.writeDraft, WriteDraftSchema, d)),
    'letter.generate': async ({ draft, options }) => {
      const key = (await secrets.get()).claudeApiKey;
      if (!key) throw new DuxError('no_api_key', 'Add your Claude API key in Settings first.');
      return generateLetter(claude, key, await profile.get(), draft, options);
    },
    'letter.refine': async ({ currentLetter, instruction, options }) => {
      const key = (await secrets.get()).claudeApiKey;
      if (!key) throw new DuxError('no_api_key', 'Add your Claude API key in Settings first.');
      return refineLetter(claude, key, await profile.get(), currentLetter, instruction, options);
    },
    'letter.shortMessage': async ({ letterText, model }) => {
      const key = (await secrets.get()).claudeApiKey;
      if (!key) throw new DuxError('no_api_key', 'Add your Claude API key in Settings first.');
      return shortMessage(claude, key, await profile.get(), letterText, model);
    },
    'research.company': async ({ website, company, roleTitle, model, maxUses }) => {
      const key = (await secrets.get()).claudeApiKey;
      if (!key) throw new DuxError('no_api_key', 'Add your Claude API key in Settings first.');
      return researchCompany(claude, key, { website, company, roleTitle, model, maxUses });
    },
    'research.activePage': async ({ website, company, roleTitle, model, maxChars }) => {
      const key = (await secrets.get()).claudeApiKey;
      if (!key) throw new DuxError('no_api_key', 'Add your Claude API key in Settings first.');
      const origin = normalizeCompanyOrigin(website);
      if (!origin) throw new DuxError('bad_request', 'Add a valid company website first.');
      const tab = await activeTabInfo();
      if (!tab.url || !sameCompanySite(tab.url, origin)) {
        throw new DuxError('bad_request', 'Open the company website page you want to summarize, then try again.');
      }
      const captured = await captureActiveTab('job', maxChars ?? 12000);
      return summarizeCompanyText(claude, key, {
        company,
        roleTitle,
        model,
        pageUrl: captured.url,
        pageText: captured.mainText,
      });
    },
    'tracker.list': () => applications.list(),
    'tracker.save': async (app) => {
      const saved = await applications.save(app);
      await updateBadge();
      return saved;
    },
    'tracker.remove': async ({ id }) => {
      await applications.remove(id);
      await updateBadge();
    },
    'tracker.upsertFromDraft': async ({ draft }) => {
      const list = await applications.list();
      const existing = draft.job?.url ? list.find((a) => a.jobUrl === draft.job?.url) : undefined;
      const base = makeApplicationFromDraft(draft);
      const app: Application = existing
        ? {
          ...existing,
          ...base,
          id: existing.id,
          createdAt: existing.createdAt,
          updatedAt: existing.updatedAt,
          activity: [...existing.activity, { at: new Date().toISOString(), text: 'Updated from Write tab' }],
        }
        : base;
      const saved = await applications.save(app);
      await updateBadge();
      return saved;
    },
    'tracker.dashboard': async () => dashboard(await applications.list()),
    'tracker.exportCsv': async () => ({ csv: toCsv(await applications.list()) }),
    'tracker.importCsv': async ({ csv }) => {
      const rows = fromCsv(csv);
      let imported = 0;
      for (const row of rows) {
        if (!row.company || !row.roleTitle) continue;
        const now = new Date().toISOString();
        const app = {
          ...(makeApplicationFromDraft(WriteDraftSchema.parse({}))),
          ...row,
          id: row.id || crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
          activity: [{ at: now, text: 'Imported from CSV' }],
        } as Application;
        await applications.save(app);
        imported += 1;
      }
      await updateBadge();
      return { imported };
    },
    'tracker.bulkStatus': async ({ ids, status }) => {
      const list = await applications.list();
      let updated = 0;
      for (const app of list) {
        if (!ids.includes(app.id)) continue;
        await applications.save(applyStatus(app, status));
        updated += 1;
      }
      await updateBadge();
      return { updated };
    },
    'tracker.bulkDelete': async ({ ids }) => {
      let removed = 0;
      for (const id of ids) {
        await applications.remove(id);
        removed += 1;
      }
      await updateBadge();
      return { removed };
    },
    'panel.mode': () => ({ sidePanel: hasSidePanel }),
  };
  listen(handlers);
  void updateBadge();

  // Open the same app as a side panel; if the browser has no side panel API, fall back to a popup.
  if (hasSidePanel) {
    void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } else {
    void chrome.action.setPopup({ popup: 'sidepanel.html' });
  }

  chrome.commands.onCommand.addListener(async (command, tab) => {
    if (command !== 'open-panel') return;
    if (hasSidePanel && tab?.windowId !== undefined) {
      await chrome.sidePanel.open({ windowId: tab.windowId });
    } else {
      await chrome.tabs.create({ url: chrome.runtime.getURL('/sidepanel.html') });
    }
  });
});




