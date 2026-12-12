import { useEffect, useState } from 'react';
import { Moon, PenLine, ClipboardList, MessageSquareText, Settings as SettingsIcon, Sun } from 'lucide-react';
import { send } from '../../messaging/client';
import type { Settings } from '../../storage/schema';
import { PROVIDERS, PROVIDER_INFO, PROVIDER_SECRET_KEY } from '../../shared/providers';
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
  const [onboarding, setOnboarding] = useState<{ hasAiProvider: boolean; hasResume: boolean; hasSnippets: boolean } | null>(null);
  const [dismissOnboarding, setDismissOnboarding] = useState(false);
  const page = usePageInfo();

  const loadOnboarding = async () => {
    const [secretStatus, profile, snippets, cfg] = await Promise.all([
      send('secrets.status'),
      send('profile.get'),
      send('snippets.list'),
      send('settings.get'),
    ]);
    // Ready = at least one provider with a model and (if it needs one) a saved key.
    const aiReady = PROVIDERS.some((p) => cfg.ai[p].models.length > 0 && (!PROVIDER_INFO[p].requiresKey || secretStatus[PROVIDER_SECRET_KEY[p]]));
    setOnboarding({
      hasAiProvider: aiReady,
      hasResume: !!profile.resumeText.trim(),
      hasSnippets: snippets.length > 0,
    });
  };

  useEffect(() => {
    void send('settings.get').then(setSettings).catch(() => {});
    void send('panel.mode').then((m) => setPopupMode(!m.sidePanel)).catch(() => {});
    void loadOnboarding().catch(() => setOnboarding(null));
  }, []);

  useEffect(() => {
    void loadOnboarding().catch(() => {});
  }, [tab]);

  useEffect(() => {
    document.documentElement.dataset.theme = settings?.theme ?? 'system';
  }, [settings?.theme]);

  const dark =
    settings?.theme === 'dark' ||
    (settings?.theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const toggleTheme = async () => setSettings(await send('settings.update', { theme: dark ? 'light' : 'dark' }));
  const showOnboarding = !!onboarding && !dismissOnboarding && (!onboarding.hasAiProvider || !onboarding.hasResume || !onboarding.hasSnippets);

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
          {showOnboarding && (
            <section className="mb-3 rounded-[var(--radius-card)] border border-[var(--card-border)] bg-[var(--card)] p-3 shadow-[var(--shadow)] backdrop-blur-md">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">First run checklist</h2>
                <button className="text-xs text-muted hover:text-ink" onClick={() => setDismissOnboarding(true)}>Hide</button>
              </div>
              <ol className="space-y-1 text-xs text-muted">
                <li className={onboarding.hasAiProvider ? 'text-success' : ''}>{onboarding.hasAiProvider ? '✓' : '•'} Set up an AI provider (key + model)</li>
                <li className={onboarding.hasResume ? 'text-success' : ''}>{onboarding.hasResume ? '✓' : '•'} Add resume text in My profile</li>
                <li className={onboarding.hasSnippets ? 'text-success' : ''}>{onboarding.hasSnippets ? '✓' : '•'} Add your first snippets</li>
              </ol>
              <div className="mt-2 flex flex-wrap gap-2">
                <button className="rounded-lg border border-[var(--card-border)] bg-field px-2.5 py-1 text-xs" onClick={() => setTab('settings')}>Open Settings</button>
                <button className="rounded-lg border border-[var(--card-border)] bg-field px-2.5 py-1 text-xs" onClick={() => setTab('snippets')}>Open Snippets</button>
                <button className="rounded-lg border border-[var(--card-border)] bg-field px-2.5 py-1 text-xs" onClick={() => setTab('write')}>Open Write</button>
              </div>
            </section>
          )}
          {tab === 'write' && <WriteTab page={page} />}
          {tab === 'tracker' && <TrackerTab />}
          {tab === 'snippets' && <SnippetsTab />}
          {tab === 'settings' && <SettingsTab settings={settings} onSettings={setSettings} />}
        </main>
      </div>
    </ToastProvider>
  );
}


