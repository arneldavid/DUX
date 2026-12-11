import { useEffect, useState } from 'react';
import { Moon, PenLine, ClipboardList, MessageSquareText, Settings as SettingsIcon, Sun } from 'lucide-react';
import { send } from '../../messaging/client';
import type { Settings } from '../../storage/schema';
import { IconButton, Tag, ToastProvider } from '../../ui/components';
import { PAGE_TYPE_LABEL } from '../../features/capture/pageInfo';
import { usePageInfo } from './usePageInfo';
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
  const [popupMode, setPopupMode] = useState(false);
  const page = usePageInfo();

  useEffect(() => {
    void send('settings.get').then(setSettings).catch(() => {});
    void send('panel.mode').then((m) => setPopupMode(!m.sidePanel)).catch(() => {});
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
        <header className="px-4 pb-2 pt-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h1 className="bg-gradient-to-r from-primary to-secondary bg-clip-text text-2xl font-bold text-transparent">DUX</h1>
              {page?.domain && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Tag tone="grey">{page.domain}</Tag>
                  <Tag tone={page.pageType === 'unsupported' || page.pageType === 'linkedin-other' ? 'accent' : 'primary'}>{PAGE_TYPE_LABEL[page.pageType]}</Tag>
                </div>
              )}
            </div>
            <IconButton label={dark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={toggleTheme}>
              {dark ? <Sun size={20} strokeWidth={1.75} /> : <Moon size={20} strokeWidth={1.75} />}
            </IconButton>
          </div>
          <nav aria-label="Main" className="mt-2 grid grid-cols-4 gap-1 rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-1.5 backdrop-blur-md">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                aria-current={tab === id ? 'page' : undefined}
                className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                  tab === id ? 'bg-primary/15 text-primary' : 'text-muted'
                }`}
              >
                <Icon size={16} strokeWidth={1.75} aria-hidden />
                {label}
              </button>
            ))}
          </nav>
        </header>

        <main className="flex-1 overflow-y-auto px-4 pb-4">
          {tab === 'write' && <WriteTab page={page} />}
          {tab === 'tracker' && <TrackerTab />}
          {tab === 'snippets' && <SnippetsTab />}
          {tab === 'settings' && <SettingsTab settings={settings} onSettings={setSettings} />}
        </main>
      </div>
    </ToastProvider>
  );
}


