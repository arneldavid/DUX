import { ClaudeService } from '../services/claude';
import { listen, type Handlers } from '../messaging/router';
import { chromeKv } from '../storage/kv';
import { localProfile, localSecrets, localSettings } from '../storage/repositories/local';
import { DuxError } from '../shared/errors';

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
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const url = tab?.url ?? '';
      let domain = '';
      try { domain = new URL(url).hostname.replace(/^www\./, ''); } catch { /* not a normal web page */ }
      return { url, domain };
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

