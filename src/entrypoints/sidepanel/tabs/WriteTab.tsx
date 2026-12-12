import { useEffect, useRef, useState } from 'react';
import { Copy, Crosshair, ExternalLink, History, RefreshCw, RotateCcw, Sparkles, Undo2, UserRound } from 'lucide-react';
import { send } from '../../../messaging/client';
import { toDuxError } from '../../../shared/errors';
import { requestSiteAccess } from '../siteAccess';
import { captureHint } from '../../../features/capture/pageInfo';
import { MAX_LETTER_HISTORY, WriteDraftSchema, jobDescriptionOf, jobUrlOf, pushLetterVersion, type WriteDraft } from '../../../features/capture/draft';
import type { CaptureKind } from '../../../features/capture/types';
import { missingImportantSaveFields, type ImportantSaveField } from '../../../features/tracker/service';
import { STORAGE_KEYS } from '../../../shared/constants';
import { findModel, listModelOptions, resolveModel } from '../../../shared/models';
import { PROVIDERS, PROVIDER_INFO } from '../../../shared/providers';
import { APPLIED_VIA, type Application, type Settings } from '../../../storage/schema';
import { Button, Card, Toggle, useToast } from '../../../ui/components';
import type { PageInfo } from '../usePageInfo';
import { FieldRow, SOURCE_LABEL, Warnings } from './CapturePreview';

const WORK_OPTIONS = ['', 'Remote', 'Hybrid', 'On-site'] as const;
const EMPTY: WriteDraft = WriteDraftSchema.parse({});
type WritePreferences = Settings['writePreferences'];

const pickWritePreferences = (d: WriteDraft): WritePreferences => ({
  tone: d.letterOptions.tone,
  length: d.letterOptions.length,
  model: d.letterOptions.model,
  additionalInstructions: d.letterOptions.emphasis,
  maxChars: d.letterOptions.maxChars ?? 800,
});

const sameWritePreferences = (a: WritePreferences, b: WritePreferences): boolean => (
  a.tone === b.tone
  && a.length === b.length
  && a.model === b.model
  && a.additionalInstructions === b.additionalInstructions
  && a.maxChars === b.maxChars
);

const applyWritePreferences = (d: WriteDraft, prefs: WritePreferences): WriteDraft => ({
  ...d,
  letterOptions: {
    ...d.letterOptions,
    tone: prefs.tone,
    length: prefs.length,
    model: prefs.model,
    emphasis: prefs.additionalInstructions,
    maxChars: prefs.maxChars,
  },
});

const hasApplicationSpecificContent = (d: WriteDraft): boolean => {
  const hasJob = !!(
    d.job
    || d.savedApplicationId
    || d.jobForm.roleTitle.trim()
    || d.jobForm.company.trim()
    || d.jobForm.location.trim()
    || d.jobForm.workType
    || d.jobForm.companyWebsite.trim()
    || d.jobForm.companyProfileUrl.trim()
    || (d.jobForm.description ?? '').trim()
    || (d.jobForm.jobUrl ?? '').trim()
  );
  const hasRecruiter = !!(
    d.recruiter
    || d.companyPage
    || d.recruiterForm.name.trim()
    || d.recruiterForm.title.trim()
    || d.recruiterForm.profileUrl.trim()
    || d.companySummary.trim()
  );
  const hasLetter = !!(d.letterText.trim() || d.shortMessage.trim() || d.letterVersions.length || d.letterUsage);
  return hasJob || hasRecruiter || hasLetter;
};

export function WriteTab({ page }: { page: PageInfo | null }) {
  const toast = useToast();
  const [draft, setDraft] = useState<WriteDraft>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<CaptureKind | null>(null);
  const [letterBusy, setLetterBusy] = useState<'generate' | 'refine' | null>(null);
  const [researchBusy, setResearchBusy] = useState(false);
  const [error, setError] = useState<{ message: string; needsAccess: boolean; kind: CaptureKind } | null>(null);
  const [revisionInstruction, setRevisionInstruction] = useState('');
  const [displayLetter, setDisplayLetter] = useState('');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [showSavePopup, setShowSavePopup] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'Saved' | 'Applied'>('Saved');
  const [saveStatusRequired, setSaveStatusRequired] = useState(true);
  const [saveCurrentStatus, setSaveCurrentStatus] = useState<Application['status']>('Saved');
  const [saveAppliedDate, setSaveAppliedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [saveContactEmail, setSaveContactEmail] = useState('');
  const [saveNotes, setSaveNotes] = useState('');
  const [saveAppliedVia, setSaveAppliedVia] = useState<Application['appliedVia'] | ''>('');
  const [saveCompanyWebsite, setSaveCompanyWebsite] = useState('');
  const [saveMissingFields, setSaveMissingFields] = useState<ImportantSaveField[]>([]);
  const [saveSubmitting, setSaveSubmitting] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const writePrefsHydrated = useRef(false);
  const lastWritePrefs = useRef<WritePreferences | null>(null);

  // Model list comes from Settings; refresh it when the user edits models there.
  useEffect(() => {
    const load = () => void send('settings.get').then(setSettings).catch(() => {});
    load();
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && STORAGE_KEYS.settings in changes) load();
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, []);

  useEffect(() => {
    void send('draft.get').then((d) => {
      const fixed = {
        ...d,
        letterOptions: (d.letterOptions.maxChars ?? 0) <= 0 ? { ...d.letterOptions, maxChars: 800 } : d.letterOptions,
        letterVersions: d.letterVersions.slice(-MAX_LETTER_HISTORY),
      };
      setDraft(fixed);
      void send('draft.save', fixed).catch(() => {});
    }).finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    setDisplayLetter(draft.letterText);
  }, [draft.letterText]);

  // Fresh draft: use saved Write preferences (portable through export/import and Airtable Config sync).
  useEffect(() => {
    if (!loaded || !settings || writePrefsHydrated.current) return;
    writePrefsHydrated.current = true;
    if (hasApplicationSpecificContent(draft)) return;
    const current = pickWritePreferences(draft);
    if (sameWritePreferences(current, settings.writePreferences)) return;
    update(applyWritePreferences(draft, settings.writePreferences));
  }, [loaded, settings, draft]);

  // Keep settings.writePreferences in sync with card 4 edits.
  useEffect(() => {
    if (!loaded || !settings) return;
    const current = pickWritePreferences(draft);
    if (!lastWritePrefs.current) {
      lastWritePrefs.current = current;
      return;
    }
    if (sameWritePreferences(current, lastWritePrefs.current)) return;
    lastWritePrefs.current = current;
    if (sameWritePreferences(current, settings.writePreferences)) return;
    void send('settings.update', { writePreferences: current }).then(setSettings).catch(() => {});
  }, [
    loaded,
    settings,
    draft.letterOptions.tone,
    draft.letterOptions.length,
    draft.letterOptions.model,
    draft.letterOptions.emphasis,
    draft.letterOptions.maxChars,
  ]);

  // Save edits shortly after they happen so nothing is lost if the panel closes.
  function update(next: WriteDraft) {
    setDraft(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void send('draft.save', next).catch(() => {}), 400);
  }

  function sameCompanySite(urlA: string, urlB: string): boolean {
    try {
      const a = new URL(urlA).hostname.toLowerCase().split('.');
      const b = new URL(urlB).hostname.toLowerCase().split('.');
      return a.slice(-2).join('.') === b.slice(-2).join('.');
    } catch {
      return false;
    }
  }

  function deriveCompanySummaryFromJobText(text: string): string {
    const compact = text.replace(/\r/g, '');
    const idx = compact.toLowerCase().indexOf('about the company');
    if (idx >= 0) {
      const section = compact.slice(idx + 'about the company'.length).trim();
      return section.slice(0, 900).trim();
    }
    return '';
  }

  async function capture(kind: CaptureKind) {
    setBusy(kind);
    setError(null);
    try {
      const res = await send('capture.run', { kind });
      if (kind === 'job') {
        const f = res.fields;
        const autoSummary = deriveCompanySummaryFromJobText(res.mainText);
        const layoutSummary = f.companySummary?.value ?? '';
        update({
          ...draft,
          job: res,
          jobForm: {
            roleTitle: f.roleTitle?.value ?? '',
            company: f.company?.value ?? '',
            location: f.location?.value ?? '',
            workType: (f.workType?.value ?? '') as WriteDraft['jobForm']['workType'],
            companyWebsite: f.companyWebsite?.value || page?.companyWebsite || '',
            companyProfileUrl: f.companyLink?.value || '',
            description: res.mainText,
            jobUrl: res.url,
          },
          // A different job page is a different application.
          savedApplicationId: res.url === jobUrlOf(draft) ? draft.savedApplicationId : '',
          recruiterForm: {
            name: f.recruiterName?.value || draft.recruiterForm.name,
            title: f.recruiterTitle?.value || draft.recruiterForm.title,
            profileUrl: f.recruiterProfileUrl?.value || draft.recruiterForm.profileUrl,
          },
          companySummary: draft.companySummary || layoutSummary || autoSummary,
        });
      } else {
        const f = res.fields;
        update({
          ...draft,
          recruiter: res,
          recruiterForm: { name: f.name?.value ?? '', title: f.headline?.value ?? '', profileUrl: res.url },
        });
      }
    } catch (e) {
      const err = toDuxError(e);
      setError({ message: err.message, needsAccess: err.code === 'no_access', kind });
    } finally {
      setBusy(null);
    }
  }

  // Asking for permission has to happen directly inside the click, before any await.
  async function allowAndRetry(kind: CaptureKind) {
    const granted = page ? await requestSiteAccess(page.url) : false;
    if (granted) await capture(kind);
    else setError({ message: 'Access was not granted. DUX can only read this page if you allow it.', needsAccess: true, kind });
  }

  function streamIn(text: string, done: () => void) {
    setDisplayLetter('');
    const words = text.split(/(\s+)/);
    let i = 0;
    const timer = setInterval(() => {
      i = Math.min(i + 5, words.length);
      setDisplayLetter(words.slice(0, i).join(''));
      if (i >= words.length) {
        clearInterval(timer);
        done();
      }
    }, 25);
  }

  async function generateLetter() {
    if (!jobDescriptionOf(draft).trim() && !draft.jobForm.roleTitle.trim() && !draft.jobForm.company.trim()) {
      toast('Capture a job or type the job details and description first.', 'error');
      return;
    }
    setLetterBusy('generate');
    try {
      const res = await send('letter.generate', { draft, options: draft.letterOptions });
      streamIn(res.text, () => {
        update({
          ...draft,
          letterText: res.text,
          shortMessage: '',
          letterUsage: res.usage,
          letterVersions: pushLetterVersion(draft, { text: res.text, model: res.model, createdAt: res.createdAt, settings: { ...draft.letterOptions, model: res.model, action: 'generate' } }),
        });
      });
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    } finally {
      setLetterBusy(null);
    }
  }

  async function revise(instruction: string) {
    const current = (displayLetter || draft.letterText).trim();
    if (!current) {
      toast('Generate a letter first.', 'error');
      return;
    }
    setLetterBusy('refine');
    try {
      const res = await send('letter.revise', { draft, options: draft.letterOptions, currentLetter: current, instruction });
      streamIn(res.text, () => {
        update({
          ...draft,
          letterText: res.text,
          shortMessage: '',
          letterUsage: res.usage,
          letterVersions: pushLetterVersion(draft, { text: res.text, model: res.model, createdAt: res.createdAt, settings: { ...draft.letterOptions, model: res.model, action: 'revise', instruction } }),
        });
      });
      setRevisionInstruction('');
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    } finally {
      setLetterBusy(null);
    }
  }

  /** The sign-off switch updates the current letter right away (DUX adds the signature locally, no AI call). */
  async function toggleSignOff(includeSignOff: boolean) {
    const current = displayLetter || draft.letterText;
    if (!current.trim()) {
      update({ ...draft, includeSignOff });
      return;
    }
    try {
      const { text } = await send('letter.applySignOff', { letterText: current, includeSignOff });
      setDisplayLetter(text);
      update({ ...draft, includeSignOff, letterText: text });
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    }
  }

  /** Puts an earlier result back as the current letter. History itself is kept, so you can move back and forth. */
  function restoreVersion(index: number) {
    const v = draft.letterVersions[index];
    if (!v) return;
    setDisplayLetter(v.text);
    update({ ...draft, letterText: v.text, shortMessage: '' });
    toast('Earlier version restored.');
  }

  async function copyText(text: string) {
    await navigator.clipboard.writeText(text);
    toast('Copied.');
  }

  function openInNewTab(raw: string) {
    const url = raw.trim();
    if (!url) return;
    const finalUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    void chrome.tabs.create({ url: finalUrl });
  }

  async function saveToTracker(save?: {
    status?: 'Saved' | 'Applied';
    appliedDate?: string;
    notes?: string;
    appliedVia?: Application['appliedVia'];
    contactEmail?: string;
    companyWebsite?: string;
  }) {
    try {
      const website = save?.companyWebsite?.trim() ?? '';
      const draftToSave = website && website !== draft.jobForm.companyWebsite
        ? { ...draft, jobForm: { ...draft.jobForm, companyWebsite: website } }
        : draft;
      const app = await send('tracker.upsertFromDraft', { draft: draftToSave, save });
      update({ ...draftToSave, savedApplicationId: app.id });
      toast(`Saved to tracker: ${app.company} · ${app.roleTitle}`);
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    }
  }

  async function findExistingApplication(): Promise<Application | undefined> {
    const list = await send('tracker.list');
    const url = jobUrlOf(draft);
    return (draft.savedApplicationId ? list.find((a) => a.id === draft.savedApplicationId) : undefined)
      ?? (url ? list.find((a) => a.jobUrl === url) : undefined);
  }

  function openSavePopup(existing?: Application) {
    const currentStatus = existing?.status ?? 'Saved';
    const defaultStatus: 'Saved' | 'Applied' = currentStatus === 'Applied' ? 'Applied' : 'Saved';
    const missing = missingImportantSaveFields({
      status: existing?.status,
      contactEmail: existing?.contactEmail,
      companyWebsite: draft.jobForm.companyWebsite || existing?.companyWebsite,
      notes: existing?.notes,
    });

    setSaveCurrentStatus(currentStatus);
    setSaveStatusRequired(missing.includes('status'));
    setSaveStatus(defaultStatus);
    setSaveAppliedDate(existing?.appliedDate || new Date().toISOString().slice(0, 10));
    setSaveContactEmail(existing?.contactEmail ?? '');
    setSaveNotes(existing?.notes ?? '');
    setSaveAppliedVia(existing?.appliedVia ?? '');
    setSaveCompanyWebsite(draft.jobForm.companyWebsite || existing?.companyWebsite || '');
    setSaveMissingFields(missing);
    setShowSavePopup(true);
  }

  async function confirmSaveFromPopup() {
    const effectiveStatus = saveStatusRequired ? saveStatus : saveCurrentStatus;
    if (saveStatusRequired && !saveStatus) return;
    setSaveSubmitting(true);
    try {
      await saveToTracker({
        status: saveStatusRequired ? saveStatus : undefined,
        appliedDate: effectiveStatus === 'Applied' ? (saveAppliedDate || undefined) : undefined,
        notes: saveMissingFields.includes('notes') ? (saveNotes.trim() || undefined) : undefined,
        contactEmail: saveMissingFields.includes('contactEmail') ? (saveContactEmail.trim() || undefined) : undefined,
        appliedVia: effectiveStatus === 'Applied' ? (saveAppliedVia || undefined) : undefined,
        companyWebsite: saveMissingFields.includes('companyWebsite') ? (saveCompanyWebsite.trim() || undefined) : undefined,
      });
      setShowSavePopup(false);
    } finally {
      setSaveSubmitting(false);
    }
  }

  async function saveWithRules() {
    if (!canSaveToTracker) return;
    const existing = await findExistingApplication();
    const missing = missingImportantSaveFields({
      status: existing?.status,
      contactEmail: existing?.contactEmail,
      companyWebsite: draft.jobForm.companyWebsite || existing?.companyWebsite,
      notes: existing?.notes,
    });
    if (missing.length) {
      openSavePopup(existing);
      return;
    }
    await saveToTracker();
  }

  async function runResearch() {
    const website = draft.jobForm.companyWebsite.trim();
    if (!website) {
      toast('Add a company website first.', 'error');
      return;
    }
    if (!page?.url || !sameCompanySite(page.url, website)) {
      toast('Open the company website page you want to summarize, then press Research company.', 'error');
      return;
    }
    const granted = await requestSiteAccess(page.url);
    if (!granted) {
      toast('DUX needs access to that company site before it can research it.', 'error');
      return;
    }
    setResearchBusy(true);
    try {
      const res = await send('research.activePage', {
        website,
        company: draft.jobForm.company,
        roleTitle: draft.jobForm.roleTitle,
        model: draft.letterOptions.model,
        maxChars: 12000,
      });
      update({ ...draft, companySummary: res.summary });
      toast('Company summary updated.');
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    } finally {
      setResearchBusy(false);
    }
  }

  const jobHint = page ? captureHint(page.pageType, 'job') : 'Checking this page…';
  const recHint = page ? captureHint(page.pageType, 'recruiter') : 'Checking this page…';
  const { job, recruiter, jobForm, recruiterForm } = draft;
  const jobDescription = jobDescriptionOf(draft);
  const jobWords = jobDescription.trim() ? jobDescription.trim().split(/\s+/).length : 0;
  const hasJobContent = !!(job || recruiter || jobForm.roleTitle || jobForm.company || jobDescription.trim() || draft.letterText);
  const history = draft.letterVersions.map((v, i) => ({ v, i })).reverse();
  const currentIndex = draft.letterVersions.map((v) => v.text).lastIndexOf(draft.letterText);
  const undoTarget = currentIndex > 0 ? currentIndex - 1 : currentIndex === -1 && draft.letterVersions.length ? draft.letterVersions.length - 1 : -1;
  const modelOptions = settings ? listModelOptions(settings.ai).filter((o) => o.config.id.trim()) : [];
  const selectedModel = settings ? resolveModel(settings.ai, draft.letterOptions.model, settings.defaultModel) : undefined;
  const onCompanySite = !!(page?.url && draft.jobForm.companyWebsite && sameCompanySite(page.url, draft.jobForm.companyWebsite));
  const canSaveToTracker = !!(draft.jobForm.company.trim() && draft.jobForm.roleTitle.trim());
  if (!loaded) return <div className="mt-4 h-24 animate-pulse rounded-2xl bg-neutral" aria-label="Loading" />;

  return (
    <div className="flex flex-col gap-3 pb-24 pt-2">
      <Card title="1. Job post">
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => capture('job')} disabled={!!jobHint || busy !== null} icon={job ? <RefreshCw size={18} /> : <Crosshair size={18} />}>
            {busy === 'job' ? 'Capturing…' : job ? 'Recapture' : 'Capture job'}
          </Button>
          {hasJobContent && (
            <Button
              variant="ghost"
              icon={<RotateCcw size={18} />}
              onClick={() => {
                const keep = pickWritePreferences(draft);
                update({
                  ...EMPTY,
                  letterOptions: {
                    ...EMPTY.letterOptions,
                    tone: keep.tone,
                    length: keep.length,
                    model: keep.model,
                    emphasis: keep.additionalInstructions,
                    maxChars: keep.maxChars,
                  },
                });
                setError(null);
                toast('Started a new application.');
              }}
            >
              New application
            </Button>
          )}
        </div>
        {jobHint && <p className="mt-2 text-xs text-muted">{jobHint}</p>}
        {error && (
          <div role="alert" className="mt-2 flex flex-col items-start gap-2">
            <p className="text-sm text-danger">{error.message}</p>
            {error.needsAccess && page?.domain && (
              <Button variant="secondary" onClick={() => allowAndRetry(error.kind)}>
                Allow DUX on {page.domain}
              </Button>
            )}
          </div>
        )}

        <p className="mt-3 text-xs text-muted">
          {job ? 'Check and edit the captured details.' : 'Not on LinkedIn or a job page? Type or paste the job details below instead.'}
        </p>
        <div className="mt-3 flex flex-col gap-3">
          {job && <Warnings items={job.warnings} />}
          <FieldRow label="Role" value={jobForm.roleTitle} source={job?.fields.roleTitle?.source} onChange={(v) => update({ ...draft, jobForm: { ...jobForm, roleTitle: v } })} />
          <FieldRow label="Company" value={jobForm.company} source={job?.fields.company?.source} onChange={(v) => update({ ...draft, jobForm: { ...jobForm, company: v } })} />
          <FieldRow label="Location" value={jobForm.location} source={job?.fields.location?.source} onChange={(v) => update({ ...draft, jobForm: { ...jobForm, location: v } })} />
          <div>
            <label htmlFor="f-work-type" className="mb-1 block text-xs font-medium text-muted">Work type</label>
            <select
              id="f-work-type"
              value={jobForm.workType}
              onChange={(e) => update({ ...draft, jobForm: { ...jobForm, workType: e.target.value as typeof jobForm.workType } })}
              className="h-10 w-full rounded-xl bg-field px-3 text-sm"
            >
              {WORK_OPTIONS.map((o) => <option key={o} value={o}>{o || 'Not set'}</option>)}
            </select>
          </div>
          <FieldRow label="Job page URL" value={jobUrlOf(draft)} onChange={(v) => update({ ...draft, jobForm: { ...jobForm, jobUrl: v } })} />
          <FieldRow label="Company website" value={jobForm.companyWebsite} onChange={(v) => update({ ...draft, jobForm: { ...jobForm, companyWebsite: v } })} />
          {(job || jobForm.companyProfileUrl) && (
            <FieldRow label="Company profile" value={jobForm.companyProfileUrl} source={job?.fields.companyLink?.source} onChange={(v) => update({ ...draft, jobForm: { ...jobForm, companyProfileUrl: v } })} />
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => openInNewTab(jobUrlOf(draft))} disabled={!jobUrlOf(draft).trim()} icon={<ExternalLink size={16} />}>
              Open job page
            </Button>
            <Button variant="ghost" onClick={() => openInNewTab(jobForm.companyWebsite)} disabled={!jobForm.companyWebsite.trim()} icon={<ExternalLink size={16} />}>
              Open company site
            </Button>
            <Button variant="ghost" onClick={() => openInNewTab(jobForm.companyProfileUrl)} disabled={!jobForm.companyProfileUrl.trim()} icon={<ExternalLink size={16} />}>
              Open company profile
            </Button>
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="f-job-description" className="text-xs font-medium text-muted">Job description</label>
              <span className="text-xs text-muted">
                {jobWords.toLocaleString()} words
                {job && jobForm.description === undefined ? ` · ${SOURCE_LABEL[job.mainTextSource]}` : ''}
                {job && jobForm.description !== undefined && jobForm.description !== job.mainText ? ' · edited' : ''}
              </span>
            </div>
            <textarea
              id="f-job-description"
              rows={8}
              value={jobDescription}
              onChange={(e) => update({ ...draft, jobForm: { ...jobForm, description: e.target.value } })}
              className="min-h-[120px] w-full resize-y rounded-xl bg-field px-3 py-2 text-sm"
              placeholder="Paste the job description here. This is what the AI reads to tailor your letter."
            />
            {job && jobForm.description !== undefined && jobForm.description !== job.mainText && (
              <button
                type="button"
                className="mt-1 text-xs text-primary hover:underline"
                onClick={() => update({ ...draft, jobForm: { ...jobForm, description: job.mainText } })}
              >
                Reset to captured text
              </button>
            )}
          </div>
        </div>
      </Card>

      <Card title="2. Extra details (optional)">
        <p className="mb-3 text-xs text-muted">
          Optional recruiter enrichment. Use this only when you want to capture recruiter name/title/profile.
        </p>
        <Button
          variant="secondary"
          onClick={() => capture('recruiter')}
          disabled={!!recHint || busy !== null}
          icon={<UserRound size={18} />}
        >
          {busy === 'recruiter' ? 'Capturing…' : 'Capture recruiter details'}
        </Button>
        {recHint && <p className="mt-2 text-xs text-muted">{recHint}</p>}

        <div className="mt-4 flex flex-col gap-3">
          <p className="text-xs font-medium text-muted">Recruiter details</p>
          <FieldRow label="Name" value={recruiterForm.name} source={recruiter?.fields.name?.source} onChange={(v) => update({ ...draft, recruiterForm: { ...recruiterForm, name: v } })} />
          <FieldRow label="Title" value={recruiterForm.title} source={recruiter?.fields.headline?.source} onChange={(v) => update({ ...draft, recruiterForm: { ...recruiterForm, title: v } })} />
          <FieldRow label="Profile URL" value={recruiterForm.profileUrl} onChange={(v) => update({ ...draft, recruiterForm: { ...recruiterForm, profileUrl: v } })} />
          <div className="flex justify-start">
            <Button
              variant="ghost"
              onClick={() => {
                if (!recruiterForm.profileUrl.trim()) { toast('No recruiter profile URL yet.', 'error'); return; }
                openInNewTab(recruiterForm.profileUrl);
              }}
              disabled={!recruiterForm.profileUrl.trim()}
              icon={<ExternalLink size={16} />}
            >
              Go to recruiter profile
            </Button>
          </div>
          {recruiter?.fields.currentCompany?.value && (
            <p className="text-xs text-muted">Current company: {recruiter.fields.currentCompany.value}</p>
          )}
        </div>
      </Card>

      <Card title="3. Company research (optional)">
        <p className="mb-2 text-xs text-muted">
          Job capture already tries to fill this from the LinkedIn post. If you need more, open a company page (for example About) and summarize the page you're viewing.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              if (!draft.jobForm.companyWebsite.trim()) { toast('Add a company website first.', 'error'); return; }
              void chrome.tabs.create({ url: /^https?:\/\//i.test(draft.jobForm.companyWebsite) ? draft.jobForm.companyWebsite : `https://${draft.jobForm.companyWebsite}` });
            }}
            disabled={!draft.jobForm.companyWebsite.trim()}
          >
            Go to site
          </Button>
          <Button onClick={runResearch} disabled={researchBusy || !draft.jobForm.companyWebsite.trim() || !onCompanySite} icon={<Sparkles size={18} />}>
            {researchBusy ? 'Researching…' : draft.companySummary ? 'Refresh company research' : 'Research company'}
          </Button>
        </div>
        {!onCompanySite && draft.jobForm.companyWebsite.trim() && (
          <p className="mt-2 text-xs text-muted">Research is enabled after the active tab is on this company site.</p>
        )}
        <div className="mt-3">
          <label htmlFor="company-summary" className="mb-1 block text-xs font-medium text-muted">Company summary</label>
          <textarea
            id="company-summary"
            rows={7}
            value={draft.companySummary}
            onChange={(e) => update({ ...draft, companySummary: e.target.value })}
            className="w-full rounded-xl bg-field px-3 py-2 text-sm"
            placeholder="Summary appears here after research. You can edit it before generating the letter."
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <div className="flex w-full items-center justify-between gap-2">
              <Button variant="ghost" onClick={() => update({ ...draft, companySummary: '' })} disabled={!draft.companySummary.trim()}>Clear summary</Button>
              <div className="inline-flex items-center gap-2 text-xs text-muted">
              <Toggle
                checked={draft.includeCompanySummary}
                onChange={(v) => update({ ...draft, includeCompanySummary: v })}
                label="Include company summary in prompt"
              />
              <span>Include company summary in prompt</span>
              </div>
            </div>
          </div>
        </div>
      </Card>

      <Card title="4. Generate letter">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="length" className="mb-1 block text-xs font-medium text-muted">Length</label>
            <select
              id="length"
              value={draft.letterOptions.length}
              onChange={(e) => update({ ...draft, letterOptions: { ...draft.letterOptions, length: e.target.value as WriteDraft['letterOptions']['length'] } })}
              className="h-10 w-full rounded-xl bg-field px-3 text-sm"
            >
              <option>Short</option>
              <option>Standard</option>
              <option>Detailed</option>
            </select>
          </div>
          <div>
            <label htmlFor="model" className="mb-1 block text-xs font-medium text-muted">Model</label>
            <select
              id="model"
              value={selectedModel?.ref ?? ''}
              onChange={(e) => update({ ...draft, letterOptions: { ...draft.letterOptions, model: e.target.value } })}
              className="h-10 w-full rounded-xl bg-field px-3 text-sm"
              disabled={!modelOptions.length}
            >
              {!modelOptions.length && <option value="">{settings ? 'No models yet' : 'Loading…'}</option>}
              {PROVIDERS.map((p) => {
                const list = modelOptions.filter((o) => o.provider === p);
                return list.length ? (
                  <optgroup key={p} label={PROVIDER_INFO[p].label}>
                    {list.map((o) => <option key={o.ref} value={o.ref}>{o.name}</option>)}
                  </optgroup>
                ) : null;
              })}
            </select>
          </div>
        </div>
        {settings && !modelOptions.length && (
          <p className="mt-2 text-xs text-danger">Add a model in Settings → AI providers to generate letters.</p>
        )}
        <div className="mt-3">
          <label htmlFor="emphasis" className="mb-1 block text-xs font-medium text-muted">Additional instructions (optional)</label>
          <textarea
            id="emphasis"
            rows={3}
            value={draft.letterOptions.emphasis}
            onChange={(e) => update({ ...draft, letterOptions: { ...draft.letterOptions, emphasis: e.target.value } })}
            className="w-full rounded-xl bg-field px-3 py-2 text-sm"
          />
        </div>
        <div className="mt-3">
          <label htmlFor="max-chars" className="mb-1 block text-xs font-medium text-muted">Max characters</label>
          <input
            id="max-chars"
            type="number"
            min={0}
            max={10000}
            value={draft.letterOptions.maxChars ?? 800}
            onChange={(e) => {
              const n = Number(e.target.value);
              update({ ...draft, letterOptions: { ...draft.letterOptions, maxChars: Number.isFinite(n) ? Math.max(200, Math.min(10000, Math.trunc(n))) : 800 } });
            }}
            className="h-10 w-full rounded-xl bg-field px-3 text-sm"
            placeholder="800"
          />
          <p className="mt-1 text-xs text-muted">DUX keeps the letter close to this count and never above it.</p>
        </div>
        <div className="mt-3">
          <Button onClick={generateLetter} disabled={letterBusy !== null || !selectedModel} icon={<Sparkles size={18} />}>
            {letterBusy === 'generate' ? 'Generating…' : draft.letterText ? 'Regenerate cover letter' : 'Generate cover letter'}
          </Button>
        </div>
      </Card>

      <Card title="5. Result">
        <textarea
          rows={12}
          value={displayLetter}
          onChange={(e) => {
            setDisplayLetter(e.target.value);
            update({ ...draft, letterText: e.target.value });
          }}
          className="w-full rounded-xl bg-field p-3 text-sm"
          placeholder="Your letter will appear here."
        />
        <p className="mt-1 text-xs text-muted">
          {displayLetter.length.toLocaleString()} chars ·
          {(displayLetter.trim() ? displayLetter.trim().split(/\s+/).length : 0).toLocaleString()} words
          {draft.letterUsage && ` · Input ${draft.letterUsage.inputTokens.toLocaleString()} · Output ${draft.letterUsage.outputTokens.toLocaleString()} · ~${draft.letterUsage.estimatedCostUsd.toFixed(4)} USD`}
        </p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <Button onClick={() => void copyText(displayLetter)} disabled={!displayLetter.trim()} icon={<Copy size={18} />}>Copy</Button>
          <div className="inline-flex items-center gap-2 text-xs text-muted">
            <span>Include sign-off</span>
            <Toggle
              checked={draft.includeSignOff}
              onChange={(v) => void toggleSignOff(v)}
              label="Include sign-off"
            />
          </div>
        </div>
        {draft.letterVersions.length > 0 && (
          <details className="mt-3 rounded-xl border border-[var(--card-border)] bg-neutral px-3 py-2">
            <summary className="flex cursor-pointer items-center justify-between gap-2 text-xs font-medium text-muted">
              <span className="inline-flex items-center gap-1.5"><History size={14} aria-hidden /> History ({draft.letterVersions.length}/{MAX_LETTER_HISTORY})</span>
              <Button
                className="h-7 px-3 text-xs"
                variant="ghost"
                icon={<Undo2 size={14} />}
                disabled={undoTarget < 0 || letterBusy !== null}
                onClick={(e) => { e.preventDefault(); restoreVersion(undoTarget); }}
              >
                Undo
              </Button>
            </summary>
            <ol className="mt-2 flex flex-col gap-2">
              {history.map(({ v, i }) => {
                const s = v.settings as { action?: string; instruction?: string };
                const isCurrent = i === currentIndex;
                const label = s.action === 'revise' ? `Revision: ${s.instruction ?? ''}` : 'Generated';
                return (
                  <li key={`${v.createdAt}-${i}`} className={`rounded-lg border px-2 py-1.5 ${isCurrent ? 'border-primary bg-primary/10' : 'border-[var(--card-border)] bg-field'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium" title={label}>{label}</p>
                        <p className="text-xs text-muted">
                          {new Date(v.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          {' · '}{(settings && findModel(settings.ai, v.model)?.name) || v.model.split(':').slice(1).join(':') || v.model}
                          {' · '}{v.text.length.toLocaleString()} chars
                        </p>
                      </div>
                      {isCurrent
                        ? <span className="shrink-0 text-xs font-medium text-primary">Current</span>
                        : <Button className="h-7 shrink-0 px-3 text-xs" variant="secondary" disabled={letterBusy !== null} onClick={() => restoreVersion(i)}>Restore</Button>}
                    </div>
                  </li>
                );
              })}
            </ol>
            <p className="mt-2 text-xs text-muted">Keeps your last {MAX_LETTER_HISTORY} results. Restoring doesn't delete anything.</p>
          </details>
        )}
        <div className="mt-3">
          <label htmlFor="revision" className="mb-1 block text-xs font-medium text-muted">Revision request (optional)</label>
          <div className="flex flex-col gap-2">
            <textarea
              id="revision"
              rows={3}
              value={revisionInstruction}
              onChange={(e) => setRevisionInstruction(e.target.value)}
              className="w-full rounded-xl bg-field px-3 py-2 text-sm"
              placeholder="Example: Make paragraph 2 more specific and don't mention the location."
            />
            <div className="flex justify-center">
              <Button
                variant="secondary"
                onClick={() => {
                  const text = revisionInstruction.trim();
                  if (text) void revise(text);
                }}
                disabled={letterBusy !== null || !displayLetter.trim() || !revisionInstruction.trim() || !selectedModel}
              >
                {letterBusy === 'refine' ? 'Applying…' : 'Apply revision'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      <div className="sticky bottom-0 z-20 -mx-1 rounded-xl border border-[var(--card-border)] bg-[var(--card)]/95 p-2 shadow-[var(--shadow)] backdrop-blur-md">
        <div className="flex justify-center">
          <Button
            className="bg-gradient-to-r from-tertiary to-secondary text-white hover:brightness-110"
            onClick={() => void saveWithRules()}
            disabled={!canSaveToTracker}
          >
            {draft.savedApplicationId ? 'Update application' : 'Save to tracker'}
          </Button>
        </div>
      </div>

      {showSavePopup && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/25 p-3">
          <div className="w-full max-w-md rounded-[var(--radius-card)] border border-[var(--card-border)] bg-[var(--card)] p-4 shadow-[var(--shadow)] backdrop-blur-md">
            <h3 className="text-sm font-semibold">Save to tracker</h3>
            <p className="mt-1 text-xs text-muted">Choose how this application should be saved.</p>

            <div className="mt-3 flex flex-col gap-3">
              {saveStatusRequired && (
                <div>
                  <label htmlFor="save-status" className="mb-1 block text-xs font-medium text-muted">Status</label>
                  <select
                    id="save-status"
                    value={saveStatus}
                    onChange={(e) => setSaveStatus(e.target.value as 'Saved' | 'Applied')}
                    className="h-10 w-full rounded-xl bg-field px-3 text-sm"
                  >
                    <option value="Saved">Save for later</option>
                    <option value="Applied">Applied</option>
                  </select>
                </div>
              )}

              {!saveStatusRequired && (
                <p className="rounded-lg bg-field px-3 py-2 text-xs text-muted">Current status: {saveCurrentStatus}</p>
              )}

              {(saveStatusRequired ? saveStatus : saveCurrentStatus) === 'Applied' && (
                <div>
                  <label htmlFor="save-applied-date" className="mb-1 block text-xs font-medium text-muted">Applied date</label>
                  <input
                    id="save-applied-date"
                    type="date"
                    value={saveAppliedDate}
                    onChange={(e) => setSaveAppliedDate(e.target.value)}
                    className="h-10 w-full rounded-xl bg-field px-3 text-sm"
                  />
                </div>
              )}

              {saveMissingFields.includes('contactEmail') && (
                <div>
                  <label htmlFor="save-contact-email" className="mb-1 block text-xs font-medium text-muted">Contact email</label>
                  <input
                    id="save-contact-email"
                    type="email"
                    value={saveContactEmail}
                    onChange={(e) => setSaveContactEmail(e.target.value)}
                    className="h-10 w-full rounded-xl bg-field px-3 text-sm"
                    placeholder="name@email.com"
                  />
                </div>
              )}

              {saveMissingFields.includes('notes') && (
                <div>
                  <label htmlFor="save-notes" className="mb-1 block text-xs font-medium text-muted">Notes</label>
                  <textarea
                    id="save-notes"
                    rows={3}
                    value={saveNotes}
                    onChange={(e) => setSaveNotes(e.target.value)}
                    className="w-full rounded-xl bg-field px-3 py-2 text-sm"
                    placeholder="Optional notes"
                  />
                </div>
              )}

              {(saveStatusRequired ? saveStatus : saveCurrentStatus) === 'Applied' && (
                <div>
                  <label htmlFor="save-applied-via" className="mb-1 block text-xs font-medium text-muted">Applied via</label>
                  <select
                    id="save-applied-via"
                    value={saveAppliedVia}
                    onChange={(e) => setSaveAppliedVia((e.target.value || '') as Application['appliedVia'] | '')}
                    className="h-10 w-full rounded-xl bg-field px-3 text-sm"
                  >
                    <option value="">Not set</option>
                    {APPLIED_VIA.map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </div>
              )}

              {saveMissingFields.includes('companyWebsite') && (
                <div>
                  <label htmlFor="save-company-website" className="mb-1 block text-xs font-medium text-muted">Company website</label>
                  <input
                    id="save-company-website"
                    type="text"
                    value={saveCompanyWebsite}
                    onChange={(e) => setSaveCompanyWebsite(e.target.value)}
                    className="h-10 w-full rounded-xl bg-field px-3 text-sm"
                    placeholder="https://company.com"
                  />
                </div>
              )}
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setShowSavePopup(false)} disabled={saveSubmitting}>Cancel</Button>
              <Button onClick={() => void confirmSaveFromPopup()} disabled={saveSubmitting}>{saveSubmitting ? 'Saving…' : 'Save now'}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}



