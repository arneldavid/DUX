import { useEffect, useMemo, useRef, useState } from 'react';
import { FileDown, FileUp, X } from 'lucide-react';
import { send } from '../../../messaging/client';
import { toDuxError } from '../../../shared/errors';
import { STORAGE_KEYS } from '../../../shared/constants';
import type { SecretsStatus } from '../../../messaging/types';
import { PROVIDERS, PROVIDER_INFO } from '../../../shared/providers';
import { resolveModel } from '../../../shared/models';
import type { Profile, Settings } from '../../../storage/schema';
import { AirtableSyncButton, Button, Card, Input, IconButton, useToast } from '../../../ui/components';
import { AiProvidersCard } from './AiProvidersCard';
import { SecretField, type StatusLine } from './SecretField';
import { credentialProblem, normalizeBaseId } from '../../../shared/credentials';

type AiPart = Pick<Settings, 'ai' | 'defaultModel'>;
const aiPart = (s: Settings): AiPart => ({ ai: s.ai, defaultModel: s.defaultModel });

/** Returns a message when the model lists can't be saved (empty or duplicate IDs). */
function modelListProblem(s: Settings): string | null {
  for (const p of PROVIDERS) {
    const ids = s.ai[p].models.map((m) => m.id.trim());
    if (ids.some((id) => !id)) return `${PROVIDER_INFO[p].label}: fill in or remove the empty model.`;
    if (new Set(ids).size !== ids.length) return `${PROVIDER_INFO[p].label}: the same model ID is listed twice.`;
  }
  return null;
}

interface Props {
  settings: Settings | null;
  onSettings: (s: Settings) => void;
}

export function SettingsTab({ settings, onSettings }: Props) {
  const toast = useToast();
  const [secretStatus, setSecretStatus] = useState<SecretsStatus | null>(null);
  const [savedAi, setSavedAi] = useState<AiPart | null>(null);

  const [airtableTestBusy, setAirtableTestBusy] = useState(false);
  const [reloadBusy, setReloadBusy] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [airtableMessage, setAirtableMessage] = useState<StatusLine>(null);
  const [airtableCheck, setAirtableCheck] = useState<{ ok: boolean; missing: string[] } | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState(false);
  const [airtableTokenStatus, setAirtableTokenStatus] = useState<StatusLine>(null);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [savedProfile, setSavedProfile] = useState<Profile | null>(null);
  const [savedAirtable, setSavedAirtable] = useState<Settings['airtable'] | null>(null);
  const [airtableStatus, setAirtableStatus] = useState<{ enabled: boolean; connected: boolean; unsaved: number; callsThisMonth: number; month: string } | null>(null);

  useEffect(() => {
    void send('secrets.status').then(setSecretStatus).catch(() => setSecretStatus(null));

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

  // Compare against what's stored, so unsaved edits still show as unsaved after switching tabs and back.
  useEffect(() => {
    void send('settings.get').then((stored) => {
      setSavedAirtable((cur) => cur ?? stored.airtable);
      setSavedAi((cur) => cur ?? aiPart(stored));
    }).catch(() => {});
  }, []);

  const aiDirty = useMemo(() =>
    !!settings && !!savedAi && JSON.stringify(aiPart(settings)) !== JSON.stringify(savedAi),
  [settings, savedAi]);

  const profileDirty = useMemo(() =>
    !!profile && !!savedProfile && JSON.stringify(profile) !== JSON.stringify(savedProfile),
  [profile, savedProfile]);

  const airtableDirty = useMemo(() =>
    !!settings && !!savedAirtable && JSON.stringify(settings.airtable) !== JSON.stringify(savedAirtable),
  [settings, savedAirtable]);

  const localUnsaved = Number(profileDirty) + Number(airtableDirty) + Number(aiDirty);
  const totalUnsaved = (airtableStatus?.unsaved ?? 0) + localUnsaved;

  const baseIdProblem = settings?.airtable.baseId.trim() ? credentialProblem('airtableBaseId', settings.airtable.baseId) : null;

  const hasPendingChanges = profileDirty || airtableDirty || aiDirty || ((airtableStatus?.unsaved ?? 0) > 0);

  async function testAirtableConnection() {
    if (!settings) return;
    setAirtableTestBusy(true);
    setAirtableMessage(null);
    setAirtableCheck(null);
    try {
      const a = settings.airtable;
      const check = await send('airtable.testConnection', {
        baseId: a.baseId, applicationsTable: a.applicationsTable, snippetsTable: a.snippetsTable, configTable: a.configTable,
      });
      setAirtableCheck(check);
      setAirtableMessage(check.ok
        ? { ok: true, text: 'Connected. All tables and fields were found.' }
        : { ok: false, text: 'Connected, but your base is missing some tables or fields (listed below). Names must match exactly.' });
      setAirtableStatus(await send('airtable.status'));
    } catch (e) {
      setAirtableMessage({ ok: false, text: toDuxError(e).message });
    } finally {
      setAirtableTestBusy(false);
    }
  }

  /**
   * Profile/settings may have changed in Airtable; refresh the forms.
   * Sections with unsaved edits keep what the user typed (only the "saved" baseline moves), so nothing typed is lost.
   */
  async function reloadAfterSync(keep = { profile: profileDirty, ai: aiDirty, airtable: airtableDirty }) {
    const [p, s] = await Promise.all([send('profile.get'), send('settings.get')]);
    if (!keep.profile || !profile) setProfile(p);
    setSavedProfile(p);
    onSettings({
      ...s,
      ...(keep.ai && settings ? aiPart(settings) : {}),
      ...(keep.airtable && settings ? { airtable: settings.airtable } : {}),
    });
    setSavedAi(aiPart(s));
    setSavedAirtable(s.airtable);
    setAirtableStatus(await send('airtable.status'));
  }

  async function reloadFromAirtable() {
    if (!confirmReload) {
      setConfirmReload(true);
      setTimeout(() => setConfirmReload(false), 5000);
      return;
    }
    setConfirmReload(false);
    setReloadBusy(true);
    try {
      const stats = await send('airtable.sync', { mode: 'reload' });
      toast(`Reloaded from Airtable: ${stats.downloaded} records.`);
      await reloadAfterSync({ profile: false, ai: false, airtable: false });
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    } finally {
      setReloadBusy(false);
    }
  }

  async function saveChanges() {
    if (!settings || !profile) return;
    const problem = aiDirty ? modelListProblem(settings) : null;
    if (problem) {
      toast(problem, 'error');
      return;
    }
    setBusy(true);
    try {
      let nextSettings = settings;
      if (aiDirty) {
        const trimmed = Object.fromEntries(PROVIDERS.map((p) => [p, {
          ...settings.ai[p],
          models: settings.ai[p].models.map((m) => ({ ...m, id: m.id.trim(), label: m.label.trim() })),
        }])) as Settings['ai'];
        // If the default model was removed, fall back to the first remaining one.
        const defaultModel = resolveModel(trimmed, settings.defaultModel, settings.defaultModel)?.ref ?? '';
        nextSettings = await send('settings.update', { ai: trimmed, defaultModel });
        onSettings(nextSettings);
        setSavedAi(aiPart(nextSettings));
      }
      if (airtableDirty) {
        nextSettings = await send('settings.update', { airtable: { ...settings.airtable, baseId: normalizeBaseId(settings.airtable.baseId) } });
        onSettings(nextSettings);
        setSavedAirtable(nextSettings.airtable);
      }

      if (profileDirty) {
        const saved = await send('profile.save', profile);
        setProfile(saved);
        setSavedProfile(saved);
      }

      if (nextSettings.airtable.enabled && (await send('airtable.status')).connected) {
        await send('airtable.sync', { mode: 'sync' });
        // Everything above is saved now, so the forms can simply show what's stored after the sync.
        await reloadAfterSync({ profile: false, ai: false, airtable: false });
      }

      setAirtableStatus(await send('airtable.status'));
      toast('Changes saved.');
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function exportConfig() {
    setExportBusy(true);
    try {
      const bundle = await send('config.export');
      const json = JSON.stringify(bundle, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dux-config-${bundle.exportedAt.slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('Config exported.');
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    } finally {
      setExportBusy(false);
    }
  }

  async function importConfig(file: File) {
    setImportBusy(true);
    try {
      const text = await file.text();
      let bundle: unknown;
      try {
        bundle = JSON.parse(text);
      } catch {
        throw new Error('bad_json');
      }
      const { snippets } = await send('config.import', { bundle });
      const [nextSettings, nextProfile, nextAirtableStatus] = await Promise.all([
        send('settings.get'),
        send('profile.get'),
        send('airtable.status'),
      ]);
      onSettings(nextSettings);
      setSavedAi(aiPart(nextSettings));
      setSavedAirtable(nextSettings.airtable);
      setProfile(nextProfile);
      setSavedProfile(nextProfile);
      setAirtableStatus(nextAirtableStatus);
      toast(`Imported config and ${snippets} snippets.`);
    } catch (e) {
      const msg = e instanceof Error && e.message === 'bad_json'
        ? 'That file is not valid JSON.'
        : toDuxError(e).message;
      toast(msg, 'error');
    } finally {
      if (importRef.current) importRef.current.value = '';
      setImportBusy(false);
    }
  }

  function pickImportFile() {
    if (hasPendingChanges && !window.confirm('You have unsaved changes. Importing will replace current config and snippets. Continue?')) return;
    importRef.current?.click();
  }

  return (
    <div className="flex flex-col gap-3 pt-2">
      {settings && (
        <AiProvidersCard settings={settings} onChange={onSettings} secrets={secretStatus} onSecrets={setSecretStatus} />
      )}

      <Card title="Airtable connection">
        <AirtableSyncButton onSynced={() => void reloadAfterSync()} />
        <p className="mt-2 text-xs text-muted">
          Sync brings new and edited rows from Airtable into DUX, sends your DUX changes (including deletions) to Airtable, and removes rows you deleted in Airtable.
          If both sides changed the same record, your unsent DUX edit wins.
        </p>
        <div className="mt-2">
          <Button
            size="sm"
            variant={confirmReload ? 'danger' : 'ghost'}
            loading={reloadBusy}
            disabled={!airtableStatus?.connected}
            onClick={() => void reloadFromAirtable()}
          >
            {reloadBusy ? 'Reloading…' : confirmReload ? 'Click again: replace local data with Airtable' : 'Reload everything from Airtable'}
          </Button>
          {(airtableStatus?.unsaved ?? 0) > 0 && confirmReload && (
            <p className="mt-1 text-xs text-danger">This discards {airtableStatus?.unsaved} change(s) not yet sent to Airtable.</p>
          )}
        </div>

        {settings && (
          <details className="mt-3 rounded-xl border border-[var(--card-border)] bg-neutral px-3 py-2" open={!secretStatus?.airtableToken || !settings.airtable.baseId ? true : undefined}>
            <summary className="cursor-pointer text-xs font-medium text-muted">Airtable setup</summary>
            <div className="mt-3 flex flex-col gap-4">
              <section>
                <p className="mb-1 text-xs font-semibold">Step 1 · Personal access token</p>
                <p className="mb-2 text-xs text-muted">
                  Create it at airtable.com/create/tokens with the scopes data.records:read, data.records:write and schema.bases:read, and give it access to your base. It starts with "pat".
                </p>
                <SecretField
                  id="airtable-token"
                  field="airtableToken"
                  kind="airtableToken"
                  label="Airtable token"
                  placeholder="pat…"
                  required
                  secrets={secretStatus}
                  onSecrets={(s) => { setSecretStatus(s); void send('airtable.status').then(setAirtableStatus).catch(() => {}); }}
                  status={airtableTokenStatus}
                  onStatus={setAirtableTokenStatus}
                />
              </section>

              <section>
                <p className="mb-1 text-xs font-semibold">Step 2 · Base and tables</p>
                <p className="mb-2 text-xs text-muted">
                  The Base ID is in your base's web address: airtable.com/<b>appXXXXXXXXXXXXXX</b>/… You can paste the whole address.
                </p>
                <div className="flex flex-col gap-2">
                  <div>
                    <div className="flex items-end gap-2">
                      <Input
                        className="flex-1"
                        label="Base ID"
                        id="airtable-base-id"
                        value={settings.airtable.baseId}
                        onChange={(e) => { setAirtableCheck(null); setAirtableMessage(null); onSettings({ ...settings, airtable: { ...settings.airtable, baseId: e.target.value } }); }}
                        onBlur={() => {
                          const n = normalizeBaseId(settings.airtable.baseId);
                          if (n !== settings.airtable.baseId) onSettings({ ...settings, airtable: { ...settings.airtable, baseId: n } });
                        }}
                        placeholder="app…"
                        spellCheck={false}
                        autoComplete="off"
                        aria-invalid={!!baseIdProblem}
                      />
                      {settings.airtable.baseId && (
                        <IconButton label="Clear Base ID" className="mb-0.5" onClick={() => { setAirtableCheck(null); setAirtableMessage(null); onSettings({ ...settings, airtable: { ...settings.airtable, baseId: '' } }); }}>
                          <X size={16} strokeWidth={1.75} />
                        </IconButton>
                      )}
                    </div>
                    {baseIdProblem && <p className="mt-1 text-xs text-danger">{baseIdProblem}</p>}
                  </div>
                  <details>
                    <summary className="cursor-pointer text-xs text-muted">Table names (only if you renamed them)</summary>
                    <div className="mt-2 grid grid-cols-1 gap-2">
                      <Input label="Applications table" value={settings.airtable.applicationsTable} onChange={(e) => onSettings({ ...settings, airtable: { ...settings.airtable, applicationsTable: e.target.value } })} />
                      <Input label="Snippets table" value={settings.airtable.snippetsTable} onChange={(e) => onSettings({ ...settings, airtable: { ...settings.airtable, snippetsTable: e.target.value } })} />
                      <Input label="Config table" value={settings.airtable.configTable} onChange={(e) => onSettings({ ...settings, airtable: { ...settings.airtable, configTable: e.target.value } })} />
                    </div>
                  </details>
                </div>
              </section>

              <section>
                <p className="mb-1 text-xs font-semibold">Step 3 · Test, then turn on sync</p>
                <p className="mb-2 text-xs text-muted">Test uses the saved token and the Base ID shown above (no need to save first). It checks that every table and field exists.</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void testAirtableConnection()}
                    loading={airtableTestBusy}
                    disabled={!secretStatus?.airtableToken || !settings.airtable.baseId.trim() || !!baseIdProblem}
                  >
                    {airtableTestBusy ? 'Testing…' : 'Test connection'}
                  </Button>
                  {!secretStatus?.airtableToken && <span className="text-xs text-muted">Save a token first.</span>}
                  {secretStatus?.airtableToken && !settings.airtable.baseId.trim() && <span className="text-xs text-muted">Add the Base ID first.</span>}
                </div>
                {airtableMessage && <p role="status" className={`mt-2 text-xs ${airtableMessage.ok ? 'text-success' : 'text-danger'}`}>{airtableMessage.text}</p>}
                {airtableCheck && !airtableCheck.ok && (
                  <ul className="mt-1 max-h-40 list-disc overflow-y-auto pl-5 text-xs text-danger">
                    {airtableCheck.missing.map((m) => <li key={m}>{m}</li>)}
                  </ul>
                )}
                <label className="mt-3 inline-flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={settings.airtable.enabled}
                    onChange={(e) => onSettings({ ...settings, airtable: { ...settings.airtable, enabled: e.target.checked } })}
                  />
                  Enable Airtable sync (then press Save changes)
                </label>
              </section>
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

      <Card title="Data portability">
        <p className="mb-3 text-center text-xs text-muted">
          Export/import moves your DUX setup across browsers. Includes non-secret settings, profile, and snippets.
          API keys and the Airtable token are never included.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => void exportConfig()} loading={exportBusy} disabled={importBusy} icon={<FileDown size={14} />}>
            {exportBusy ? 'Exporting…' : 'Export config'}
          </Button>
          <Button size="sm" variant="secondary" onClick={pickImportFile} loading={importBusy} disabled={exportBusy} icon={<FileUp size={14} />}>
            {importBusy ? 'Importing…' : 'Import config'}
          </Button>
          <input
            ref={importRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importConfig(file);
            }}
          />
        </div>
      </Card>

      <div className="sticky bottom-0 z-10 rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-2 backdrop-blur-md">
        <div className="flex justify-center">
          <Button className="min-w-[200px]" onClick={() => void saveChanges()} loading={busy} disabled={!hasPendingChanges}>
          {busy ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
        {!hasPendingChanges && <p className="mt-1 text-xs text-muted">No pending changes.</p>}
      </div>

    </div>
  );
}

