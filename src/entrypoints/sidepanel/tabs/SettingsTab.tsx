import { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { send } from '../../../messaging/client';
import { toDuxError } from '../../../shared/errors';
import type { Profile, Settings } from '../../../storage/schema';
import { Button, Card, Input, IconButton, Tag, useToast } from '../../../ui/components';

interface Props {
  settings: Settings | null;
  onSettings: (s: Settings) => void;
}

export function SettingsTab({ settings, onSettings }: Props) {
  const toast = useToast();
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [key, setKey] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [hasAirtableToken, setHasAirtableToken] = useState<boolean | null>(null);
  const [airtableToken, setAirtableToken] = useState('');
  const [showAirtableToken, setShowAirtableToken] = useState(false);
  const [airtableStatus, setAirtableStatus] = useState<{ enabled: boolean; connected: boolean; unsaved: number; callsThisMonth: number; month: string } | null>(null);

  useEffect(() => {
    void send('secrets.status').then((s) => {
      setHasKey(s.claudeApiKey);
      setHasAirtableToken(s.airtableToken);
    }).catch(() => {
      setHasKey(false);
      setHasAirtableToken(false);
    });
    void send('profile.get').then(setProfile).catch(() => setProfile(null));
    void send('airtable.status').then(setAirtableStatus).catch(() => setAirtableStatus(null));
  }, []);

  // The saved key never comes back to the UI; only whether one exists.
  async function saveClaudeKey() {
    setBusy(true);
    setMessage(null);
    try {
      const typed = key.trim();
      if (!typed) throw new Error('Paste a key first.');
      await send('secrets.set', { claudeApiKey: typed });
      setHasKey(true);
      setKey('');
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

  async function removeKey() {
    await send('secrets.set', { claudeApiKey: '' });
    setHasKey(false);
    setKey('');
    setMessage(null);
    toast('API key removed.');
  }

  async function saveAirtableSettings() {
    if (!settings) return;
    setBusy(true);
    setMessage(null);
    try {
      const token = airtableToken.trim();
      if (token) await send('secrets.set', { airtableToken: token });
      const check = await send('airtable.testConnection', { baseId: settings.airtable.baseId });
      if (!check.ok) {
        setMessage({ ok: false, text: `Airtable is missing required schema: ${check.missing.join('; ')}` });
        return;
      }
      const next = await send('settings.update', { airtable: { ...settings.airtable, enabled: true } });
      onSettings(next);
      setHasAirtableToken(true);
      setAirtableToken('');
      setAirtableStatus(await send('airtable.status'));
      setMessage({ ok: true, text: 'Airtable connected.' });
    } catch (e) {
      setMessage({ ok: false, text: toDuxError(e).message });
    } finally {
      setBusy(false);
    }
  }

  async function saveToAirtable() {
    try {
      const result = await send('airtable.saveAll');
      toast(`Saved ${result.saved} records to Airtable.`);
      setAirtableStatus(await send('airtable.status'));
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    }
  }

  async function reloadFromAirtable() {
    try {
      await send('airtable.reload', { discardUnsaved: false });
      toast('Reloaded from Airtable.');
    } catch (e) {
      const err = toDuxError(e);
      if (err.code === 'bad_request' && err.message.includes('unsaved')) {
        const ok = confirm('You have unsaved local changes. Discard local changes and reload from Airtable?');
        if (!ok) return;
        await send('airtable.reload', { discardUnsaved: true });
        toast('Reloaded from Airtable.');
      } else {
        toast(err.message, 'error');
      }
    }
    setAirtableStatus(await send('airtable.status'));
    setProfile(await send('profile.get'));
    onSettings(await send('settings.get'));
  }

  async function saveProfile() {
    if (!profile) return;
    setBusy(true);
    try {
      const saved = await send('profile.save', profile);
      setProfile(saved);
      toast('Profile saved.');
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 pt-2">
      <Card title="Connections">
        <div className="mb-2 flex items-center gap-2">
          <span className="text-xs font-medium text-muted">Claude API key</span>
          {hasKey !== null && <Tag tone={hasKey ? 'success' : 'accent'}>{hasKey ? 'Saved' : 'Not set'}</Tag>}
        </div>
        <div className="flex items-end gap-2">
          <Input
            className="flex-1"
            label="Paste a new key"
            type={show ? 'text' : 'password'}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder={hasKey ? '•••••••• (saved)' : 'sk-ant-…'}
            icon={<KeyRound size={18} strokeWidth={1.75} />}
            autoComplete="off"
            spellCheck={false}
          />
          <IconButton label={show ? 'Hide key' : 'Show key'} onClick={() => setShow((v) => !v)} className="mb-0.5">
            {show ? <EyeOff size={18} strokeWidth={1.75} /> : <Eye size={18} strokeWidth={1.75} />}
          </IconButton>
        </div>
        {message && (
          <p role="status" className={`mt-2 text-sm ${message.ok ? 'text-success' : 'text-danger'}`}>{message.text}</p>
        )}
        <div className="mt-3 flex gap-2">
          <Button onClick={saveClaudeKey} disabled={busy || !key.trim()}>Save key</Button>
        </div>
        <details className="mt-2 rounded-xl border border-[var(--card-border)] bg-neutral px-3 py-2">
          <summary className="cursor-pointer text-xs font-medium text-muted">Advanced key actions</summary>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button className="h-8 px-3 text-xs" variant="ghost" onClick={testClaudeKey} disabled={busy || !hasKey}>Test saved key</Button>
            {hasKey && <Button className="h-8 px-3 text-xs" variant="ghost" onClick={removeKey}>Remove key</Button>}
          </div>
        </details>
        <p className="mt-3 text-xs text-muted">
          Stored only in this browser. Use a key made just for DUX, with a monthly spend limit set in the Claude Console.
        </p>

        <hr className="my-4 border-[var(--card-border)]" />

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

        <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
          <Input
            label="Airtable Base ID"
            value={settings?.airtable.baseId ?? ''}
            onChange={(e) => settings && onSettings({ ...settings, airtable: { ...settings.airtable, baseId: e.target.value } })}
            placeholder="app..."
          />
          <Input
            label="Applications table"
            value={settings?.airtable.applicationsTable ?? 'Applications'}
            onChange={(e) => settings && onSettings({ ...settings, airtable: { ...settings.airtable, applicationsTable: e.target.value } })}
          />
          <Input
            label="Snippets table"
            value={settings?.airtable.snippetsTable ?? 'Snippets'}
            onChange={(e) => settings && onSettings({ ...settings, airtable: { ...settings.airtable, snippetsTable: e.target.value } })}
          />
          <Input
            label="Config table"
            value={settings?.airtable.configTable ?? 'Config'}
            onChange={(e) => settings && onSettings({ ...settings, airtable: { ...settings.airtable, configTable: e.target.value } })}
          />
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={async () => {
            if (!settings) return;
            const saved = await send('settings.update', { airtable: settings.airtable });
            onSettings(saved);
            setAirtableStatus(await send('airtable.status'));
            toast('Airtable settings saved locally.');
          }}>Save Airtable settings</Button>
          <Button variant="ghost" onClick={() => void saveToAirtable()} disabled={!airtableStatus?.connected || !airtableStatus?.enabled}>Save to Airtable</Button>
          <Button variant="ghost" onClick={() => void reloadFromAirtable()} disabled={!airtableStatus?.connected}>Reload from Airtable</Button>
        </div>
        <details className="mt-2 rounded-xl border border-[var(--card-border)] bg-neutral px-3 py-2">
          <summary className="cursor-pointer text-xs font-medium text-muted">Advanced Airtable actions</summary>
          <div className="mt-2 flex flex-wrap gap-2">
          <Button
            className="h-8 px-3 text-xs"
            variant="ghost"
            onClick={async () => {
              if (!settings) return;
              const saved = await send('settings.update', { airtable: settings.airtable });
              onSettings(saved);
              await saveAirtableSettings();
            }}
            disabled={busy || !settings?.airtable.baseId.trim()}
          >
            {busy ? 'Testing…' : 'Test Airtable connection'}
          </Button>
          </div>
        </details>
        {airtableStatus && (
          <p className="mt-2 text-xs text-muted">
            Unsaved changes: {airtableStatus.unsaved} · Airtable calls this month: {airtableStatus.callsThisMonth}/1000 ({airtableStatus.month})
          </p>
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
            <Button onClick={saveProfile} disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</Button>
          </div>
        )}
      </Card>
    </div>
  );
}

