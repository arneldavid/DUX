import { useEffect, useState } from 'react';
import { Moon, PenLine, ClipboardList, MessageSquareText, Settings as SettingsIcon, Sun } from 'lucide-react';
import { send } from '../../messaging/client';
import type { Settings } from '../../storage/schema';
import { IconButton, Tag, ToastProvider } from '../../ui/components';
import { WriteTab } from './tabs/WriteTab';
import { TrackerTab } from './tabs/TrackerTab';
import { SnippetsTab } from './tabs/SnippetsTab';
import { SettingsTab } from './tabs/SettingsTab';

const TABS = [
  { id: 'write', label: 'Write', icon: PenLine },
  { id: 'tracker', label: 'Tracker', icon: ClipboardList },
  { id: 'snippets', label: 'Snippets', icon: MessageSquareText },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
] as const;
type TabId = (typeof TABS)[number]['id'];

export function App() {
  const [tab, setTab] = useState<TabId>('write');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [domain, setDomain] = useState('');
  const [popupMode, setPopupMode] = useState(false);

  useEffect(() => {
    void send('settings.get').then(setSettings).catch(() => {});
    void send('panel.mode').then((m) => setPopupMode(!m.sidePanel)).catch(() => {});
    const refresh = () => void send('tab.active').then((t) => setDomain(t.domain)).catch(() => {});
    refresh();
    chrome.tabs.onActivated.addListener(refresh);
    chrome.tabs.onUpdated.addListener(refresh);
    return () => {
      chrome.tabs.onActivated.removeListener(refresh);
      chrome.tabs.onUpdated.removeListener(refresh);
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = settings?.theme ?? 'system';
  }, [settings?.theme]);

  const dark =
    settings?.theme === 'dark' ||
    (settings?.theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const toggleTheme = async () => setSettings(await send('settings.update', { theme: dark ? 'light' : 'dark' }));

  return (
    <ToastProvider>
      <div className={`mx-auto flex h-full flex-col ${popupMode ? 'h-[580px] w-[400px]' : 'max-w-xl'}`}>
        <header className="flex items-center justify-between gap-2 px-4 pb-2 pt-4">
          <div className="min-w-0">
            <h1 className="bg-gradient-to-r from-primary to-secondary bg-clip-text text-2xl font-bold text-transparent">DUX</h1>
            {domain && <Tag tone="grey">{domain}</Tag>}
          </div>
          <IconButton label={dark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={toggleTheme}>
            {dark ? <Sun size={20} strokeWidth={1.75} /> : <Moon size={20} strokeWidth={1.75} />}
          </IconButton>
        </header>

        <main className="flex-1 overflow-y-auto px-4 pb-4">
          {tab === 'write' && <WriteTab />}
          {tab === 'tracker' && <TrackerTab />}
          {tab === 'snippets' && <SnippetsTab />}
          {tab === 'settings' && <SettingsTab settings={settings} onSettings={setSettings} />}
        </main>

        <nav aria-label="Main" className="grid grid-cols-4 gap-1 border-t border-[var(--card-border)] bg-[var(--card)] p-2 backdrop-blur-md">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              aria-current={tab === id ? 'page' : undefined}
              className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-xs font-medium transition ${
                tab === id ? 'bg-primary/15 text-primary' : 'text-muted'
              }`}
            >
              <Icon size={20} strokeWidth={1.75} aria-hidden />
              {label}
            </button>
          ))}
        </nav>
      </div>
    </ToastProvider>
  );
}

