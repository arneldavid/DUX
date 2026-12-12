import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Copy, Eye, EyeOff, PenLine, Pin, PinOff, Plus, Search, TextCursorInput, Trash2, X } from 'lucide-react';
import { send } from '../../../messaging/client';
import { STORAGE_KEYS } from '../../../shared/constants';
import { newId, nowIso } from '../../../shared/utils';
import { SNIPPET_CATEGORIES, type Settings, type Snippet } from '../../../storage/schema';
import { Button, Card, IconButton, Tag, Toggle, useToast } from '../../../ui/components';

const ICONS = ['🔖', '👤', '✉️', '📞', '🔗', '🌐', '💻', '🏠', '📍', '⏳', '💰', '📝', '✨'];

type SnippetDraft = {
  label: string;
  icon: string;
  value: string;
  category: string;
  sensitive: boolean;
  pinned: boolean;
  showInPopup: boolean;
};

type AutofillDraft = {
  customCategories: string[];
  popupCategories: string[];
  popupSnippetIds: string[];
};

const EMPTY_DRAFT: SnippetDraft = {
  label: '',
  icon: '🔖',
  value: '',
  category: 'Other',
  sensitive: false,
  pinned: false,
  showInPopup: true,
};

export function SnippetsTab() {
  const toast = useToast();
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [search, setSearch] = useState('');
  const [reveal, setReveal] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState('');
  const [dragId, setDragId] = useState('');
  const [editingId, setEditingId] = useState('');
  const [draft, setDraft] = useState<Snippet | null>(null);
  const [newSnippet, setNewSnippet] = useState<SnippetDraft>(EMPTY_DRAFT);
  const [showComposer, setShowComposer] = useState(false);

  const [autofillDraft, setAutofillDraft] = useState<AutofillDraft>({ customCategories: [], popupCategories: [], popupSnippetIds: [] });
  const [newCategory, setNewCategory] = useState('');
  const [editingCategory, setEditingCategory] = useState('');
  const [editingCategoryValue, setEditingCategoryValue] = useState('');

  const [orderDirty, setOrderDirty] = useState(false);
  const [metaDirty, setMetaDirty] = useState(false);
  const [snippetDirty, setSnippetDirty] = useState(false);

  const hydrateDraftFromSettings = (cfg: Settings) => {
    setAutofillDraft({
      customCategories: [...(cfg.autofill.customCategories ?? [])],
      popupCategories: [...(cfg.autofill.popupCategories ?? [])],
      popupSnippetIds: [...(cfg.autofill.popupSnippetIds ?? [])],
    });
  };

  const load = async () => {
    const [list, cfg] = await Promise.all([send('snippets.list'), send('settings.get')]);
    setSnippets(list);
    setSettings(cfg);
    hydrateDraftFromSettings(cfg);
    setOrderDirty(false);
    setMetaDirty(false);
    setSnippetDirty(false);
  };

  useEffect(() => { void load(); }, []);

  useEffect(() => {
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local') return;
      if (!changes[STORAGE_KEYS.settings] && !changes[STORAGE_KEYS.snippets]) return;
      void Promise.all([send('settings.get'), send('snippets.list')]).then(([cfg, list]) => {
        setSettings(cfg);
        setSnippets(list);
        if (!metaDirty) hydrateDraftFromSettings(cfg);
      }).catch(() => {});
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, [metaDirty]);

  const mergedCategories = useMemo(() => {
    const merged = [
      ...SNIPPET_CATEGORIES,
      ...autofillDraft.customCategories,
      ...snippets.map((s) => s.category),
    ].map((c) => c.trim()).filter(Boolean);
    return Array.from(new Set(merged));
  }, [autofillDraft.customCategories, snippets]);

  const orderedCategories = useMemo(() => {
    const base = [...SNIPPET_CATEGORIES] as string[];
    const extras = mergedCategories.filter((c) => !base.includes(c));
    return [...base, ...extras];
  }, [mergedCategories]);

  const filtered = useMemo(
    () => snippets.filter((s) => `${s.label} ${s.value} ${s.category}`.toLowerCase().includes(search.toLowerCase())),
    [search, snippets],
  );

  const grouped = useMemo(() => {
    const out: Record<string, Snippet[]> = {};
    for (const category of orderedCategories) out[category] = [];
    for (const s of filtered) {
      const bucket = out[s.category] ?? (out[s.category] = []);
      bucket.push(s);
    }
    return out;
  }, [filtered, orderedCategories]);

  const allIds = useMemo(() => snippets.map((s) => s.id), [snippets]);

  const isSnippetShownInPopup = (id: string): boolean => {
    if (autofillDraft.popupSnippetIds.length === 0) return true;
    return autofillDraft.popupSnippetIds.includes(id);
  };

  const setSnippetShownInPopup = (id: string, show: boolean) => {
    const current = autofillDraft.popupSnippetIds.length === 0 ? [...allIds] : [...autofillDraft.popupSnippetIds];
    const next = show ? Array.from(new Set([...current, id])) : current.filter((v) => v !== id);
    setAutofillDraft((prev) => ({ ...prev, popupSnippetIds: next.length === allIds.length ? [] : next }));
    setMetaDirty(true);
  };

  const isCategoryShownInPopup = (category: string): boolean => {
    if (autofillDraft.popupCategories.length === 0) return true;
    return autofillDraft.popupCategories.includes(category);
  };

  const togglePopupCategory = (category: string) => {
    const current = autofillDraft.popupCategories.length === 0 ? [...orderedCategories] : [...autofillDraft.popupCategories];
    const next = current.includes(category) ? current.filter((c) => c !== category) : [...current, category];
    setAutofillDraft((prev) => ({ ...prev, popupCategories: next.length === orderedCategories.length ? [] : next }));
    setMetaDirty(true);
  };

  const addCategory = () => {
    const value = newCategory.trim();
    if (!value) return;
    if (orderedCategories.some((c) => c.toLowerCase() === value.toLowerCase())) {
      toast('Category already exists.', 'error');
      return;
    }
    setAutofillDraft((prev) => ({ ...prev, customCategories: [...prev.customCategories, value] }));
    setMetaDirty(true);
    setNewCategory('');
  };

  const beginRenameCategory = (category: string) => {
    setEditingCategory(category);
    setEditingCategoryValue(category);
  };

  const renameCategory = () => {
    const from = editingCategory;
    const to = editingCategoryValue.trim();
    if (!from || !to) return;
    if (from.toLowerCase() === to.toLowerCase()) {
      setEditingCategory('');
      setEditingCategoryValue('');
      return;
    }
    if (orderedCategories.some((c) => c.toLowerCase() === to.toLowerCase())) {
      toast('Category already exists.', 'error');
      return;
    }

    setSnippets((prev) => prev.map((s) => (s.category === from ? { ...s, category: to } : s)));
    setSnippetDirty(true);
    setMetaDirty(true);
    setAutofillDraft((prev) => ({
      customCategories: prev.customCategories.map((c) => (c === from ? to : c)),
      popupCategories: prev.popupCategories.map((c) => (c === from ? to : c)),
      popupSnippetIds: prev.popupSnippetIds,
    }));
    setEditingCategory('');
    setEditingCategoryValue('');
  };

  const deleteCategory = (category: string) => {
    const fallback = 'Other';
    setSnippets((prev) => prev.map((s) => (s.category === category ? { ...s, category: fallback } : s)));
    setSnippetDirty(true);
    setMetaDirty(true);
    setAutofillDraft((prev) => ({
      customCategories: prev.customCategories.filter((c) => c !== category),
      popupCategories: prev.popupCategories.filter((c) => c !== category),
      popupSnippetIds: prev.popupSnippetIds,
    }));
    if (editingCategory === category) {
      setEditingCategory('');
      setEditingCategoryValue('');
    }
  };

  const saveSnippet = async (snippet: Snippet): Promise<Snippet> => send('snippets.save', snippet);

  const addSnippet = async () => {
    if (!newSnippet.label.trim()) {
      toast('Add a label first.', 'error');
      return;
    }
    const maxOrder = snippets.reduce((m, s) => Math.max(m, s.order), -1);
    const created = await saveSnippet({
      id: newId(),
      createdAt: nowIso(),
      updatedAt: nowIso(),
      order: maxOrder + 1,
      label: newSnippet.label.trim(),
      icon: newSnippet.icon,
      value: newSnippet.value,
      category: newSnippet.category,
      sensitive: newSnippet.sensitive,
      pinned: newSnippet.pinned,
      useCount: 0,
      airtableRecordId: null,
      syncState: 'local-only',
    });

    const updated = await send('snippets.list');
    setSnippets(updated);

    if (!newSnippet.showInPopup) {
      const ids = updated.map((s) => s.id);
      const current = autofillDraft.popupSnippetIds.length === 0 ? ids : [...autofillDraft.popupSnippetIds, created.id];
      const next = current.filter((id) => id !== created.id);
      setAutofillDraft((prev) => ({ ...prev, popupSnippetIds: next.length === ids.length ? [] : next }));
      setMetaDirty(true);
    }

    setNewSnippet(EMPTY_DRAFT);
    setShowComposer(false);
    toast('Snippet added.');
  };

  const saveEdit = async () => {
    if (!draft) return;
    if (!draft.label.trim()) {
      toast('Snippet label is required.', 'error');
      return;
    }
    await saveSnippet({ ...draft, label: draft.label.trim() });
    setSnippets(await send('snippets.list'));
    setEditingId('');
    setDraft(null);
    toast('Snippet saved.');
  };

  const copySnippet = async (snippet: Snippet) => {
    await navigator.clipboard.writeText(snippet.value);
    await send('snippets.markUsed', { id: snippet.id });
    setCopiedId(snippet.id);
    setTimeout(() => setCopiedId((v) => (v === snippet.id ? '' : v)), 1200);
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
    setAutofillDraft((prev) => ({ ...prev, popupSnippetIds: prev.popupSnippetIds.filter((v) => v !== id) }));
    setMetaDirty(true);
  };

  const reorder = (fromId: string, toId: string) => {
    if (!fromId || fromId === toId) return;
    const next = [...snippets];
    const from = next.findIndex((s) => s.id === fromId);
    const to = next.findIndex((s) => s.id === toId);
    if (from < 0 || to < 0) return;
    const [moved] = next.splice(from, 1);
    if (!moved) return;
    next.splice(to, 0, moved);
    next.forEach((s, i) => { s.order = i; });
    setSnippets(next);
    setOrderDirty(true);
  };

  const moveSnippet = (id: string, direction: -1 | 1) => {
    const next = [...snippets];
    const from = next.findIndex((s) => s.id === id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= next.length) return;
    const [moved] = next.splice(from, 1);
    if (!moved) return;
    next.splice(to, 0, moved);
    next.forEach((s, i) => { s.order = i; });
    setSnippets(next);
    setOrderDirty(true);
  };

  const togglePopup = async () => {
    const nextEnabled = !(settings?.autofill.enabled ?? false);
    try {
      if (nextEnabled) {
        const granted = await chrome.permissions.request({ origins: ['https://*/*', 'http://*/*'] });
        if (!granted) {
          toast('Allow site access first to enable popup mode.', 'error');
          return;
        }
      }
      await send('snippets.popupToggle', { enabled: nextEnabled });
      const next = await send('settings.get');
      setSettings(next);
      hydrateDraftFromSettings(next);
      setMetaDirty(false);
      toast(nextEnabled ? 'Autofill popup enabled.' : 'Autofill popup disabled.');
    } catch (e) {
      toast((e as Error).message || 'Could not change popup mode.', 'error');
    }
  };

  const saveAll = async () => {
    const hasDirty = orderDirty || metaDirty || snippetDirty;
    if (!hasDirty || !settings) return;

    if (snippetDirty) {
      for (const snippet of snippets) {
        await saveSnippet(snippet);
      }
    }

    if (orderDirty) {
      await send('snippets.reorder', { ids: snippets.map((s) => s.id) });
    }

    if (metaDirty) {
      const next = await send('settings.update', {
        autofill: {
          ...settings.autofill,
          customCategories: autofillDraft.customCategories,
          popupCategories: autofillDraft.popupCategories,
          popupSnippetIds: autofillDraft.popupSnippetIds,
        },
      });
      setSettings(next);
      hydrateDraftFromSettings(next);
    }

    try {
      const airtable = await send('airtable.status');
      if (airtable.enabled && airtable.connected) await send('airtable.sync', { mode: 'sync' });
    } catch {
      // Keep local save successful even if Airtable sync fails.
    }

    setSnippets(await send('snippets.list'));
    setOrderDirty(false);
    setMetaDirty(false);
    setSnippetDirty(false);
    toast('Snippets saved.');
  };

  const hasChanges = orderDirty || metaDirty || snippetDirty;

  return (
    <div className="flex flex-col gap-3 pt-2">
      <Card
        title="Snippets"
        subtitle="Copy, or insert into the field you clicked on the page. Drag or use arrows to reorder."
        action={hasChanges
          ? <Button size="sm" onClick={() => void saveAll()} title="Save order, category and popup changes">Save changes</Button>
          : <Tag tone="success">All saved</Tag>}
      >
        <div className="dux-input-shell flex items-center gap-2 rounded-xl bg-field px-3">
          <Search size={16} className="shrink-0 text-muted" aria-hidden />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search label, value or category"
            aria-label="Search snippets"
            className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted"
          />
        </div>

        <div className="mt-3 flex items-center gap-2">
          <Button variant={showComposer ? 'ghost' : 'secondary'} size="sm" onClick={() => setShowComposer((v) => !v)} icon={showComposer ? <X size={14} /> : <Plus size={14} />}>
            {showComposer ? 'Close' : 'Add snippet'}
          </Button>
          <div className="ml-auto">
            <Toggle
              checked={!!settings?.autofill.enabled}
              onChange={() => void togglePopup()}
              label="In-page snippet popup"
              text="Page popup"
              hint="Alt+Shift+S"
            />
          </div>
        </div>
        {hasChanges && <p className="mt-2 rounded-lg bg-accent/15 px-3 py-1.5 text-xs text-ink">You have unsaved snippet changes. Press <strong>Save changes</strong>.</p>}

        {showComposer && (
          <div className="mt-3 rounded-xl border border-primary/30 bg-primary/5 p-3 [animation:toast-in_.2s_ease-out]">
            <p className="mb-2 text-xs font-semibold text-primary">New snippet</p>
            <div className="grid grid-cols-2 gap-2">
              <input value={newSnippet.label} onChange={(e) => setNewSnippet({ ...newSnippet, label: e.target.value })} placeholder="Label" className="h-10 rounded-xl bg-field px-3 text-sm" />
              <select value={newSnippet.category} onChange={(e) => setNewSnippet({ ...newSnippet, category: e.target.value })} className="h-10 rounded-xl bg-field px-3 text-sm">
                {orderedCategories.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <textarea value={newSnippet.value} onChange={(e) => setNewSnippet({ ...newSnippet, value: e.target.value })} rows={3} placeholder="Value" className="mt-2 w-full rounded-xl bg-field px-3 py-2 text-sm" />
            <div className="mt-2">
              <p className="mb-1 text-xs text-muted">Icon</p>
              <div className="flex flex-wrap gap-1.5">
                {ICONS.map((icon) => (
                  <button
                    key={icon}
                    type="button"
                    className={`rounded-lg border px-2 py-1 text-sm ${newSnippet.icon === icon ? 'border-primary bg-primary/15' : 'border-[var(--card-border)] bg-field'}`}
                    onClick={() => setNewSnippet({ ...newSnippet, icon })}
                    aria-label={`Choose icon ${icon}`}
                  >
                    {icon}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-1"><input type="checkbox" checked={newSnippet.sensitive} onChange={(e) => setNewSnippet({ ...newSnippet, sensitive: e.target.checked })} /> Sensitive</label>
              <label className="inline-flex items-center gap-1"><input type="checkbox" checked={newSnippet.pinned} onChange={(e) => setNewSnippet({ ...newSnippet, pinned: e.target.checked })} /> Pin</label>
              <label className="inline-flex items-center gap-1"><input type="checkbox" checked={newSnippet.showInPopup} onChange={(e) => setNewSnippet({ ...newSnippet, showInPopup: e.target.checked })} /> Show in popup</label>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => { setShowComposer(false); setNewSnippet(EMPTY_DRAFT); }}>Cancel</Button>
              <Button size="sm" onClick={() => void addSnippet()}>Add snippet</Button>
            </div>
          </div>
        )}

        <details className="mt-3 rounded-xl border border-[var(--card-border)] bg-neutral px-3 py-2">
          <summary className="cursor-pointer text-xs font-medium text-muted">Category settings</summary>
          <div className="mt-2 space-y-3">
            <div>
              <p className="text-xs font-medium text-muted">Add category</p>
              <div className="mt-1 flex gap-2">
                <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="New category name" className="h-9 flex-1 rounded-lg bg-field px-2 text-xs" />
                <Button size="sm" variant="secondary" className="!h-9" onClick={addCategory} disabled={!newCategory.trim()} icon={<Plus size={14} />}>Add</Button>
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-muted">Edit categories</p>
              <div className="mt-1 space-y-1.5">
                {orderedCategories.map((category) => (
                  <div key={`cat-${category}`} className="flex items-center gap-2 rounded-lg border border-[var(--card-border)] bg-field px-2 py-1.5">
                    {editingCategory === category ? (
                      <>
                        <input value={editingCategoryValue} onChange={(e) => setEditingCategoryValue(e.target.value)} className="h-8 flex-1 rounded-lg bg-neutral px-2 text-xs" />
                        <Button size="sm" variant="ghost" onClick={() => { setEditingCategory(''); setEditingCategoryValue(''); }}>Cancel</Button>
                        <Button size="sm" onClick={renameCategory}>Save</Button>
                      </>
                    ) : (
                      <>
                        <span className="flex-1 text-xs">{category}</span>
                        {!SNIPPET_CATEGORIES.includes(category as (typeof SNIPPET_CATEGORIES)[number]) ? (
                          <>
                            <IconButton size="sm" label={`Rename ${category}`} onClick={() => beginRenameCategory(category)}><PenLine size={13} /></IconButton>
                            <IconButton size="sm" tone="danger" label={`Delete ${category}`} onClick={() => deleteCategory(category)}><Trash2 size={13} /></IconButton>
                          </>
                        ) : (
                          <span className="text-[11px] text-muted">Core</span>
                        )}
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-muted">Show categories in popup</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {orderedCategories.map((category) => (
                  <label key={`popup-cat-${category}`} className="inline-flex items-center gap-1 rounded-full border border-[var(--card-border)] bg-field px-2 py-1 text-xs">
                    <input type="checkbox" checked={isCategoryShownInPopup(category)} onChange={() => togglePopupCategory(category)} />
                    {category}
                  </label>
                ))}
              </div>
            </div>
          </div>
        </details>

        <div className="mt-3 space-y-3">
          {orderedCategories.map((category) => (
            grouped[category]?.length ? (
              <section key={category}>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">{category} <span className="font-normal normal-case">· {grouped[category].length}</span></p>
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
                        onDrop={() => { reorder(dragId, snippet.id); setDragId(''); }}
                        className={`rounded-xl border bg-field p-3 transition ${dragId === snippet.id ? 'border-primary/60 opacity-60' : 'border-[var(--card-border)] hover:border-primary/30'}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
                              <span aria-hidden>{snippet.icon}</span> {snippet.label}
                              {snippet.pinned && <Pin size={12} className="shrink-0 text-tertiary" aria-label="Pinned" />}
                            </p>
                            <p className="mt-1 text-xs text-muted">{showing ? (snippet.value || '(empty)') : '••••••••••'}</p>
                            <p className="mt-1 text-[11px] text-muted">Used {snippet.useCount} times{snippet.lastUsedAt ? ` · Last ${new Date(snippet.lastUsedAt).toLocaleDateString()}` : ''}</p>
                            <label className="mt-1 inline-flex items-center gap-1 text-[11px] text-muted">
                              <input
                                type="checkbox"
                                checked={isSnippetShownInPopup(snippet.id)}
                                onChange={(e) => setSnippetShownInPopup(snippet.id, e.target.checked)}
                              />
                              Show in popup
                            </label>
                          </div>
                          <div className="flex shrink-0 gap-1">
                            {snippet.sensitive && (
                              <IconButton size="sm" label={showing ? 'Hide snippet value' : 'Show snippet value'} onClick={() => setReveal((r) => ({ ...r, [snippet.id]: !r[snippet.id] }))}>
                                {showing ? <EyeOff size={13} /> : <Eye size={13} />}
                              </IconButton>
                            )}
                            <IconButton size="sm" tone={snippet.pinned ? 'active' : 'default'} label={snippet.pinned ? 'Unpin snippet' : 'Pin snippet'} onClick={() => void saveSnippet({ ...snippet, pinned: !snippet.pinned })}>
                              {snippet.pinned ? <PinOff size={13} /> : <Pin size={13} />}
                            </IconButton>
                            <IconButton size="sm" label="Move snippet up" onClick={() => moveSnippet(snippet.id, -1)}><ArrowUp size={13} /></IconButton>
                            <IconButton size="sm" label="Move snippet down" onClick={() => moveSnippet(snippet.id, 1)}><ArrowDown size={13} /></IconButton>
                          </div>
                        </div>

                        <div className="mt-2 flex items-center gap-2">
                          <Button size="sm" onClick={() => void copySnippet(snippet)} icon={copiedId === snippet.id ? <Check size={14} /> : <Copy size={14} />}>{copiedId === snippet.id ? 'Copied' : 'Copy'}</Button>
                          <Button size="sm" variant="secondary" onClick={() => void insertSnippet(snippet)} icon={<TextCursorInput size={14} />} title="Insert into the field you last clicked on the page">Insert</Button>
                          <div className="ml-auto flex gap-1">
                            <IconButton size="sm" tone={isEditing ? 'active' : 'default'} label="Edit snippet" onClick={() => { setEditingId(snippet.id); setDraft({ ...snippet }); }}><PenLine size={13} /></IconButton>
                            <IconButton size="sm" tone="danger" label="Delete snippet" onClick={() => void deleteSnippet(snippet.id)}><Trash2 size={13} /></IconButton>
                          </div>
                        </div>

                        {isEditing && (
                          <div className="mt-2 rounded-lg bg-neutral p-2">
                            <div className="grid grid-cols-2 gap-2">
                              <input value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} className="h-9 rounded-lg bg-field px-2 text-xs" />
                              <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} className="h-9 rounded-lg bg-field px-2 text-xs">
                                {orderedCategories.map((c) => <option key={c}>{c}</option>)}
                              </select>
                            </div>
                            <textarea rows={3} value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })} className="mt-2 w-full rounded-lg bg-field px-2 py-1.5 text-xs" />
                            <div className="mt-2">
                              <p className="mb-1 text-xs text-muted">Icon</p>
                              <div className="flex flex-wrap gap-1.5">
                                {ICONS.map((icon) => (
                                  <button
                                    key={icon}
                                    type="button"
                                    className={`rounded-lg border px-2 py-1 text-sm ${draft.icon === icon ? 'border-primary bg-primary/15' : 'border-[var(--card-border)] bg-field'}`}
                                    onClick={() => setDraft({ ...draft, icon })}
                                    aria-label={`Choose icon ${icon}`}
                                  >
                                    {icon}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div className="mt-2 flex justify-end gap-2">
                              <Button size="sm" variant="ghost" onClick={() => { setEditingId(''); setDraft(null); }}>Cancel</Button>
                              <Button size="sm" onClick={() => void saveEdit()}>Save</Button>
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
          {!filtered.length && (
            <p className="rounded-xl bg-neutral px-3 py-6 text-center text-sm text-muted">
              {search.trim() ? 'No snippets match this search.' : 'No snippets yet. Press Add snippet to create one.'}
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}

