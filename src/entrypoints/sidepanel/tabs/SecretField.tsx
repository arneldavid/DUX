import { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Trash2 } from 'lucide-react';
import { send } from '../../../messaging/client';
import type { SecretsStatus } from '../../../messaging/types';
import { credentialProblem, type CredentialKind } from '../../../shared/credentials';
import { toDuxError } from '../../../shared/errors';
import { Button, IconButton, Input, Tag } from '../../../ui/components';

export type StatusLine = { ok: boolean; text: string } | null;

interface Props {
  id: string;
  /** Which secret this field stores. */
  field: keyof SecretsStatus;
  kind: CredentialKind;
  label: string;
  placeholder: string;
  required: boolean;
  secrets: SecretsStatus | null;
  onSecrets: (s: SecretsStatus) => void;
  /** Runs right after a successful save (used to test the new key straight away). */
  afterSave?: () => Promise<void> | void;
  /** Extra buttons shown next to Save / Remove (e.g. Test). */
  actions?: React.ReactNode;
  status: StatusLine;
  onStatus: (s: StatusLine) => void;
}

/**
 * One place for every secret in Settings: paste → check format → save, remove with a confirm step,
 * and a status line right under the field. Saved values are never shown, only whether one exists.
 */
export function SecretField({ id, field, kind, label, placeholder, required, secrets, onSecrets, afterSave, actions, status, onStatus }: Props) {
  const saved = !!secrets?.[field];
  const [value, setValue] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const problem = value.trim() ? credentialProblem(kind, value) : null;

  useEffect(() => {
    if (!confirmRemove) return;
    const t = setTimeout(() => setConfirmRemove(false), 4000);
    return () => clearTimeout(t);
  }, [confirmRemove]);

  async function save() {
    if (problem) return;
    setBusy(true);
    onStatus(null);
    try {
      await send('secrets.set', { [field]: value.trim() });
      onSecrets(await send('secrets.status'));
      setValue('');
      setShow(false);
      onStatus({ ok: true, text: 'Saved.' });
      await afterSave?.();
    } catch (e) {
      onStatus({ ok: false, text: toDuxError(e).message });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirmRemove) {
      setConfirmRemove(true);
      return;
    }
    setConfirmRemove(false);
    setBusy(true);
    try {
      await send('secrets.set', { [field]: '' });
      onSecrets(await send('secrets.status'));
      onStatus({ ok: true, text: 'Removed from this browser.' });
    } catch (e) {
      onStatus({ ok: false, text: toDuxError(e).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-1 flex items-center gap-2">
        <span className="text-xs font-medium text-muted">{label}</span>
        {(required || saved) && <Tag tone={saved ? 'success' : 'accent'}>{saved ? 'Saved' : 'Not set'}</Tag>}
      </div>
      <div className="flex items-end gap-2">
        <Input
          className="flex-1"
          id={id}
          label={saved ? `Replace ${label.replace(' (optional)', '')}` : `Paste ${label.replace(' (optional)', '')}`}
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && value.trim() && !problem) void save(); }}
          placeholder={saved ? '•••••••• (saved, paste to replace)' : placeholder}
          icon={<KeyRound size={18} strokeWidth={1.75} />}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={!!problem}
          aria-describedby={problem ? `${id}-problem` : undefined}
        />
        <IconButton label={show ? 'Hide' : 'Show'} onClick={() => setShow((v) => !v)} className="mb-0.5">
          {show ? <EyeOff size={18} strokeWidth={1.75} /> : <Eye size={18} strokeWidth={1.75} />}
        </IconButton>
      </div>
      {problem && <p id={`${id}-problem`} className="mt-1 text-xs text-danger">{problem}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button className="h-8 px-3 text-xs" onClick={() => void save()} disabled={busy || !value.trim() || !!problem}>
          {saved ? 'Replace' : 'Save'}
        </Button>
        {actions}
        {saved && (
          <Button
            className={`h-8 px-3 text-xs ${confirmRemove ? 'bg-danger/15 text-danger' : ''}`}
            variant="ghost"
            icon={<Trash2 size={14} />}
            onClick={() => void remove()}
            disabled={busy}
          >
            {confirmRemove ? 'Click again to remove' : 'Remove'}
          </Button>
        )}
      </div>
      {status && <p role="status" className={`mt-2 text-xs ${status.ok ? 'text-success' : 'text-danger'}`}>{status.text}</p>}
    </div>
  );
}
