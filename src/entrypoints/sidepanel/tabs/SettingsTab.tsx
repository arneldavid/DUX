import { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { send } from '../../../messaging/client';
import { toDuxError } from '../../../shared/errors';
import { STORAGE_KEYS } from '../../../shared/constants';
import type { Profile, Settings } from '../../../storage/schema';
import { Button, Card, Input, IconButton, Tag, useToast } from '../../../ui/components';

interface Props {
  settings: Settings | null;
  onSettings: (s: Settings) => void;
}

export function SettingsTab({ settings, onSettings }: Props) {
  const toast = useToast();
  const [hasClaudeKey, setHasClaudeKey] = useState<boolean | null>(null);
  const [claudeKey, setClaudeKey] = useState('');
  const [showClaudeKey, setShowClaudeKey] = useState(false);

  const [hasAirtableToken, setHasAirtableToken] = useState<boolean | null>(null);
  const [airtableToken, setAirtableToken] = useState('');
  const [showAirtableToken, setShowAirtableToken] = useState(false);

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [savedProfile, setSavedProfile] = useState<Profile | null>(null);
  const [savedAirtable, setSavedAirtable] = useState<Settings['airtable'] | null>(null);
  const [airtableStatus, setAirtableStatus] = useState<{ enabled: boolean; connected: boolean; unsaved: number; callsThisMonth: number; month: string } | null>(null);

  useEffect(() => {
    void send('secrets.status').then((s) => {
      setHasClaudeKey(s.claudeApiKey);
      setHasAirtableToken(s.airtableToken);
    }).catch(() => {
      setHasClaudeKey(false);
      setHasAirtableToken(false);
    });

    void send('profile.get').then((p) => {
      setProfile(p);
      setSavedProfile(p);
    }).catch(() => {
      setProfile(null);
      setSavedProfile(null);
    });

    void send('airtable.status').then(setAirtableStatus).catch(() => setAirtableStatus(null));
  }, []);

  useEffect(() => {
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local') return;
      const keys = [STORAGE_KEYS.applications, STORAGE_KEYS.snippets, STORAGE_KEYS.settings, STORAGE_KEYS.profile, 'dux:airtable-meta'];
      if (!keys.some((key) => key in changes)) return;
      void send('airtable.status').then(setAirtableStatus).catch(() => {});
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, []);

  useEffect(() => {
    if (!settings) return;
    if (!savedAirtable) setSavedAirtable(settings.airtable);
  }, [settings, savedAirtable]);

  const profileDirty = useMemo(() =>
    !!profile && !!savedProfile && JSON.stringify(profile) !== JSON.stringify(savedProfile),
  [profile, savedProfile]);

  const airtableDirty = useMemo(() =>
    !!settings && !!savedAirtable && JSON.stringify(settings.airtable) !== JSON.stringify(savedAirtable),
  [settings, savedAirtable]);

  const localUnsaved = Number(profileDirty) + Number(airtableDirty);
  const totalUnsaved = (airtableStatus?.unsaved ?? 0) + localUnsaved;

  const hasPendingChanges = profileDirty || airtableDirty || ((airtableStatus?.unsaved ?? 0) > 0);

  async function saveClaudeKey() {
    setBusy(true);
    setMessage(null);
    try {
      const typed = claudeKey.trim();
      if (!typed) throw new Error('Paste a key first.');
      await send('secrets.set', { claudeApiKey: typed });
      setHasClaudeKey(true);
      setClaudeKey('');
      setMessage({ ok: true, text: 'Claude key saved.' });
    } catch (e) {
      setMessage({ ok: false, text: toDuxError(e).message });
    } finally {
      setBusy(false);
    }
  }

  async function testClaudeKey() {
    setBusy(true);
    setMessage(null);
    try {
      await send('claude.testKey');
      setMessage({ ok: true, text: 'Claude key works.' });
    } catch (e) {
      setMessage({ ok: false, text: toDuxError(e).message });
    } finally {
      setBusy(false);
    }
  }

  async function removeClaudeKey() {
    await send('secrets.set', { claudeApiKey: '' });
    setHasClaudeKey(false);
    setClaudeKey('');
    setMessage(null);
    toast('Claude key removed.');
  }

  async function saveAirtableTokenOnly() {
    setBusy(true);
    setMessage(null);
    try {
      const typed = airtableToken.trim();
      if (!typed) throw new Error('Paste a token first.');
      await send('secrets.set', { airtableToken: typed });
      setHasAirtableToken(true);
      setAirtableToken('');
      setMessage({ ok: true, text: 'Airtable token saved.' });
      setAirtableStatus(await send('airtable.status'));
    } catch (e) {
      setMessage({ ok: false, text: toDuxError(e).message });
    } finally {
      setBusy(false);
    }
  }

  async function testAirtableConnection() {
    if (!settings) return;
    setBusy(true);
    setMessage(null);
    try {
      const check = await send('airtable.testConnection', { baseId: settings.airtable.baseId });
      if (!check.ok) {
        setMessage({ ok: false, text: `Airtable schema mismatch: ${check.missing.join('; ')}` });
      } else {
        setMessage({ ok: true, text: 'Airtable connection is valid.' });
      }
    } catch (e) {
      setMessage({ ok: false, text: toDuxError(e).message });
    } finally {
      setBusy(false);
    }
  }

  async function airtableSync() {
    try {
      const result = await send('airtable.saveAll');
      toast(`Airtable synced. ${result.saved} records updated.`);
      setAirtableStatus(await send('airtable.status'));
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    }
  }

  async function saveChanges() {
    if (!settings || !profile) return;
    setBusy(true);
    try {
      let nextSettings = settings;
      if (airtableDirty) {
        nextSettings = await send('settings.update', { airtable: settings.airtable });
        onSettings(nextSettings);
        setSavedAirtable(nextSettings.airtable);
      }

      if (profileDirty) {
        const saved = await send('profile.save', profile);
        setProfile(saved);
        setSavedProfile(saved);
      }

      if (nextSettings.airtable.enabled && (await send('airtable.status')).connected) {
        await send('airtable.saveAll');
      }

      setAirtableStatus(await send('airtable.status'));
      toast('Changes saved.');
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 pt-2">
      <Card title="AI connection">
        <div className="mb-2 flex items-center gap-2">
          <span className="text-xs font-medium text-muted">Claude API key</span>
          {hasClaudeKey !== null && <Tag tone={hasClaudeKey ? 'success' : 'accent'}>{hasClaudeKey ? 'Saved' : 'Not set'}</Tag>}
        </div>
        <details className="mt-2 rounded-xl border border-[var(--card-border)] bg-neutral px-3 py-2">
          <summary className="cursor-pointer text-xs font-medium text-muted">AI setup</summary>
          <div className="mt-2">
            <div className="flex items-end gap-2">
              <Input
                className="flex-1"
                label="Paste Claude key"
                type={showClaudeKey ? 'text' : 'password'}
                value={claudeKey}
                onChange={(e) => setClaudeKey(e.target.value)}
                placeholder={hasClaudeKey ? '•••••••• (saved)' : 'sk-ant-…'}
                icon={<KeyRound size={18} strokeWidth={1.75} />}
                autoComplete="off"
                spellCheck={false}
              />
              <IconButton label={showClaudeKey ? 'Hide key' : 'Show key'} onClick={() => setShowClaudeKey((v) => !v)} className="mb-0.5">
                {showClaudeKey ? <EyeOff size={18} strokeWidth={1.75} /> : <Eye size={18} strokeWidth={1.75} />}
              </IconButton>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={saveClaudeKey} disabled={busy || !claudeKey.trim()}>Save key</Button>
              <Button className="h-8 px-3 text-xs" variant="ghost" onClick={testClaudeKey} disabled={busy || !hasClaudeKey}>Test key</Button>
              {hasClaudeKey && <Button className="h-8 px-3 text-xs" variant="ghost" onClick={removeClaudeKey}>Remove key</Button>}
            </div>
          </div>
        </details>
      </Card>

      <Card title="Airtable connection">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => void airtableSync()} disabled={!airtableStatus?.connected || !settings?.airtable.enabled}>Airtable Sync</Button>
          {airtableStatus && (
            <Tag tone={airtableStatus.unsaved > 0 ? 'danger' : 'success'}>
              {airtableStatus.unsaved > 0 ? `${airtableStatus.unsaved} unsaved` : 'Synced'}
            </Tag>
          )}
        </div>

        {airtableStatus && (
          <p className="mt-2 text-xs text-muted">
            Unsaved changes: <span className={totalUnsaved > 0 ? 'text-danger' : 'text-success'}>{totalUnsaved}</span>
            {' '}· Sync pending: {airtableStatus.unsaved}
            {' '}· Local form edits: {localUnsaved}
            {' '}· Calls this month: {airtableStatus.callsThisMonth}/1000 ({airtableStatus.month})
          </p>
        )}

        {settings && (
          <details className="mt-3 rounded-xl border border-[var(--card-border)] bg-neutral px-3 py-2">
            <summary className="cursor-pointer text-xs font-medium text-muted">Airtable setup</summary>
            <div className="mt-2">
            <div className="mb-2 flex items-center gap-2">
              <span className="text-xs font-medium text-muted">Airtable token</span>
              {hasAirtableToken !== null && <Tag tone={hasAirtableToken ? 'success' : 'accent'}>{hasAirtableToken ? 'Saved' : 'Not set'}</Tag>}
            </div>
            <div className="flex items-end gap-2">
              <Input
                className="flex-1"
                label="Paste Airtable token"
                type={showAirtableToken ? 'text' : 'password'}
                value={airtableToken}
                onChange={(e) => setAirtableToken(e.target.value)}
                placeholder={hasAirtableToken ? '•••••••• (saved)' : 'pat...'}
                icon={<KeyRound size={18} strokeWidth={1.75} />}
                autoComplete="off"
                spellCheck={false}
              />
              <IconButton label={showAirtableToken ? 'Hide token' : 'Show token'} onClick={() => setShowAirtableToken((v) => !v)} className="mb-0.5">
                {showAirtableToken ? <EyeOff size={18} strokeWidth={1.75} /> : <Eye size={18} strokeWidth={1.75} />}
              </IconButton>
            </div>
            <div className="mt-2 flex gap-2">
              <Button onClick={saveAirtableTokenOnly} disabled={busy || !airtableToken.trim()}>Save token</Button>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
              <Input
                label="Airtable Base ID"
                value={settings.airtable.baseId}
                onChange={(e) => onSettings({ ...settings, airtable: { ...settings.airtable, baseId: e.target.value } })}
                placeholder="app..."
              />
              <Input
                label="Applications table"
                value={settings.airtable.applicationsTable}
                onChange={(e) => onSettings({ ...settings, airtable: { ...settings.airtable, applicationsTable: e.target.value } })}
              />
              <Input
                label="Snippets table"
                value={settings.airtable.snippetsTable}
                onChange={(e) => onSettings({ ...settings, airtable: { ...settings.airtable, snippetsTable: e.target.value } })}
              />
              <Input
                label="Config table"
                value={settings.airtable.configTable}
                onChange={(e) => onSettings({ ...settings, airtable: { ...settings.airtable, configTable: e.target.value } })}
              />
            </div>
            <div className="mt-2 flex items-center gap-2 text-xs">
              <label className="inline-flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={settings.airtable.enabled}
                  onChange={(e) => onSettings({ ...settings, airtable: { ...settings.airtable, enabled: e.target.checked } })}
                />
                Enable Airtable sync
              </label>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <Button className="h-8 px-3 text-xs" variant="ghost" onClick={testAirtableConnection} disabled={busy || !settings.airtable.baseId.trim()}>
                {busy ? 'Testing…' : 'Test connection'}
              </Button>
            </div>
            </div>
          </details>
        )}
      </Card>

      <Card title="My profile">
        {!profile ? (
          <p className="text-sm text-muted">Loading profile…</p>
        ) : (
          <div className="flex flex-col gap-3">
            <Input label="Full name" value={profile.fullName} onChange={(e) => setProfile({ ...profile, fullName: e.target.value })} />
            <Input label="Sign-off" value={profile.signOff} onChange={(e) => setProfile({ ...profile, signOff: e.target.value })} />
            <Input label="Email (kept local)" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} />
            <Input label="Phone (kept local)" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
            <div>
              <label htmlFor="resume" className="mb-1 block text-xs font-medium text-muted">Resume text</label>
              <textarea id="resume" rows={7} value={profile.resumeText} onChange={(e) => setProfile({ ...profile, resumeText: e.target.value })} className="w-full rounded-xl bg-field px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="about" className="mb-1 block text-xs font-medium text-muted">About me</label>
              <textarea id="about" rows={5} value={profile.aboutMeText} onChange={(e) => setProfile({ ...profile, aboutMeText: e.target.value })} className="w-full rounded-xl bg-field px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="samples" className="mb-1 block text-xs font-medium text-muted">Style samples (up to 3, one per block separated by ---)</label>
              <textarea
                id="samples"
                rows={6}
                value={profile.styleSamples.join('\n---\n')}
                onChange={(e) => setProfile({ ...profile, styleSamples: e.target.value.split(/\n---\n/g).map((s) => s.trim()).filter(Boolean).slice(0, 3) })}
                className="w-full rounded-xl bg-field px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="banned" className="mb-1 block text-xs font-medium text-muted">Phrases to avoid (one per line)</label>
              <textarea
                id="banned"
                rows={4}
                value={profile.bannedPhrases.join('\n')}
                onChange={(e) => setProfile({ ...profile, bannedPhrases: e.target.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) })}
                className="w-full rounded-xl bg-field px-3 py-2 text-sm"
              />
            </div>
          </div>
        )}
      </Card>

      <div className="sticky bottom-0 z-10 rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-2 backdrop-blur-md">
        <div className="flex justify-center">
          <Button className="min-w-[200px]" onClick={() => void saveChanges()} disabled={busy || !hasPendingChanges}>
          {busy ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
        {!hasPendingChanges && <p className="mt-1 text-xs text-muted">No pending changes.</p>}
      </div>

      {message && (
        <p role="status" className={`text-sm ${message.ok ? 'text-success' : 'text-danger'}`}>{message.text}</p>
      )}
    </div>
  );
}

