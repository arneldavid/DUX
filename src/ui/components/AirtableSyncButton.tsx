import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { send } from '../../messaging/client';
import type { AirtableStatus, SyncStats } from '../../messaging/types';
import { STORAGE_KEYS } from '../../shared/constants';
import { toDuxError } from '../../shared/errors';
import { Button } from './Button';
import { Tag } from './Tag';
import { useToast } from './Toast';

export function syncSummary(s: SyncStats): string {
  const parts = [
    s.added && `${s.added} new from Airtable`,
    s.updated && `${s.updated} updated from Airtable`,
    s.removed && `${s.removed} removed (deleted in Airtable)`,
    s.uploaded && `${s.uploaded} sent to Airtable`,
    s.deleted && `${s.deleted} deleted in Airtable`,
  ].filter(Boolean);
  return parts.length ? `Synced: ${parts.join(', ')}.` : 'Synced. Everything was already up to date.';
}

function ago(iso: string): string {
  if (!iso) return 'never';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString();
}

/**
 * The one Airtable sync control, used everywhere a sync button appears.
 * Shows unsaved count and last sync time, and refreshes itself when local data changes.
 */
export function AirtableSyncButton({ onSynced, compact = false }: { onSynced?: (s: SyncStats) => void; compact?: boolean }) {
  const toast = useToast();
  const [status, setStatus] = useState<AirtableStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const load = () => void send('airtable.status').then(setStatus).catch(() => setStatus(null));
    load();
    const keys = [STORAGE_KEYS.applications, STORAGE_KEYS.snippets, STORAGE_KEYS.settings, STORAGE_KEYS.profile, STORAGE_KEYS.secrets, 'dux:airtable-meta'];
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && keys.some((k) => k in changes)) load();
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, []);

  async function sync() {
    setBusy(true);
    try {
      const stats = await send('airtable.sync', { mode: 'sync' });
      toast(syncSummary(stats));
      setStatus(await send('airtable.status'));
      onSynced?.(stats);
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  const ready = !!status?.connected && !!status.enabled;
  const hint = !status?.connected
    ? 'Set up Airtable in Settings first.'
    : !status.enabled ? 'Turn on "Enable Airtable sync" in Settings.' : '';

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          className={compact ? 'h-8 px-3 text-xs' : ''}
          onClick={() => void sync()}
          disabled={!ready || busy}
          icon={<RefreshCw size={compact ? 14 : 16} className={busy ? 'animate-spin' : ''} />}
          title={hint || 'Get changes from Airtable and send yours'}
        >
          {busy ? 'Syncing…' : 'Sync with Airtable'}
        </Button>
        {ready && status && (
          <Tag tone={status.unsaved > 0 ? 'accent' : 'success'}>
            {status.unsaved > 0 ? `${status.unsaved} to send` : 'Up to date'}
          </Tag>
        )}
      </div>
      <p className="text-xs text-muted">
        {hint || `Last sync: ${ago(status?.lastSyncAt ?? '')} · ${status?.callsThisMonth ?? 0}/1000 calls this month`}
      </p>
    </div>
  );
}
