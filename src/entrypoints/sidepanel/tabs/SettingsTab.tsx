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

  useEffect(() => {
    void send('secrets.status').then((s) => setHasKey(s.claudeApiKey)).catch(() => setHasKey(false));
    void send('profile.get').then(setProfile).catch(() => setProfile(null));
  }, []);

  // The saved key never comes back to the UI; only whether one exists.
  async function saveAndTest() {
    setBusy(true);
    setMessage(null);
    try {
      const typed = key.trim();
      if (typed) await send('secrets.set', { claudeApiKey: typed });
      await send('claude.testKey');
      setHasKey(true);
      setKey('');
      setMessage({ ok: true, text: 'Your key works.' });
    } catch (e) {
      if (key.trim()) setHasKey(true);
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

  async function setTheme(theme: Settings['theme']) {
    onSettings(await send('settings.update', { theme }));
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
          <Button onClick={saveAndTest} disabled={busy || (!key.trim() && !hasKey)}>
            {busy ? 'Testing…' : key.trim() ? 'Save and test' : 'Test key'}
          </Button>
          {hasKey && <Button variant="ghost" onClick={removeKey}>Remove key</Button>}
        </div>
        <p className="mt-3 text-xs text-muted">
          Stored only in this browser. Use a key made just for DUX, with a monthly spend limit set in the Claude Console.
        </p>
      </Card>

      <Card title="Appearance">
        <label htmlFor="theme" className="mb-1 block text-xs font-medium text-muted">Theme</label>
        <select
          id="theme"
          value={settings?.theme ?? 'system'}
          onChange={(e) => void setTheme(e.target.value as Settings['theme'])}
          className="h-10 w-full rounded-xl bg-field px-3 text-sm"
        >
          <option value="system">Match my system</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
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

