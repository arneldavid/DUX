import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, ExternalLink, FileDown, FileUp, Search, Trash2, Undo2, X } from 'lucide-react';
import { send } from '../../../messaging/client';
import { nowIso } from '../../../shared/utils';
import { type Application, STATUSES } from '../../../storage/schema';
import { STORAGE_KEYS } from '../../../shared/constants';
import { AirtableSyncButton, Button, Card, Chip, CopyButton, IconButton, SectionLabel, Tag, UrlField, useToast } from '../../../ui/components';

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
    toast(`Deleted ${app.company}.`, 'success', {
      label: 'Undo',
      onClick: () => void send('tracker.save', app).then(() => { setDeleting(null); return load(); }),
    });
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

  const pct = Math.min(100, Math.round(((dashboard?.weeklyApplied ?? 0) / Math.max(1, goal)) * 100));
  const field = 'h-10 w-full rounded-xl bg-field px-3 text-sm';
  const label = 'mb-1 block text-xs font-medium text-muted';

  return (
    <div className="flex flex-col gap-3 pt-2">
      {dashboard && (
        <Card title="This week" action={dueCount > 0 && <Tag tone="accent">{`${dueCount} follow-up${dueCount === 1 ? '' : 's'} due`}</Tag>}>
          <div className="mb-1.5 flex items-end justify-between">
            <p className="text-2xl font-bold leading-none">{dashboard.weeklyApplied}<span className="text-sm font-medium text-muted"> / {goal} applied</span></p>
            <span className="text-xs font-semibold text-primary">{pct}%</span>
          </div>
          <div className="h-2 rounded-full bg-neutral" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Weekly goal">
            <div className="h-2 rounded-full bg-gradient-to-r from-primary to-secondary transition-all" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {STATUSES.filter((s) => dashboard.statusCounts[s] > 0).map((s) => <Tag key={s} tone={statusTone(s)}>{`${s} ${dashboard.statusCounts[s]}`}</Tag>)}
            {!STATUSES.some((s) => dashboard.statusCounts[s] > 0) && <p className="text-xs text-muted">No applications yet.</p>}
          </div>
        </Card>
      )}

      <Card
        title="Applications"
        subtitle={`${filtered.length} of ${apps.length}`}
        action={(
          <>
            <IconButton size="sm" label="Export CSV" onClick={() => void exportCsv()}><FileDown size={14} /></IconButton>
            <IconButton size="sm" label="Import CSV" onClick={() => importRef.current?.click()}><FileUp size={14} /></IconButton>
          </>
        )}
      >
        <input ref={importRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCsv(f); }} />
        <div className="dux-input-shell flex items-center gap-2 rounded-xl bg-field px-3">
          <Search size={16} className="shrink-0 text-muted" aria-hidden />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search company, role, notes or tags" aria-label="Search applications" className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted" />
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          <Chip active={status === 'All'} onClick={() => setStatus('All')} className="shrink-0">All</Chip>
          {STATUSES.map((s) => <Chip key={s} active={status === s} onClick={() => setStatus(s)} className="shrink-0">{s}</Chip>)}
        </div>

        <div className="mt-2 max-h-80 space-y-2 overflow-y-auto pr-0.5">
          {filtered.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setSelected(a)}
              aria-pressed={selected?.id === a.id}
              className={`w-full cursor-pointer rounded-xl border p-3 text-left transition hover:border-primary/40 hover:bg-primary/5 ${selected?.id === a.id ? 'border-primary/50 bg-primary/10' : 'border-[var(--card-border)] bg-field'}`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-semibold">{a.company}</p>
                <Tag tone={statusTone(a.status)}>{a.status}</Tag>
              </div>
              <p className="truncate text-xs text-muted">{a.roleTitle}</p>
              <div className="mt-1 flex items-center justify-between text-[11px] text-muted">
                <span>{a.appliedDate ? `Applied ${a.appliedDate}` : 'Not applied yet'}</span>
                {a.followUpDate && (
                  <span className={a.followUpDate <= nowIso().slice(0, 10) ? 'font-medium text-accent' : ''}>
                    {a.followUpDate <= nowIso().slice(0, 10) ? 'Follow-up due' : `Follow-up ${a.followUpDate}`}
                  </span>
                )}
              </div>
            </button>
          ))}
          {!filtered.length && (
            <p className="rounded-xl bg-neutral px-3 py-6 text-center text-sm text-muted">
              {apps.length ? 'Nothing matches this search or filter.' : 'No applications yet. Capture a job post on the Write tab to start.'}
            </p>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => void chrome.tabs.create({ url: chrome.runtime.getURL('/tracker.html') })} icon={<ExternalLink size={14} />}>Open full tracker</Button>
          {deleting && <Button variant="link" size="sm" icon={<Undo2 size={12} />} onClick={() => void undoDelete()}>Undo delete</Button>}
        </div>
        <div className="mt-3 border-t border-[var(--card-border)] pt-3">
          <AirtableSyncButton compact onSynced={() => void load()} />
        </div>
      </Card>

      {selected && (
        <Card
          title={selected.company || 'Application'}
          subtitle={selected.roleTitle}
          action={<IconButton size="sm" label="Close details" onClick={() => setSelected(null)}><X size={14} /></IconButton>}
        >
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="d-company" className={label}>Company</label>
                <input id="d-company" value={selected.company} onChange={(e) => setSelected({ ...selected, company: e.target.value })} className={field} />
              </div>
              <div>
                <label htmlFor="d-role" className={label}>Role</label>
                <input id="d-role" value={selected.roleTitle} onChange={(e) => setSelected({ ...selected, roleTitle: e.target.value })} className={field} />
              </div>
              <div>
                <label htmlFor="d-status" className={label}>Status <span className="font-normal">(saves now)</span></label>
                <select id="d-status" value={selected.status} onChange={(e) => void saveStatus(selected, e.target.value as Application['status'])} className={field}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
              </div>
              <div>
                <label htmlFor="d-follow" className={label}>Follow-up date</label>
                <input id="d-follow" type="date" value={selected.followUpDate || ''} onChange={(e) => setSelected({ ...selected, followUpDate: e.target.value || undefined })} className={field} />
              </div>
            </div>

            <div>
              <label htmlFor="d-email" className={label}>Contact email</label>
              <div className="dux-input-shell flex items-center gap-1 rounded-xl bg-field pl-3 pr-1">
                <input id="d-email" value={selected.contactEmail} onChange={(e) => setSelected({ ...selected, contactEmail: e.target.value })} className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none" />
                <IconButton size="sm" label="Copy contact email" disabled={!selected.contactEmail.trim()} className="border-transparent bg-transparent" onClick={() => void navigator.clipboard.writeText(selected.contactEmail).then(() => toast('Copied.'))}>
                  <Copy size={14} />
                </IconButton>
              </div>
            </div>

            <SectionLabel>Links</SectionLabel>
            <UrlField label="Job URL" value={selected.jobUrl} openLabel="Open job page" onChange={(v) => setSelected({ ...selected, jobUrl: v })} />
            <UrlField label="Company website" value={selected.companyWebsite} openLabel="Open company website" onChange={(v) => setSelected({ ...selected, companyWebsite: v })} />
            <UrlField label="Company profile" value={selected.companyProfileUrl} openLabel="Open company profile" onChange={(v) => setSelected({ ...selected, companyProfileUrl: v })} />
            <UrlField label="Recruiter profile" value={selected.recruiterProfileUrl} openLabel="Open recruiter profile" onChange={(v) => setSelected({ ...selected, recruiterProfileUrl: v })} />

            <SectionLabel>Documents</SectionLabel>
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="d-letter" className="text-xs font-medium text-muted">Cover letter</label>
                <CopyButton text={selected.coverLetter} variant="link" size="sm" />
              </div>
              <textarea id="d-letter" rows={6} value={selected.coverLetter} onChange={(e) => setSelected({ ...selected, coverLetter: e.target.value })} className="min-h-[120px] w-full rounded-xl bg-field px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="d-jd" className={label}>Job description</label>
              <textarea id="d-jd" rows={4} value={selected.jobDescription} onChange={(e) => setSelected({ ...selected, jobDescription: e.target.value })} className="min-h-[96px] w-full rounded-xl bg-field px-3 py-2 text-sm" />
            </div>
            <div>
              <label htmlFor="d-notes" className={label}>Notes</label>
              <textarea id="d-notes" rows={4} value={selected.notes} onChange={(e) => setSelected({ ...selected, notes: e.target.value })} className="w-full rounded-xl bg-field px-3 py-2 text-sm" />
            </div>
            {selected.qa.length > 0 && (
              <div>
                <p className={label}>Q&amp;A ({selected.qa.length})</p>
                <ol className="flex flex-col gap-2">
                  {selected.qa.map((item, i) => (
                    <li key={`${item.question}-${i}`} className="rounded-xl border border-[var(--card-border)] bg-field px-3 py-2">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 text-xs font-medium">{item.question}</p>
                        <CopyButton text={item.answer} variant="link" size="sm" className="shrink-0" />
                      </div>
                      <p className="mt-1 whitespace-pre-line text-xs text-muted">{item.answer}</p>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 border-t border-[var(--card-border)] pt-3">
              <Button variant="danger" size="sm" onClick={() => void deleteWithUndo(selected)} icon={<Trash2 size={14} />}>Delete</Button>
              <Button onClick={() => void saveApp(selected)}>Save changes</Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
