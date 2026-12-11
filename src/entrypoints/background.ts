import { ClaudeService } from '../services/claude';
import { listen, type Handlers } from '../messaging/router';
import { chromeKv } from '../storage/kv';
import { localApplications, localProfile, localSecrets, localSettings, localSnippets } from '../storage/repositories/local';
import { STORAGE_KEYS } from '../shared/constants';
import { readVersioned, writeVersioned } from '../storage/versioned';
import { WriteDraftSchema } from '../features/capture/draft';
import { DuxError } from '../shared/errors';
import { activeTabInfo, captureActiveTab, guessCompanyWebsite } from '../features/capture/service';
import { generateLetter, refineLetter, shortMessage } from '../features/letters/service';
import { normalizeCompanyOrigin, researchCompany, sameCompanySite, summarizeCompanyText } from '../features/research/service';
import { applyStatus, dashboard, dueFollowUps, fromCsv, makeApplicationFromDraft, toCsv } from '../features/tracker/service';
import { canAutofillUrl, materializeStarterSnippets, reorderSnippets, sortSnippets, upsertSitePolicy } from '../features/snippets/service';
import type { Application } from '../storage/schema';

/** Background service worker: the only place that calls external APIs and reads secrets (spec section 4). */
export default defineBackground(() => {
  const settings = localSettings(chromeKv);
  const profile = localProfile(chromeKv);
  const secrets = localSecrets(chromeKv);
  const applications = localApplications(chromeKv);
  const snippets = localSnippets(chromeKv);
  const claude = new ClaudeService();
  const hasSidePanel = typeof chrome.sidePanel?.open === 'function';
  const SNIPPET_MENU_ROOT = 'dux-snippets-root';
  const SNIPPET_MENU_PREFIX = 'dux-snippet:';

  const insertInFocusedField = async (tabId: number, value: string, frameId?: number): Promise<boolean> => {
    const [result] = await chrome.scripting.executeScript({
      target: frameId === undefined ? { tabId } : { tabId, frameIds: [frameId] },
      func: (text: string) => {
        const active = document.activeElement as (HTMLInputElement | HTMLTextAreaElement | HTMLElement | null);
        if (!active) return false;
        if (active instanceof HTMLInputElement) {
          const disallowed = ['password', 'file', 'hidden'];
          if (disallowed.includes(active.type)) return false;
          const start = active.selectionStart ?? active.value.length;
          const end = active.selectionEnd ?? active.value.length;
          active.setRangeText(text, start, end, 'end');
          active.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
          active.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        }
        if (active instanceof HTMLTextAreaElement) {
          const start = active.selectionStart ?? active.value.length;
          const end = active.selectionEnd ?? active.value.length;
          active.setRangeText(text, start, end, 'end');
          active.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
          active.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        }
        if (active.isContentEditable) {
          const ok = document.execCommand('insertText', false, text);
          if (!ok) {
            active.textContent = `${active.textContent ?? ''}${text}`;
          }
          active.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
          active.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        }
        return false;
      },
      args: [value],
    });
    return !!result?.result;
  };

  const refreshSnippetContextMenus = async () => {
    await chrome.contextMenus.removeAll();
    const all = sortSnippets(await snippets.list()).slice(0, 12);
    chrome.contextMenus.create({ id: SNIPPET_MENU_ROOT, title: 'Insert with DUX', contexts: ['editable'] });
    for (const snippet of all) {
      chrome.contextMenus.create({
        id: `${SNIPPET_MENU_PREFIX}${snippet.id}`,
        parentId: SNIPPET_MENU_ROOT,
        title: snippet.label,
        contexts: ['editable'],
      });
    }
  };

  const maybeInjectAutofillPopup = async (tab?: chrome.tabs.Tab) => {
    if (!tab?.id || !tab.url) return;
    const allow = canAutofillUrl(tab.url, await settings.get());
    if (!allow.ok) return;
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['/autofillPopup.js'] });
    } catch {
      // Ignore unsupported pages and missing host-access pages.
    }
  };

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
    'snippets.list': async () => sortSnippets(await snippets.list()),
    'snippets.save': async (snippet) => {
      const saved = await snippets.save(snippet);
      await refreshSnippetContextMenus();
      return saved;
    },
    'snippets.remove': async ({ id }) => {
      await snippets.remove(id);
      await refreshSnippetContextMenus();
    },
    'snippets.reorder': async ({ ids }) => {
      const list = await snippets.list();
      const reordered = reorderSnippets(sortSnippets(list), ids);
      for (const snippet of reordered) {
        await snippets.save(snippet);
      }
      await refreshSnippetContextMenus();
    },
    'snippets.seedStarter': async () => {
      const list = await snippets.list();
      if (list.length > 0) return { created: 0 };
      const starter = materializeStarterSnippets();
      for (const snippet of starter) {
        await snippets.save(snippet);
      }
      await refreshSnippetContextMenus();
      return { created: starter.length };
    },
    'snippets.markUsed': async ({ id }) => {
      const snippet = await snippets.get(id);
      if (!snippet) return;
      await snippets.save({ ...snippet, useCount: snippet.useCount + 1, lastUsedAt: new Date().toISOString() });
      await refreshSnippetContextMenus();
    },
    'snippets.insertActive': async ({ id }) => {
      const snippet = await snippets.get(id);
      if (!snippet) return { inserted: false, message: 'Snippet not found.' };
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (!tab?.id || !tab.url) return { inserted: false, message: 'Open a normal website page first.' };
      const allow = canAutofillUrl(tab.url, await settings.get());
      if (!allow.ok) return { inserted: false, message: allow.reason ?? 'This page is not allowed for autofill.' };
      const inserted = await insertInFocusedField(tab.id, snippet.value);
      if (!inserted) return { inserted: false, message: 'Focus a text field first, then try again.' };
      await snippets.save({ ...snippet, useCount: snippet.useCount + 1, lastUsedAt: new Date().toISOString() });
      await refreshSnippetContextMenus();
      return { inserted: true, message: 'Inserted.' };
    },
    'snippets.popupState': async ({ url }) => {
      const allow = canAutofillUrl(url, await settings.get());
      const list = sortSnippets(await snippets.list()).slice(0, 15).map((s) => ({
        id: s.id,
        label: s.label,
        value: s.value,
        category: s.category,
        sensitive: s.sensitive,
      }));
      return {
        allowed: allow.ok,
        reason: allow.reason ?? '',
        host: allow.host,
        snippets: list,
      };
    },
    'snippets.sitePolicy': async ({ host, mode }) => {
      const next = upsertSitePolicy(await settings.get(), host, mode);
      const saved = await settings.update({ autofill: next.autofill });
      return saved.autofill;
    },
    'panel.mode': () => ({ sidePanel: hasSidePanel }),
  };
  listen(handlers);
  void updateBadge();
  void refreshSnippetContextMenus();
  void chrome.tabs.query({ active: true, lastFocusedWindow: true }).then((tabs) => maybeInjectAutofillPopup(tabs[0])).catch(() => {});

  // Open the same app as a side panel; if the browser has no side panel API, fall back to a popup.
  if (hasSidePanel) {
    void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } else {
    void chrome.action.setPopup({ popup: 'sidepanel.html' });
  }

  const openPanel = async (tab?: chrome.tabs.Tab) => {
    if (hasSidePanel && tab?.windowId !== undefined) {
      await chrome.sidePanel.open({ windowId: tab.windowId });
    } else {
      await chrome.tabs.create({ url: chrome.runtime.getURL('/sidepanel.html') });
    }
  };

  chrome.commands.onCommand.addListener(async (command, tab) => {
    if (command === 'open-panel') {
      await openPanel(tab);
      return;
    }
    if (command !== 'snippet-popup') return;
    const current = tab?.id && tab.url ? tab : (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
    if (!current?.id || !current.url) return;
    const allow = canAutofillUrl(current.url, await settings.get());
    if (!allow.ok) return;
    await chrome.scripting.executeScript({ target: { tabId: current.id }, files: ['/autofillPopup.js'] });
  });

  chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    if (!tab?.id) return;
    const menuId = String(info.menuItemId);
    if (!menuId.startsWith(SNIPPET_MENU_PREFIX)) return;
    const snippetId = menuId.slice(SNIPPET_MENU_PREFIX.length);
    const snippet = await snippets.get(snippetId);
    if (!snippet) return;
    const pageUrl = tab.url ?? info.pageUrl ?? '';
    const allow = canAutofillUrl(pageUrl, await settings.get());
    if (!allow.ok) return;
    const inserted = await insertInFocusedField(tab.id, snippet.value, info.frameId);
    if (!inserted) return;
    await snippets.save({ ...snippet, useCount: snippet.useCount + 1, lastUsedAt: new Date().toISOString() });
    await refreshSnippetContextMenus();
  });

  chrome.tabs.onActivated.addListener(async ({ tabId }) => {
    const tab = await chrome.tabs.get(tabId).catch(() => undefined);
    await maybeInjectAutofillPopup(tab);
  });

  chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
    if (changeInfo.status !== 'complete' && !changeInfo.url) return;
    await maybeInjectAutofillPopup(tab.id === tabId ? tab : undefined);
  });
});




