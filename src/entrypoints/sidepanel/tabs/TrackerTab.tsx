import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, FileDown, FileUp, Trash2 } from 'lucide-react';
import { send } from '../../../messaging/client';
import { nowIso } from '../../../shared/utils';
import { type Application, STATUSES } from '../../../storage/schema';
import { STORAGE_KEYS } from '../../../shared/constants';
import { AirtableSyncButton, Button, Card, CopyButton, Tag, useToast } from '../../../ui/components';

const statusTone = (s: Application['status']): 'grey' | 'primary' | 'success' | 'danger' | 'accent' => (
  s === 'Applied' ? 'primary' : s === 'Offer' ? 'success' : s === 'Rejected' || s === 'Withdrawn' ? 'danger' : s === 'Interview' ? 'accent' : 'grey'
);

export function TrackerTab() {
  const toast = useToast();
  const [apps, setApps] = useState<Application[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<Application['status'] | 'All'>('All');
  const [selected, setSelected] = useState<Application | null>(null);
  const [dashboard, setDashboard] = useState<{ weeklyApplied: number; statusCounts: Record<Application['status'], number>; perDay: { date: string; count: number }[]; responseBySource: { source: string; total: number; responded: number; rate: number }[] } | null>(null);
  const [goal, setGoal] = useState(10);
  const [deleting, setDeleting] = useState<Application | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const openInNewTab = (raw: string) => {
    const url = raw.trim();
    if (!url) return;
    const finalUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    void chrome.tabs.create({ url: finalUrl });
  };

  const load = async () => {
    const [list, dash, settings] = await Promise.all([send('tracker.list'), send('tracker.dashboard'), send('settings.get')]);
    setApps(list);
    setDashboard(dash);
    setGoal(settings.weeklyGoal || 10);
  };

  useEffect(() => { void load(); }, []);

  useEffect(() => {
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local') return;
      // Applications changed elsewhere (sync, full tracker): show the latest list.
      if (STORAGE_KEYS.applications in changes) void load();
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, []);

  const filtered = useMemo(() => apps.filter((a) => {
    const hit = `${a.company} ${a.roleTitle} ${a.notes} ${a.tags.join(' ')}`.toLowerCase().includes(search.toLowerCase());
    const statusOk = status === 'All' || a.status === status;
    return hit && statusOk;
  }), [apps, search, status]);

  const dueCount = apps.filter((a) => a.followUpDate && a.followUpDate <= nowIso().slice(0, 10) && !['Rejected', 'Withdrawn', 'Offer'].includes(a.status)).length;

  async function saveApp(next: Application) {
    const saved = await send('tracker.save', { ...next, updatedAt: nowIso() });
    setApps((prev) => prev.map((a) => (a.id === saved.id ? saved : a)));
    setSelected(saved);
    setDashboard(await send('tracker.dashboard'));
  }

  async function saveStatus(next: Application, s: Application['status']) {
    await send('tracker.bulkStatus', { ids: [next.id], status: s });
    await load();
    setSelected((cur) => (cur?.id === next.id ? { ...(cur as Application), status: s, appliedDate: s === 'Applied' && !cur?.appliedDate ? nowIso().slice(0, 10) : cur?.appliedDate } : cur));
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
    const csv = await file.text();
    const { imported } = await send('tracker.importCsv', { csv });
    toast(`Imported ${imported} rows.`);
    await load();
  }

  async function deleteWithUndo(app: Application) {
    setDeleting(app);
    toast('Application deleted. Undo in 5 seconds.');
    await send('tracker.remove', { id: app.id });
    await load();
    setSelected((cur) => (cur?.id === app.id ? null : cur));
    setTimeout(() => setDeleting((d) => (d?.id === app.id ? null : d)), 5000);
  }

  async function undoDelete() {
    if (!deleting) return;
    await send('tracker.save', deleting);
    setDeleting(null);
    toast('Delete undone.');
    await load();
  }

  return (
    <div className="flex flex-col gap-3 pt-2">
      <Card title="Tracker">
        <div className="mb-2 flex flex-col gap-2">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search company, role, notes or tags" className="h-10 w-full rounded-xl bg-field px-3 text-sm" />
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => void exportCsv()} icon={<FileDown size={16} />}>CSV</Button>
            <Button variant="ghost" onClick={() => importRef.current?.click()} icon={<FileUp size={16} />}>Import</Button>
          </div>
          <input ref={importRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCsv(f); }} />
        </div>

        <div className="mb-3 flex flex-wrap gap-1.5">
          <button onClick={() => setStatus('All')} className={`rounded-full px-2.5 py-1 text-xs ${status === 'All' ? 'bg-primary/15 text-primary' : 'bg-field'}`}>All</button>
          {STATUSES.map((s) => <button key={s} onClick={() => setStatus(s)} className={`rounded-full px-2.5 py-1 text-xs ${status === s ? 'bg-primary/15 text-primary' : 'bg-field'}`}>{s}</button>)}
        </div>

        {dashboard && (
          <div className="mb-3 rounded-xl bg-neutral p-3">
            <div className="mb-1 flex items-center justify-between text-xs"><span>This week: {dashboard.weeklyApplied}/{goal}</span><span>{Math.round((dashboard.weeklyApplied / Math.max(1, goal)) * 100)}%</span></div>
            <div className="h-2 rounded-full bg-field"><div className="h-2 rounded-full bg-gradient-to-r from-primary to-secondary" style={{ width: `${Math.min(100, (dashboard.weeklyApplied / Math.max(1, goal)) * 100)}%` }} /></div>
            <div className="mt-2 flex flex-wrap gap-1.5">{STATUSES.map((s) => <Tag key={s} tone={statusTone(s)}>{`${s}: ${dashboard.statusCounts[s]}`}</Tag>)}</div>
            <p className="mt-2 text-xs text-muted">Follow-ups due: {dueCount}</p>
          </div>
        )}

        <div className="max-h-72 space-y-2 overflow-y-auto">
          {filtered.map((a) => (
            <button key={a.id} onClick={() => setSelected(a)} className="w-full rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-3 text-left">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-semibold">{a.company}</p>
                <Tag tone={statusTone(a.status)}>{a.status}</Tag>
              </div>
              <p className="truncate text-xs text-muted">{a.roleTitle}</p>
              <div className="mt-1 flex items-center justify-between text-[11px] text-muted">
                <span>{a.appliedDate || 'Not applied yet'}</span>
                {a.followUpDate && <span>{a.followUpDate <= nowIso().slice(0,10) ? 'Follow-up due' : `Follow-up ${a.followUpDate}`}</span>}
              </div>
            </button>
          ))}
          {!filtered.length && <p className="text-sm text-muted">No applications yet.</p>}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void chrome.tabs.create({ url: chrome.runtime.getURL('/tracker.html') })} icon={<ExternalLink size={16} />}>Open full tracker</Button>
          {deleting && <Button variant="ghost" onClick={() => void undoDelete()}>Undo delete</Button>}
        </div>
        <div className="mt-3 border-t border-[var(--card-border)] pt-3">
          <AirtableSyncButton compact onSynced={() => void load()} />
        </div>
      </Card>

      {selected && (
        <Card title="Application details">
          <div className="flex flex-col gap-3">
            <label className="text-xs text-muted">Company</label>
            <input value={selected.company} onChange={(e) => setSelected({ ...selected, company: e.target.value })} className="h-10 rounded-xl bg-field px-3 text-sm" />
            <label className="text-xs text-muted">Role</label>
            <input value={selected.roleTitle} onChange={(e) => setSelected({ ...selected, roleTitle: e.target.value })} className="h-10 rounded-xl bg-field px-3 text-sm" />
            <label className="text-xs text-muted">Job description</label>
            <textarea rows={4} value={selected.jobDescription} onChange={(e) => setSelected({ ...selected, jobDescription: e.target.value })} className="min-h-[96px] rounded-xl bg-field px-3 py-2 text-sm" />
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="detail-cover-letter" className="text-xs text-muted">Cover letter</label>
              <Button className="h-8 px-3 text-xs" variant="ghost" disabled={!selected.coverLetter.trim()} onClick={() => void navigator.clipboard.writeText(selected.coverLetter).then(() => toast('Copied.'))}>Copy</Button>
            </div>
            <textarea id="detail-cover-letter" rows={6} value={selected.coverLetter} onChange={(e) => setSelected({ ...selected, coverLetter: e.target.value })} className="min-h-[120px] rounded-xl bg-field px-3 py-2 text-sm" />
            <label className="text-xs text-muted">Status</label>
            <select value={selected.status} onChange={(e) => void saveStatus(selected, e.target.value as Application['status'])} className="h-10 rounded-xl bg-field px-3 text-sm">{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
            <label className="text-xs text-muted">Job URL</label>
            <div className="flex gap-2">
              <input value={selected.jobUrl} onChange={(e) => setSelected({ ...selected, jobUrl: e.target.value })} className="h-10 flex-1 rounded-xl bg-field px-3 text-sm" />
              <Button variant="ghost" onClick={() => openInNewTab(selected.jobUrl)} disabled={!selected.jobUrl.trim()} icon={<ExternalLink size={16} />}>Open</Button>
            </div>
            <label className="text-xs text-muted">Follow-up date</label>
            <input type="date" value={selected.followUpDate || ''} onChange={(e) => setSelected({ ...selected, followUpDate: e.target.value || undefined })} className="h-10 rounded-xl bg-field px-3 text-sm" />
            <label className="text-xs text-muted">Contact email</label>
            <div className="flex gap-2"><input value={selected.contactEmail} onChange={(e) => setSelected({ ...selected, contactEmail: e.target.value })} className="h-10 flex-1 rounded-xl bg-field px-3 text-sm" /><Button variant="ghost" onClick={() => navigator.clipboard.writeText(selected.contactEmail || '')}>Copy</Button></div>
            <label className="text-xs text-muted">Company website</label>
            <div className="flex gap-2">
              <input value={selected.companyWebsite} onChange={(e) => setSelected({ ...selected, companyWebsite: e.target.value })} className="h-10 flex-1 rounded-xl bg-field px-3 text-sm" />
              <Button variant="ghost" onClick={() => openInNewTab(selected.companyWebsite)} disabled={!selected.companyWebsite.trim()} icon={<ExternalLink size={16} />}>Open</Button>
            </div>
            <label className="text-xs text-muted">Company profile</label>
            <div className="flex gap-2">
              <input value={selected.companyProfileUrl} onChange={(e) => setSelected({ ...selected, companyProfileUrl: e.target.value })} className="h-10 flex-1 rounded-xl bg-field px-3 text-sm" />
              <Button variant="ghost" onClick={() => openInNewTab(selected.companyProfileUrl)} disabled={!selected.companyProfileUrl.trim()} icon={<ExternalLink size={16} />}>Open</Button>
            </div>
            <label className="text-xs text-muted">Recruiter profile</label>
            <div className="flex gap-2">
              <input value={selected.recruiterProfileUrl} onChange={(e) => setSelected({ ...selected, recruiterProfileUrl: e.target.value })} className="h-10 flex-1 rounded-xl bg-field px-3 text-sm" />
              <Button variant="ghost" onClick={() => openInNewTab(selected.recruiterProfileUrl)} disabled={!selected.recruiterProfileUrl.trim()} icon={<ExternalLink size={16} />}>Open</Button>
            </div>
            <label className="text-xs text-muted">Notes</label>
            <textarea rows={5} value={selected.notes} onChange={(e) => setSelected({ ...selected, notes: e.target.value })} className="rounded-xl bg-field px-3 py-2 text-sm" />
            {selected.qa.length > 0 && (
              <div>
                <p className="mb-1 text-xs text-muted">Q&amp;A ({selected.qa.length})</p>
                <ol className="flex flex-col gap-2">
                  {selected.qa.map((item, i) => (
                    <li key={`${item.question}-${i}`} className="rounded-xl border border-[var(--card-border)] bg-field px-3 py-2">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 text-xs font-medium">{item.question}</p>
                        <CopyButton text={item.answer} variant="ghost" size="sm" className="shrink-0" />
                      </div>
                      <p className="mt-1 whitespace-pre-line text-xs text-muted">{item.answer}</p>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void saveApp(selected)}>Save</Button>
              {selected.jobUrl && <Button variant="secondary" onClick={() => openInNewTab(selected.jobUrl)}>Open job page</Button>}
              {selected.companyWebsite && <Button variant="secondary" onClick={() => openInNewTab(selected.companyWebsite)}>Open company site</Button>}
              {selected.companyProfileUrl && <Button variant="secondary" onClick={() => openInNewTab(selected.companyProfileUrl)}>Open company profile</Button>}
              {selected.recruiterProfileUrl && <Button variant="secondary" onClick={() => openInNewTab(selected.recruiterProfileUrl)}>Open recruiter profile</Button>}
              <Button variant="ghost" onClick={() => void deleteWithUndo(selected)} icon={<Trash2 size={16} />}>Delete</Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
