import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCheck, ExternalLink, FileDown, FileUp, Trash2 } from 'lucide-react';
import { send } from '../../messaging/client';
import { nowIso } from '../../shared/utils';
import { STATUSES, type Application } from '../../storage/schema';
import { AirtableSyncButton, Button, Card, ToastProvider, useToast } from '../../ui/components';
import { STORAGE_KEYS } from '../../shared/constants';

type SortKey =
  | 'company'
  | 'roleTitle'
  | 'jobDescription'
  | 'coverLetter'
  | 'status'
  | 'appliedDate'
  | 'followUpDate'
  | 'source'
  | 'contactEmail'
  | 'jobUrl'
  | 'companyWebsite'
  | 'companyProfileUrl'
  | 'recruiterProfileUrl';
type WidthKey = SortKey | 'tags' | 'notes';

const COLUMNS: Array<{ key: WidthKey; label: string; sortable: boolean }> = [
  { key: 'company', label: 'Company', sortable: true },
  { key: 'roleTitle', label: 'Role', sortable: true },
  { key: 'jobDescription', label: 'Job description', sortable: true },
  { key: 'coverLetter', label: 'Cover letter', sortable: true },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'jobUrl', label: 'Job URL', sortable: true },
  { key: 'companyWebsite', label: 'Company website', sortable: true },
  { key: 'companyProfileUrl', label: 'Company profile', sortable: true },
  { key: 'recruiterProfileUrl', label: 'Recruiter profile', sortable: true },
  { key: 'appliedDate', label: 'Applied', sortable: true },
  { key: 'followUpDate', label: 'Follow-up', sortable: true },
  { key: 'source', label: 'Source', sortable: true },
  { key: 'contactEmail', label: 'Contact email', sortable: true },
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
  const [colWidths, setColWidths] = useState<Record<WidthKey, number>>({
    company: 180,
    roleTitle: 210,
    jobDescription: 280,
    coverLetter: 280,
    status: 130,
    jobUrl: 190,
    companyWebsite: 190,
    companyProfileUrl: 190,
    recruiterProfileUrl: 190,
    appliedDate: 120,
    followUpDate: 140,
    source: 100,
    contactEmail: 160,
    tags: 140,
    notes: 180,
  });
  const resizeState = useRef<{ key: WidthKey; startX: number; startWidth: number } | null>(null);

  const load = async () => {
    setApps(await send('tracker.list'));
  };
  useEffect(() => { void load(); }, []);

  useEffect(() => {
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local') return;
      // Applications changed elsewhere (sync, side panel): show the latest list.
      if (STORAGE_KEYS.applications in changes) void load();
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
  }

  function openInNewTab(raw: string) {
    const url = raw.trim();
    if (!url) return;
    const finalUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    void chrome.tabs.create({ url: finalUrl });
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

          <div className="mt-2 flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => void exportCsv()} icon={<FileDown size={14} />}>Export CSV</Button>
            <label className="inline-flex"><input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCsv(f); }} /><span className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-primary/60 bg-primary/5 px-3 text-xs font-medium text-primary transition hover:border-primary hover:bg-primary/10"><FileUp size={14} aria-hidden />Import CSV</span></label>
            <span className="mx-1 h-5 w-px bg-[var(--card-border)]" aria-hidden />
            <span className="text-xs text-muted">{selected.length ? `${selected.length} selected` : 'Select rows for bulk actions'}</span>
            <Button size="sm" variant="ghost" onClick={() => void bulkStatus('Applied')} disabled={!selected.length} icon={<CheckCheck size={14} />}>Mark Applied</Button>
            <Button size="sm" variant="danger" onClick={() => void bulkDelete()} disabled={!selected.length} icon={<Trash2 size={14} />}>Delete</Button>
          </div>
          <AirtableSyncButton compact onSynced={() => void load()} />
          </div>
        </div>

        <div className="max-h-[calc(100vh-260px)] overflow-auto rounded-xl border border-[var(--card-border)]">
          <table className="min-w-[2680px] w-full table-fixed border-collapse text-sm">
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
                <tr key={a.id} className={`align-top transition-colors hover:bg-primary/5 ${selected.includes(a.id) ? "bg-primary/10" : ""}`}>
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
                  <td className="border-b border-r border-[var(--card-border)] p-2">
                    <div className="flex items-center gap-1">
                      <input value={a.jobUrl} onChange={(e) => void save({ ...a, jobUrl: e.target.value })} className="h-8 w-full rounded-lg bg-field px-2 text-xs" />
                      <button type="button" aria-label="Open job URL" title="Open in a new tab" className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--card-border)] bg-neutral text-muted transition hover:bg-primary/10 hover:text-primary disabled:cursor-not-allowed disabled:opacity-40" onClick={() => openInNewTab(a.jobUrl)} disabled={!a.jobUrl.trim()}>
                        <ExternalLink size={14} />
                      </button>
                    </div>
                  </td>
                  <td className="border-b border-r border-[var(--card-border)] p-2">
                    <div className="flex items-center gap-1">
                      <input value={a.companyWebsite} onChange={(e) => void save({ ...a, companyWebsite: e.target.value })} className="h-8 w-full rounded-lg bg-field px-2 text-xs" />
                      <button type="button" aria-label="Open company website" title="Open in a new tab" className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--card-border)] bg-neutral text-muted transition hover:bg-primary/10 hover:text-primary disabled:cursor-not-allowed disabled:opacity-40" onClick={() => openInNewTab(a.companyWebsite)} disabled={!a.companyWebsite.trim()}>
                        <ExternalLink size={14} />
                      </button>
                    </div>
                  </td>
                  <td className="border-b border-r border-[var(--card-border)] p-2">
                    <div className="flex items-center gap-1">
                      <input value={a.companyProfileUrl} onChange={(e) => void save({ ...a, companyProfileUrl: e.target.value })} className="h-8 w-full rounded-lg bg-field px-2 text-xs" />
                      <button type="button" aria-label="Open company profile" title="Open in a new tab" className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--card-border)] bg-neutral text-muted transition hover:bg-primary/10 hover:text-primary disabled:cursor-not-allowed disabled:opacity-40" onClick={() => openInNewTab(a.companyProfileUrl)} disabled={!a.companyProfileUrl.trim()}>
                        <ExternalLink size={14} />
                      </button>
                    </div>
                  </td>
                  <td className="border-b border-r border-[var(--card-border)] p-2">
                    <div className="flex items-center gap-1">
                      <input value={a.recruiterProfileUrl} onChange={(e) => void save({ ...a, recruiterProfileUrl: e.target.value })} className="h-8 w-full rounded-lg bg-field px-2 text-xs" />
                      <button type="button" aria-label="Open recruiter profile" title="Open in a new tab" className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--card-border)] bg-neutral text-muted transition hover:bg-primary/10 hover:text-primary disabled:cursor-not-allowed disabled:opacity-40" onClick={() => openInNewTab(a.recruiterProfileUrl)} disabled={!a.recruiterProfileUrl.trim()}>
                        <ExternalLink size={14} />
                      </button>
                    </div>
                  </td>
                  <td className="border-b border-r border-[var(--card-border)] p-2">{a.appliedDate || ''}</td>
                  <td className="border-b border-r border-[var(--card-border)] p-2"><input type="date" value={a.followUpDate || ''} onChange={(e) => void save({ ...a, followUpDate: e.target.value || undefined })} className="h-8 w-full min-w-[130px] rounded-lg bg-field px-2 text-xs" /></td>
                  <td className="border-b border-r border-[var(--card-border)] p-2 break-words">{a.source}</td>
                  <td className="border-b border-r border-[var(--card-border)] p-2"><input value={a.contactEmail} onChange={(e) => void save({ ...a, contactEmail: e.target.value })} className="h-8 w-full rounded-lg bg-field px-2 text-xs" /></td>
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
