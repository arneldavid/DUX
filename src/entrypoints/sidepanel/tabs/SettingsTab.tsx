import { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { send } from '../../../messaging/client';
import { toDuxError } from '../../../shared/errors';
import type { Settings } from '../../../storage/schema';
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

  useEffect(() => {
    void send('secrets.status').then((s) => setHasKey(s.claudeApiKey)).catch(() => setHasKey(false));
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
    </div>
  );
}

