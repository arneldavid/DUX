import { useEffect, useMemo, useRef, useState } from 'react';
import { send } from '../../messaging/client';
import { nowIso } from '../../shared/utils';
import { STATUSES, type Application } from '../../storage/schema';
import { Button, Card, Tag, ToastProvider, useToast } from '../../ui/components';
import { STORAGE_KEYS } from '../../shared/constants';

type SortKey = 'company' | 'roleTitle' | 'jobDescription' | 'coverLetter' | 'status' | 'appliedDate' | 'followUpDate' | 'source' | 'contactEmail' | 'companyWebsite';
type WidthKey = SortKey | 'tags' | 'notes';

const COLUMNS: Array<{ key: WidthKey; label: string; sortable: boolean }> = [
  { key: 'company', label: 'Company', sortable: true },
  { key: 'roleTitle', label: 'Role', sortable: true },
  { key: 'jobDescription', label: 'Job description', sortable: true },
  { key: 'coverLetter', label: 'Cover letter', sortable: true },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'appliedDate', label: 'Applied', sortable: true },
  { key: 'followUpDate', label: 'Follow-up', sortable: true },
  { key: 'source', label: 'Source', sortable: true },
  { key: 'contactEmail', label: 'Contact email', sortable: true },
  { key: 'companyWebsite', label: 'Website', sortable: true },
  { key: 'tags', label: 'Tags', sortable: false },
  { key: 'notes', label: 'Notes', sortable: false },
];

function TrackerPage() {
  const toast = useToast();
  const [apps, setApps] = useState<Application[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<Application['status'] | 'All'>('All');
  const [source, setSource] = useState<'All' | Application['source']>('All');
  const [tag, setTag] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'appliedDate', dir: -1 });
  const [selected, setSelected] = useState<string[]>([]);
  const [airtable, setAirtable] = useState<{ enabled: boolean; connected: boolean; unsaved: number; callsThisMonth: number; month: string } | null>(null);
  const [colWidths, setColWidths] = useState<Record<WidthKey, number>>({
    company: 180,
    roleTitle: 210,
    jobDescription: 280,
    coverLetter: 280,
    status: 130,
    appliedDate: 120,
    followUpDate: 140,
    source: 100,
    contactEmail: 160,
    companyWebsite: 160,
    tags: 140,
    notes: 180,
  });
  const resizeState = useRef<{ key: WidthKey; startX: number; startWidth: number } | null>(null);

  const refreshAirtable = async () => setAirtable(await send('airtable.status'));

  const load = async () => {
    const [list, airtableStatus] = await Promise.all([send('tracker.list'), send('airtable.status')]);
    setApps(list);
    setAirtable(airtableStatus);
  };
  useEffect(() => { void load(); }, []);

  useEffect(() => {
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local') return;
      const keys = [STORAGE_KEYS.applications, STORAGE_KEYS.snippets, STORAGE_KEYS.settings, STORAGE_KEYS.profile, 'dux:airtable-meta'];
      if (!keys.some((key) => key in changes)) return;
      void refreshAirtable();
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, []);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const state = resizeState.current;
      if (!state) return;
      const next = Math.max(90, Math.min(420, state.startWidth + (e.clientX - state.startX)));
      setColWidths((prev) => ({ ...prev, [state.key]: next }));
    };
    const onUp = () => { resizeState.current = null; };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  const allTags = useMemo(() => Array.from(new Set(apps.flatMap((a) => a.tags))).sort(), [apps]);
  const sources = useMemo(() => Array.from(new Set(apps.map((a) => a.source))).sort(), [apps]);

  const filtered = useMemo(() => {
    const list = apps.filter((a) => {
      const text = `${a.company} ${a.roleTitle} ${a.notes} ${a.coverLetter} ${a.tags.join(' ')}`.toLowerCase();
      if (!text.includes(q.toLowerCase())) return false;
      if (status !== 'All' && a.status !== status) return false;
      if (source !== 'All' && a.source !== source) return false;
      if (tag && !a.tags.includes(tag)) return false;
      if (from && (!a.appliedDate || a.appliedDate < from)) return false;
      if (to && (!a.appliedDate || a.appliedDate > to)) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      const av = String((a as Record<string, unknown>)[sort.key] ?? '');
      const bv = String((b as Record<string, unknown>)[sort.key] ?? '');
      return av.localeCompare(bv) * sort.dir;
    });
  }, [apps, q, status, source, tag, from, to, sort]);

  const toggleSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: 1 }));

  async function save(app: Application) {
    const saved = await send('tracker.save', app);
    setApps((prev) => prev.map((a) => (a.id === saved.id ? saved : a)));
    await refreshAirtable();
  }

  async function bulkStatus(next: Application['status']) {
    if (!selected.length) return;
    await send('tracker.bulkStatus', { ids: selected, status: next });
    toast(`Updated ${selected.length} rows.`);
    setSelected([]);
    await load();
  }

  async function bulkDelete() {
    if (!selected.length) return;
    if (!confirm(`Delete ${selected.length} selected applications?`)) return;
    await send('tracker.bulkDelete', { ids: selected });
    toast(`Deleted ${selected.length} rows.`);
    setSelected([]);
    await load();
  }

  async function exportCsv() {
    const { csv } = await send('tracker.exportCsv');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dux-tracker-${nowIso().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importCsv(file: File) {
    const { imported } = await send('tracker.importCsv', { csv: await file.text() });
    toast(`Imported ${imported} rows.`);
    await load();
  }

  async function syncAirtable() {
    try {
      const r = await send('airtable.saveAll');
      toast(`Airtable synced (${r.saved}).`);
      await load();
    } catch (e) {
      toast((e as Error).message || 'Airtable sync failed.', 'error');
    }
  }

  return (
    <div className="w-full p-3">
      <Card title="Full tracker">
        <div className="sticky top-0 z-20 -mx-1 mb-3 border-b border-[var(--card-border)] bg-[var(--card)]/95 px-1 pb-3 backdrop-blur-md">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-7">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="h-10 rounded-xl bg-field px-3 text-sm md:col-span-2" />
            <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="h-10 rounded-xl bg-field px-3 text-sm"><option>All</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
            <select value={source} onChange={(e) => setSource(e.target.value as typeof source)} className="h-10 rounded-xl bg-field px-3 text-sm"><option>All</option>{sources.map((s) => <option key={s}>{s}</option>)}</select>
            <select value={tag} onChange={(e) => setTag(e.target.value)} className="h-10 rounded-xl bg-field px-3 text-sm"><option value="">Any tag</option>{allTags.map((t) => <option key={t}>{t}</option>)}</select>
            <div className="flex gap-2 md:col-span-2">
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-10 w-full min-w-[150px] rounded-xl bg-field px-3 text-sm" />
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-10 w-full min-w-[150px] rounded-xl bg-field px-3 text-sm" />
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => void exportCsv()}>Export CSV</Button>
            <label className="inline-flex"><input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCsv(f); }} /><span className="inline-flex h-10 cursor-pointer items-center rounded-full border border-primary px-5 text-sm text-primary hover:bg-primary/10">Import CSV</span></label>
            <Button variant="ghost" onClick={() => void syncAirtable()} disabled={!airtable?.connected || !airtable?.enabled}>Airtable Sync</Button>
            <Button variant="ghost" onClick={() => void bulkStatus('Applied')} disabled={!selected.length}>Mark Applied ({selected.length})</Button>
            <Button variant="ghost" onClick={() => void bulkDelete()} disabled={!selected.length}>Delete selected</Button>
            {airtable && <Tag tone={airtable.unsaved > 0 ? 'danger' : 'success'}>{airtable.unsaved > 0 ? `${airtable.unsaved} unsaved` : 'synced'}</Tag>}
          </div>
        </div>

        <div className="max-h-[calc(100vh-260px)] overflow-auto rounded-xl border border-[var(--card-border)]">
          <table className="min-w-[2080px] w-full table-fixed border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="sticky top-0 z-10 border-b border-r border-[var(--card-border)] bg-[var(--card)] px-2 py-2 text-center" style={{ width: '42px', minWidth: '42px' }}><input type="checkbox" checked={selected.length > 0 && selected.length === filtered.length} onChange={(e) => setSelected(e.target.checked ? filtered.map((a) => a.id) : [])} /></th>
                {COLUMNS.map((col) => (
                  <th key={col.key} className="sticky top-0 z-10 relative border-b border-r border-[var(--card-border)] bg-[var(--card)] p-2" style={{ width: `${colWidths[col.key]}px`, minWidth: '90px' }}>
                    {col.sortable ? <button onClick={() => toggleSort(col.key as SortKey)} className="cursor-pointer font-medium hover:text-ink">{col.label}</button> : <span className="font-medium">{col.label}</span>}
                    <span
                      role="separator"
                      aria-label={`Resize ${col.label} column`}
                      onMouseDown={(e) => {
                        resizeState.current = { key: col.key, startX: e.clientX, startWidth: colWidths[col.key] };
                        e.preventDefault();
                      }}
                      className="absolute right-0 top-0 h-full w-1 cursor-col-resize bg-white/5 hover:bg-primary/40"
                    />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => (
                <tr key={a.id} className="align-top hover:bg-white/5">
                  <td className="border-b border-r border-[var(--card-border)] px-2 py-2 text-center" style={{ width: '42px', minWidth: '42px' }}><input type="checkbox" checked={selected.includes(a.id)} onChange={(e) => setSelected((prev) => e.target.checked ? [...prev, a.id] : prev.filter((id) => id !== a.id))} /></td>
                  <td className="border-b border-r border-[var(--card-border)] p-2 break-words">{a.company}</td>
                  <td className="border-b border-r border-[var(--card-border)] p-2 break-words">{a.roleTitle}</td>
                  <td className="border-b border-r border-[var(--card-border)] p-2">
                    <textarea rows={1} value={a.jobDescription} onChange={(e) => void save({ ...a, jobDescription: e.target.value })} className="h-8 min-h-[32px] w-full resize-y rounded-lg bg-field px-2 py-1 text-xs" />
                  </td>
                  <td className="border-b border-r border-[var(--card-border)] p-2">
                    <textarea rows={1} aria-label={`Cover letter for ${a.company}`} value={a.coverLetter} onChange={(e) => void save({ ...a, coverLetter: e.target.value })} className="h-8 min-h-[32px] w-full resize-y rounded-lg bg-field px-2 py-1 text-xs" />
                  </td>
                  <td className="border-b border-r border-[var(--card-border)] p-2">
                    <select value={a.status} onChange={(e) => { const next = e.target.value as Application['status']; void save({ ...a, status: next, appliedDate: next === 'Applied' && !a.appliedDate ? nowIso().slice(0, 10) : a.appliedDate }); }} className="h-8 rounded-lg bg-field px-2 text-xs">
                      {STATUSES.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </td>
                  <td className="border-b border-r border-[var(--card-border)] p-2">{a.appliedDate || ''}</td>
                  <td className="border-b border-r border-[var(--card-border)] p-2"><input type="date" value={a.followUpDate || ''} onChange={(e) => void save({ ...a, followUpDate: e.target.value || undefined })} className="h-8 w-full min-w-[130px] rounded-lg bg-field px-2 text-xs" /></td>
                  <td className="border-b border-r border-[var(--card-border)] p-2 break-words">{a.source}</td>
                  <td className="border-b border-r border-[var(--card-border)] p-2"><input value={a.contactEmail} onChange={(e) => void save({ ...a, contactEmail: e.target.value })} className="h-8 w-full rounded-lg bg-field px-2 text-xs" /></td>
                  <td className="border-b border-r border-[var(--card-border)] p-2"><input value={a.companyWebsite} onChange={(e) => void save({ ...a, companyWebsite: e.target.value })} className="h-8 w-full rounded-lg bg-field px-2 text-xs" /></td>
                  <td className="border-b border-r border-[var(--card-border)] p-2"><input value={a.tags.join(', ')} onChange={(e) => void save({ ...a, tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) })} className="h-8 w-full rounded-lg bg-field px-2 text-xs" /></td>
                  <td className="border-b border-[var(--card-border)] p-2"><textarea rows={1} value={a.notes} onChange={(e) => void save({ ...a, notes: e.target.value })} className="h-8 min-h-[32px] w-full resize-y rounded-lg bg-field px-2 py-1 text-xs" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export function App() {
  return <ToastProvider><TrackerPage /></ToastProvider>;
}
