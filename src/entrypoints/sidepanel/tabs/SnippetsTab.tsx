import { useEffect, useMemo, useState } from 'react';
import { Copy, Eye, EyeOff, Pin, PinOff, Plus, Trash2 } from 'lucide-react';
import { send } from '../../../messaging/client';
import { newId, nowIso } from '../../../shared/utils';
import { SNIPPET_CATEGORIES, type Settings, type Snippet } from '../../../storage/schema';
import { Button, Card, useToast } from '../../../ui/components';

const CATEGORY_ORDER = [...SNIPPET_CATEGORIES];

export function SnippetsTab() {
  const toast = useToast();
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [search, setSearch] = useState('');
  const [reveal, setReveal] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string>('');
  const [dragId, setDragId] = useState<string>('');
  const [editingId, setEditingId] = useState<string>('');
  const [draft, setDraft] = useState<Snippet | null>(null);
  const [newSnippet, setNewSnippet] = useState({ label: '', value: '', category: 'Other' as Snippet['category'], sensitive: false, pinned: false });
  const [settings, setSettings] = useState<Settings | null>(null);

  const load = async () => {
    const [list, cfg] = await Promise.all([send('snippets.list'), send('settings.get')]);
    setSnippets(list);
    setSettings(cfg);
  };
  useEffect(() => { void load(); }, []);

  const filtered = useMemo(
    () => snippets.filter((s) => `${s.label} ${s.value} ${s.category}`.toLowerCase().includes(search.toLowerCase())),
    [snippets, search],
  );

  const grouped = useMemo(() => {
    const out: Record<string, Snippet[]> = {};
    for (const category of CATEGORY_ORDER) out[category] = [];
    for (const s of filtered) {
      const bucket = out[s.category] ?? (out[s.category] = []);
      bucket.push(s);
    }
    return out;
  }, [filtered]);

  const saveSnippet = async (snippet: Snippet) => {
    await send('snippets.save', snippet);
    setSnippets(await send('snippets.list'));
  };

  const saveEdit = async () => {
    if (!draft) return;
    if (!draft.label.trim()) {
      toast('Snippet label is required.', 'error');
      return;
    }
    await saveSnippet({ ...draft, label: draft.label.trim() });
    setEditingId('');
    setDraft(null);
    toast('Snippet saved.');
  };

  const addSnippet = async () => {
    if (!newSnippet.label.trim()) {
      toast('Add a label first.', 'error');
      return;
    }
    const maxOrder = snippets.reduce((m, s) => Math.max(m, s.order), -1);
    await saveSnippet({
      id: newId(),
      createdAt: nowIso(),
      updatedAt: nowIso(),
      order: maxOrder + 1,
      label: newSnippet.label.trim(),
      value: newSnippet.value,
      category: newSnippet.category,
      sensitive: newSnippet.sensitive,
      pinned: newSnippet.pinned,
      useCount: 0,
      airtableRecordId: null,
      syncState: 'local-only',
    });
    setNewSnippet({ label: '', value: '', category: 'Other', sensitive: false, pinned: false });
    toast('Snippet added.');
  };

  const copySnippet = async (snippet: Snippet) => {
    await navigator.clipboard.writeText(snippet.value);
    await send('snippets.markUsed', { id: snippet.id });
    setCopiedId(snippet.id);
    setTimeout(() => setCopiedId((v) => (v === snippet.id ? '' : v)), 1500);
    setSnippets(await send('snippets.list'));
  };

  const insertSnippet = async (snippet: Snippet) => {
    const result = await send('snippets.insertActive', { id: snippet.id });
    toast(result.message, result.inserted ? 'success' : 'error');
    if (result.inserted) setSnippets(await send('snippets.list'));
  };

  const deleteSnippet = async (id: string) => {
    await send('snippets.remove', { id });
    setSnippets(await send('snippets.list'));
  };

  const reorder = async (fromId: string, toId: string) => {
    if (!fromId || fromId === toId) return;
    const next = [...snippets];
    const from = next.findIndex((s) => s.id === fromId);
    const to = next.findIndex((s) => s.id === toId);
    if (from < 0 || to < 0) return;
    const [moved] = next.splice(from, 1);
    if (!moved) return;
    next.splice(to, 0, moved);
    next.forEach((s, i) => { s.order = i; });
    await send('snippets.reorder', { ids: next.map((s) => s.id) });
    setSnippets(await send('snippets.list'));
  };

  return (
    <div className="flex flex-col gap-3 pt-2">
      <Card title="Snippets">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search label, value or category"
          className="h-10 w-full rounded-xl bg-field px-3 text-sm"
        />
        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void addSnippet()} icon={<Plus size={16} />}>Add snippet</Button>
          <Button
            variant="ghost"
            onClick={async () => {
              const current = settings?.autofill ?? { enabled: false, mode: 'icon' as const, allowedSites: [], blockedSites: ['linkedin.com'] };
              if (!current.enabled) {
                const granted = await chrome.permissions.request({ origins: ['https://*/*', 'http://*/*'] });
                if (!granted) {
                  toast('Allow site access first to use on-page snippet popup.', 'error');
                  return;
                }
              }
              const next = await send('settings.update', {
                autofill: {
                  enabled: !current.enabled,
                  mode: current.mode,
                  allowedSites: current.allowedSites,
                  blockedSites: current.blockedSites,
                },
              });
              setSettings(next);
              toast(next.autofill.enabled ? 'Autofill popup enabled.' : 'Autofill popup disabled.');
            }}
          >
            {settings?.autofill.enabled ? 'Disable popup' : 'Enable popup'}
          </Button>
        </div>
        <p className="mt-1 text-xs text-muted">
          Popup status: <span className={settings?.autofill.enabled ? 'text-success' : 'text-danger'}>{settings?.autofill.enabled ? 'Enabled' : 'Disabled'}</span> · Click any text field on allowed sites.
        </p>
        <p className="mt-1 text-xs text-muted">Shortcut: Alt+Shift+S. Popup is blocked on LinkedIn and password fields.</p>

        <div className="mt-3 rounded-xl border border-[var(--card-border)] p-3">
          <p className="mb-2 text-xs font-medium text-muted">New snippet</p>
          <div className="grid grid-cols-2 gap-2">
            <input value={newSnippet.label} onChange={(e) => setNewSnippet({ ...newSnippet, label: e.target.value })} placeholder="Label" className="h-10 rounded-xl bg-field px-3 text-sm" />
            <select value={newSnippet.category} onChange={(e) => setNewSnippet({ ...newSnippet, category: e.target.value as Snippet['category'] })} className="h-10 rounded-xl bg-field px-3 text-sm">
              {SNIPPET_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <textarea value={newSnippet.value} onChange={(e) => setNewSnippet({ ...newSnippet, value: e.target.value })} rows={3} placeholder="Value" className="mt-2 w-full rounded-xl bg-field px-3 py-2 text-sm" />
          <div className="mt-2 flex items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-1"><input type="checkbox" checked={newSnippet.sensitive} onChange={(e) => setNewSnippet({ ...newSnippet, sensitive: e.target.checked })} /> Sensitive</label>
            <label className="inline-flex items-center gap-1"><input type="checkbox" checked={newSnippet.pinned} onChange={(e) => setNewSnippet({ ...newSnippet, pinned: e.target.checked })} /> Pin</label>
          </div>
        </div>

        <div className="mt-3 space-y-3">
          {CATEGORY_ORDER.map((category) => (
            grouped[category]?.length ? (
              <section key={category}>
                <p className="mb-1 text-xs font-semibold text-muted">{category}</p>
                <div className="space-y-2">
                  {grouped[category].map((snippet) => {
                    const showing = reveal[snippet.id] || !snippet.sensitive;
                    const isEditing = editingId === snippet.id && draft;
                    return (
                      <div
                        key={snippet.id}
                        draggable
                        onDragStart={() => setDragId(snippet.id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => { void reorder(dragId, snippet.id); setDragId(''); }}
                        className="rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{snippet.label}</p>
                            <p className="mt-1 text-xs text-muted">{showing ? (snippet.value || '(empty)') : '••••••••••'}</p>
                            <p className="mt-1 text-[11px] text-muted">Used {snippet.useCount} times{snippet.lastUsedAt ? ` · Last ${new Date(snippet.lastUsedAt).toLocaleDateString()}` : ''}</p>
                          </div>
                          <div className="flex shrink-0 gap-1">
                            {snippet.sensitive && (
                              <button className="rounded-lg bg-field p-1.5" onClick={() => setReveal((r) => ({ ...r, [snippet.id]: !r[snippet.id] }))} aria-label={showing ? 'Hide snippet value' : 'Show snippet value'}>
                                {showing ? <EyeOff size={14} /> : <Eye size={14} />}
                              </button>
                            )}
                            <button className="rounded-lg bg-field p-1.5" onClick={() => void saveSnippet({ ...snippet, pinned: !snippet.pinned })} aria-label={snippet.pinned ? 'Unpin snippet' : 'Pin snippet'}>
                              {snippet.pinned ? <PinOff size={14} /> : <Pin size={14} />}
                            </button>
                            <button className="rounded-lg bg-field p-1.5" onClick={() => void deleteSnippet(snippet.id)} aria-label="Delete snippet"><Trash2 size={14} /></button>
                          </div>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <Button variant="ghost" onClick={() => void copySnippet(snippet)} icon={<Copy size={14} />}>{copiedId === snippet.id ? 'Copied' : 'Copy'}</Button>
                          <Button variant="secondary" onClick={() => void insertSnippet(snippet)}>Insert</Button>
                          <Button variant="ghost" onClick={() => { setEditingId(snippet.id); setDraft({ ...snippet }); }}>Edit</Button>
                        </div>
                        {isEditing && (
                          <div className="mt-2 rounded-lg bg-neutral p-2">
                            <div className="grid grid-cols-2 gap-2">
                              <input value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} className="h-9 rounded-lg bg-field px-2 text-xs" />
                              <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as Snippet['category'] })} className="h-9 rounded-lg bg-field px-2 text-xs">{SNIPPET_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
                            </div>
                            <textarea rows={3} value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })} className="mt-2 w-full rounded-lg bg-field px-2 py-1.5 text-xs" />
                            <div className="mt-2 flex gap-2">
                              <Button variant="secondary" onClick={() => void saveEdit()}>Save</Button>
                              <Button variant="ghost" onClick={() => { setEditingId(''); setDraft(null); }}>Cancel</Button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null
          ))}
          {!filtered.length && <p className="text-sm text-muted">No snippets yet. Add your first snippet above.</p>}
        </div>
      </Card>
    </div>
  );
}
