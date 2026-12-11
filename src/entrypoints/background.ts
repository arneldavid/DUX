import { ClaudeService } from '../services/claude';
import { listen, type Handlers } from '../messaging/router';
import { chromeKv } from '../storage/kv';
import { localProfile, localSecrets, localSettings } from '../storage/repositories/local';
import { STORAGE_KEYS } from '../shared/constants';
import { readVersioned, writeVersioned } from '../storage/versioned';
import { WriteDraftSchema } from '../features/capture/draft';
import { DuxError } from '../shared/errors';
import { activeTabInfo, captureActiveTab, guessCompanyWebsite } from '../features/capture/service';
import { generateLetter, refineLetter, shortMessage } from '../features/letters/service';
import { researchCompany } from '../features/research/service';

/** Background service worker: the only place that calls external APIs and reads secrets (spec section 4). */
export default defineBackground(() => {
  const settings = localSettings(chromeKv);
  const profile = localProfile(chromeKv);
  const secrets = localSecrets(chromeKv);
  const claude = new ClaudeService();
  const hasSidePanel = typeof chrome.sidePanel?.open === 'function';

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
    'panel.mode': () => ({ sidePanel: hasSidePanel }),
  };
  listen(handlers);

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




