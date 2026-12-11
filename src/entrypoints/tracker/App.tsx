import { useEffect, useMemo, useState } from 'react';
import { send } from '../../messaging/client';
import { nowIso } from '../../shared/utils';
import { STATUSES, type Application } from '../../storage/schema';
import { Button, Card, Tag, ToastProvider, useToast } from '../../ui/components';

const statusTone = (s: Application['status']): 'grey' | 'primary' | 'success' | 'danger' | 'accent' => (
  s === 'Applied' ? 'primary' : s === 'Offer' ? 'success' : s === 'Rejected' || s === 'Withdrawn' ? 'danger' : s === 'Interview' ? 'accent' : 'grey'
);

type SortKey = 'company' | 'roleTitle' | 'status' | 'appliedDate' | 'followUpDate' | 'source' | 'contactEmail' | 'companyWebsite';

function TrackerPage() {
  const toast = useToast();
  const [apps, setApps] = useState<Application[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<Application['status'] | 'All'>('All');
  const [source, setSource] = useState<'All' | Application['source']>('All');
  const [tag, setTag] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'updatedAt' as never, dir: -1 });
  const [selected, setSelected] = useState<string[]>([]);

  const load = async () => setApps(await send('tracker.list'));
  useEffect(() => { void load(); }, []);

  const allTags = useMemo(() => Array.from(new Set(apps.flatMap((a) => a.tags))).sort(), [apps]);
  const sources = useMemo(() => Array.from(new Set(apps.map((a) => a.source))).sort(), [apps]);

  const filtered = useMemo(() => {
    const list = apps.filter((a) => {
      const text = `${a.company} ${a.roleTitle} ${a.notes} ${a.tags.join(' ')}`.toLowerCase();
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
    <div className="mx-auto max-w-[1500px] p-4">
      <Card title="Full tracker">
        <div className="mb-3 grid grid-cols-1 gap-2 md:grid-cols-7">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="h-10 rounded-xl bg-field px-3 text-sm md:col-span-2" />
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="h-10 rounded-xl bg-field px-3 text-sm"><option>All</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
          <select value={source} onChange={(e) => setSource(e.target.value as typeof source)} className="h-10 rounded-xl bg-field px-3 text-sm"><option>All</option>{sources.map((s) => <option key={s}>{s}</option>)}</select>
          <select value={tag} onChange={(e) => setTag(e.target.value)} className="h-10 rounded-xl bg-field px-3 text-sm"><option value="">Any tag</option>{allTags.map((t) => <option key={t}>{t}</option>)}</select>
          <div className="flex gap-2 md:col-span-2">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-10 w-full min-w-[150px] rounded-xl bg-field px-3 text-sm" />
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-10 w-full min-w-[150px] rounded-xl bg-field px-3 text-sm" />
          </div>
        </div>

        <div className="mb-3 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void exportCsv()}>Export CSV</Button>
          <label className="inline-flex"><input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCsv(f); }} /><span className="inline-flex h-10 cursor-pointer items-center rounded-full border border-primary px-5 text-sm text-primary">Import CSV</span></label>
          <Button variant="ghost" onClick={() => void bulkStatus('Applied')} disabled={!selected.length}>Mark Applied ({selected.length})</Button>
          <Button variant="ghost" onClick={() => void bulkDelete()} disabled={!selected.length}>Delete selected</Button>
        </div>

        <div className="overflow-auto">
          <table className="min-w-[1300px] w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="p-2"><input type="checkbox" checked={selected.length > 0 && selected.length === filtered.length} onChange={(e) => setSelected(e.target.checked ? filtered.map((a) => a.id) : [])} /></th>
                {[
                  ['company', 'Company'],
                  ['roleTitle', 'Role'],
                  ['status', 'Status'],
                  ['appliedDate', 'Applied'],
                  ['followUpDate', 'Follow-up'],
                  ['source', 'Source'],
                  ['contactEmail', 'Contact email'],
                  ['companyWebsite', 'Website'],
                ].map(([k, label]) => <th key={k} className="p-2"><button onClick={() => toggleSort(k as SortKey)} className="font-medium">{label}</button></th>)}
                <th className="p-2">Tags</th>
                <th className="p-2">Notes</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => (
                <tr key={a.id} className="border-t border-[var(--card-border)] align-top">
                  <td className="p-2"><input type="checkbox" checked={selected.includes(a.id)} onChange={(e) => setSelected((prev) => e.target.checked ? [...prev, a.id] : prev.filter((id) => id !== a.id))} /></td>
                  <td className="p-2">{a.company}</td>
                  <td className="p-2">{a.roleTitle}</td>
                  <td className="p-2">
                    <select value={a.status} onChange={(e) => { const next = e.target.value as Application['status']; void save({ ...a, status: next, appliedDate: next === 'Applied' && !a.appliedDate ? nowIso().slice(0, 10) : a.appliedDate }); }} className="h-8 rounded-lg bg-field px-2 text-xs">
                      {STATUSES.map((s) => <option key={s}>{s}</option>)}
                    </select>
                    <div className="mt-1"><Tag tone={statusTone(a.status)}>{a.status}</Tag></div>
                  </td>
                  <td className="p-2">{a.appliedDate || ''}</td>
                  <td className="p-2"><input type="date" value={a.followUpDate || ''} onChange={(e) => void save({ ...a, followUpDate: e.target.value || undefined })} className="h-8 w-full min-w-[130px] rounded-lg bg-field px-2 text-xs" /></td>
                  <td className="p-2">{a.source}</td>
                  <td className="p-2"><input value={a.contactEmail} onChange={(e) => void save({ ...a, contactEmail: e.target.value })} className="h-8 w-full rounded-lg bg-field px-2 text-xs" /></td>
                  <td className="p-2"><input value={a.companyWebsite} onChange={(e) => void save({ ...a, companyWebsite: e.target.value })} className="h-8 w-full rounded-lg bg-field px-2 text-xs" /></td>
                  <td className="p-2"><input value={a.tags.join(', ')} onChange={(e) => void save({ ...a, tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) })} className="h-8 w-full rounded-lg bg-field px-2 text-xs" /></td>
                  <td className="p-2"><textarea rows={2} value={a.notes} onChange={(e) => void save({ ...a, notes: e.target.value })} className="w-full rounded-lg bg-field px-2 py-1 text-xs" /></td>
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
