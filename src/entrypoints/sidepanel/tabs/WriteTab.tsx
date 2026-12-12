import { useEffect, useRef, useState } from 'react';
import {
  Bell, BellOff, Copy, Crosshair, Eraser, ExternalLink, FileText, Globe, History, MessageCircleQuestion, RefreshCw, RotateCcw, Send, Sparkles,
  Trash2, Undo2, UserRound, WandSparkles,
} from 'lucide-react';
import { send } from '../../../messaging/client';
import { toDuxError } from '../../../shared/errors';
import { requestSiteAccess } from '../siteAccess';
import { captureHint } from '../../../features/capture/pageInfo';
import { MAX_LETTER_HISTORY, WriteDraftSchema, jobDescriptionOf, jobUrlOf, mergeQa, pushLetterVersion, type WriteDraft } from '../../../features/capture/draft';
import type { CaptureKind } from '../../../features/capture/types';
import { missingImportantSaveFields, type ImportantSaveField } from '../../../features/tracker/service';
import { STORAGE_KEYS } from '../../../shared/constants';
import { findModel, listModelOptions, resolveModel } from '../../../shared/models';
import { PROVIDERS, PROVIDER_INFO } from '../../../shared/providers';
import { APPLIED_VIA, type Application, type Settings } from '../../../storage/schema';
import { ASK_MAX_CHARS, LETTER_MAX_CHARS, clampAskMaxChars, clampLetterMaxChars, wordsForChars } from '../../../features/letters/types';
import {
  OVER_LIMIT_NOTICE, findNeedsPlaceholders, limitAdjustmentFor, postAsksSeveralQuestions, withAdjustedMaxChars,
} from '../../../features/letters/service';
import { Button, Card, CopyButton, IconButton, SectionLabel, SegmentedControl, Tag, Toggle, UrlField, openInNewTab, useToast } from '../../../ui/components';
import type { PageInfo } from '../usePageInfo';
import { FieldRow, SOURCE_LABEL, Warnings } from './CapturePreview';

const WORK_OPTIONS = ['', 'Remote', 'Hybrid', 'On-site'] as const;
/** Shown one after another on the Generate button so it is clear the AI is working. */
const GENERATE_STEPS = ['Reading the job…', 'Matching your experience…', 'Writing your letter…', 'Polishing the wording…'];
const REVISE_STEPS = ['Reading your request…', 'Rewriting…', 'Polishing the wording…'];
const ASK_STEPS = ['Reading the question…', 'Checking your profile…', 'Writing the answer…'];
const stepsFor = (busy: 'generate' | 'refine' | 'ask') => (busy === 'generate' ? GENERATE_STEPS : busy === 'refine' ? REVISE_STEPS : ASK_STEPS);
const EMPTY: WriteDraft = WriteDraftSchema.parse({});

/** Free-typing number box: no spinner, checked only on blur/Enter, with a range hint. */
function MaxCharsField({
  id, text, setText, commit, range, clamp, hint,
}: {
  id: string;
  text: string;
  setText: (v: string) => void;
  commit: () => void;
  range: { min: number; max: number; default: number };
  clamp: (v: unknown) => number;
  hint: string;
}) {
  const typed = Number(text);
  const outOfRange = text !== '' && (typed < range.min || typed > range.max);
  return (
    <div className="mt-3">
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted">Max characters</label>
      <div className={`dux-input-shell flex items-center rounded-xl bg-field pr-3 ${outOfRange ? '!border-accent' : ''}`}>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value.replace(/[^\d]/g, '').slice(0, 5))}
          onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          className="h-10 min-w-0 flex-1 bg-transparent px-3 text-sm outline-none"
          placeholder={String(range.default)}
          aria-describedby={`${id}-hint`}
        />
        <span className="shrink-0 text-xs text-muted">≈ {wordsForChars(clamp(text)).toLocaleString()} words</span>
      </div>
      <p id={`${id}-hint`} className={`mt-1 text-xs ${outOfRange ? 'text-accent' : 'text-muted'}`}>
        {outOfRange
          ? `Use ${range.min.toLocaleString()}–${range.max.toLocaleString()}. It will be set to ${clamp(text).toLocaleString()} when you leave this box.`
          : `${range.min.toLocaleString()}–${range.max.toLocaleString()} characters. ${hint}`}
      </p>
    </div>
  );
}
type WritePreferences = Settings['writePreferences'];

const pickWritePreferences = (d: WriteDraft): WritePreferences => ({
  tone: d.letterOptions.tone,
  length: d.letterOptions.length,
  model: d.letterOptions.model,
  additionalInstructions: d.letterOptions.emphasis,
  maxChars: clampLetterMaxChars(d.letterOptions.maxChars),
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
    maxChars: clampLetterMaxChars(prefs.maxChars),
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
  const hasLetter = !!(d.letterText.trim() || d.shortMessage.trim() || d.letterVersions.length || d.letterUsage || d.askAnswer.trim() || d.qa.length);
  return hasJob || hasRecruiter || hasLetter;
};

export function WriteTab({ page }: { page: PageInfo | null }) {
  const toast = useToast();
  const [draft, setDraft] = useState<WriteDraft>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<CaptureKind | null>(null);
  const [letterBusy, setLetterBusy] = useState<'generate' | 'refine' | 'ask' | null>(null);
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
  /** What the user is typing in Max characters; only checked and corrected when they leave the field. */
  const [maxCharsText, setMaxCharsText] = useState('');
  const [askMaxText, setAskMaxText] = useState('');
  /** Shown under the letter after DUX raised Max characters for this letter. */
  const [limitNotice, setLimitNotice] = useState<string | null>(null);
  const [busyStep, setBusyStep] = useState(0);
  const [notifyOnResult, setNotifyOnResult] = useState(true);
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
        letterOptions: { ...d.letterOptions, maxChars: clampLetterMaxChars(d.letterOptions.maxChars) },
        letterVersions: d.letterVersions.slice(-MAX_LETTER_HISTORY),
      };
      setDraft(fixed);
      void send('draft.save', fixed).catch(() => {});
    }).finally(() => setLoaded(true));
    void send('prefs.get').then((p) => setNotifyOnResult(p.notifyOnResult)).catch(() => {});
  }, []);

  useEffect(() => {
    setDisplayLetter(draft.letterText);
  }, [draft.letterText]);

  // Keep the Max characters box in step with the saved value (load, New application, synced preferences).
  useEffect(() => {
    setMaxCharsText(String(clampLetterMaxChars(draft.letterOptions.maxChars)));
  }, [draft.letterOptions.maxChars]);

  useEffect(() => {
    setAskMaxText(String(clampAskMaxChars(draft.askMaxChars)));
  }, [draft.askMaxChars]);

  // Cycle the busy label while the AI works.
  useEffect(() => {
    if (!letterBusy) return;
    setBusyStep(0);
    const steps = stepsFor(letterBusy);
    const timer = setInterval(() => setBusyStep((s) => Math.min(s + 1, steps.length - 1)), 2600);
    return () => clearInterval(timer);
  }, [letterBusy]);

  // Fresh draft: use saved Write preferences (portable through export/import and Airtable Config sync).
  useEffect(() => {
    if (!loaded || !settings || writePrefsHydrated.current) return;
    writePrefsHydrated.current = true;
    if (hasApplicationSpecificContent(draft)) return;
    const current = pickWritePreferences(draft);
    if (sameWritePreferences(current, settings.writePreferences)) return;
    update(applyWritePreferences(draft, settings.writePreferences));
  }, [loaded, settings, draft]);

  // Keep settings.writePreferences in sync with card 4 edits. Max characters is saved only in commitMaxChars, so a
  // limit DUX raised automatically for one letter never becomes the saved default.
  useEffect(() => {
    if (!loaded || !settings) return;
    const current = { ...pickWritePreferences(draft), maxChars: settings.writePreferences.maxChars };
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
        update(adjustLimitFor({
          ...draft,
          letterText: res.text,
          shortMessage: '',
          letterUsage: res.usage,
          letterVersions: pushLetterVersion(draft, { text: res.text, model: res.model, createdAt: res.createdAt, settings: { ...draft.letterOptions, model: res.model, action: 'generate' } }),
        }, res.text));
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
        update(adjustLimitFor({
          ...draft,
          letterText: res.text,
          shortMessage: '',
          letterUsage: res.usage,
          letterVersions: pushLetterVersion(draft, { text: res.text, model: res.model, createdAt: res.createdAt, settings: { ...draft.letterOptions, model: res.model, action: 'revise', instruction } }),
        }, res.text));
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

  /** Checks the typed Max characters only once the user is done typing (blur or Enter). */
  function commitMaxChars() {
    const next = clampLetterMaxChars(maxCharsText);
    setMaxCharsText(String(next));
    if (next !== draft.letterOptions.maxChars) {
      setLimitNotice(null);
      update({ ...draft, letterOptions: { ...draft.letterOptions, maxChars: next } });
    }
    if (settings && next !== settings.writePreferences.maxChars) {
      void send('settings.update', { writePreferences: { ...pickWritePreferences(draft), maxChars: next } }).then(setSettings).catch(() => {});
    }
  }

  /** The saved Max characters default (used when a new application starts). */
  const defaultMaxChars = () => clampLetterMaxChars(settings?.writePreferences.maxChars);

  /** Raises Max characters for this draft when a multi-question letter came back longer than the limit. */
  function adjustLimitFor(next: WriteDraft, letterText: string): WriteDraft {
    const adjustment = limitAdjustmentFor(letterText.length, clampLetterMaxChars(next.letterOptions.maxChars), jobDescriptionOf(next));
    setLimitNotice(adjustment.kind === 'adjusted' ? adjustment.notice : null);
    return withAdjustedMaxChars(next, adjustment);
  }

  function commitAskMax() {
    const next = clampAskMaxChars(askMaxText);
    setAskMaxText(String(next));
    if (next !== draft.askMaxChars) update({ ...draft, askMaxChars: next });
  }

  async function askAi() {
    const question = draft.askQuestion.trim();
    if (!question) {
      toast('Type a question first.', 'error');
      return;
    }
    setLetterBusy('ask');
    try {
      const res = await send('letter.ask', { draft, question, maxChars: clampAskMaxChars(draft.askMaxChars), model: draft.letterOptions.model });
      setDraft((d) => {
        const next = { ...d, askAnswer: res.text, askUsage: res.usage, qa: mergeQa(d.qa, [{ question, answer: res.text }]) };
        void send('draft.save', next).catch(() => {});
        return next;
      });
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    } finally {
      setLetterBusy(null);
    }
  }

  /** Edited answers also update the saved Q&A entry for the same question. */
  function editAnswer(text: string) {
    const question = draft.askQuestion.trim();
    update({ ...draft, askAnswer: text, qa: question && text.trim() ? mergeQa(draft.qa, [{ question, answer: text }]) : draft.qa });
  }

  function removeQa(index: number) {
    const before = draft.qa;
    update({ ...draft, qa: draft.qa.filter((_, i) => i !== index) });
    toast('Answer removed from this application.', 'success', {
      label: 'Undo',
      onClick: () => setDraft((d) => { const next = { ...d, qa: before }; void send('draft.save', next).catch(() => {}); return next; }),
    });
  }

  function clearAnswer() {
    const before = draft;
    update({ ...draft, askAnswer: '', askUsage: null });
    toast('Answer cleared.', 'success', { label: 'Undo', onClick: () => update(before) });
  }

  /** Empties the result box. History is kept, and the toast offers Undo. */
  function clearResult() {
    const before = draft;
    setDisplayLetter('');
    update({ ...draft, letterText: '', shortMessage: '', letterUsage: null });
    toast('Result cleared.', 'success', {
      label: 'Undo',
      onClick: () => {
        setDisplayLetter(before.letterText);
        update(before);
      },
    });
  }

  function clearCompanySummary() {
    const before = draft.companySummary;
    update({ ...draft, companySummary: '' });
    toast('Company summary cleared.', 'success', { label: 'Undo', onClick: () => setDraft((d) => { const next = { ...d, companySummary: before }; void send('draft.save', next).catch(() => {}); return next; }) });
  }

  async function toggleNotify(v: boolean) {
    setNotifyOnResult(v);
    try {
      const saved = await send('prefs.update', { notifyOnResult: v });
      setNotifyOnResult(saved.notifyOnResult);
    } catch (e) {
      setNotifyOnResult(!v);
      toast(toDuxError(e).message, 'error');
    }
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
  const maxChars = clampLetterMaxChars(draft.letterOptions.maxChars);
  const askMax = clampAskMaxChars(draft.askMaxChars);
  const isAsk = draft.mode === 'ask';
  const generating = letterBusy === 'generate';
  const asking = letterBusy === 'ask';
  const busySteps = stepsFor(letterBusy ?? 'generate');
  const letterWords = displayLetter.trim() ? displayLetter.trim().split(/\s+/).length : 0;
  const overLimit = displayLetter.length > maxChars;
  const letterNeeds = findNeedsPlaceholders(displayLetter);
  const showOverLimitNotice = !limitNotice && overLimit && postAsksSeveralQuestions(jobDescription);
  if (!loaded) return <div className="mt-4 h-24 animate-pulse rounded-2xl bg-neutral" aria-label="Loading" />;

  return (
    <div className="flex flex-col gap-3 pb-24 pt-2">
      <Card
        step={1}
        title="Job post"
        subtitle={job ? 'Check and edit the captured details.' : 'Capture the job you are viewing, or type the details by hand.'}
        action={hasJobContent && (
          <Button
            variant="ghost"
            size="sm"
            icon={<RotateCcw size={14} />}
            title="Clear this job and start a new one (your generate settings are kept)"
            onClick={() => {
              const keep = pickWritePreferences(draft);
              update({
                ...EMPTY,
                mode: draft.mode,
                askMaxChars: draft.askMaxChars,
                letterOptions: {
                  ...EMPTY.letterOptions,
                  tone: keep.tone,
                  length: keep.length,
                  model: keep.model,
                  emphasis: keep.additionalInstructions,
                  maxChars: defaultMaxChars(),
                },
              });
              setLimitNotice(null);
              setError(null);
              toast('Started a new application.');
            }}
          >
            New
          </Button>
        )}
      >
        <Button
          block
          onClick={() => capture('job')}
          disabled={!!jobHint}
          loading={busy === 'job'}
          icon={job ? <RefreshCw size={18} /> : <Crosshair size={18} />}
        >
          {busy === 'job' ? 'Capturing…' : job ? 'Recapture job' : 'Capture job'}
        </Button>
        {jobHint && <p className="mt-2 text-center text-xs text-muted">{jobHint}</p>}
        {error && (
          <div role="alert" className="mt-3 flex flex-col items-start gap-2 rounded-xl border border-danger/25 bg-danger/10 p-3">
            <p className="text-sm text-danger">{error.message}</p>
            {error.needsAccess && page?.domain && (
              <Button variant="secondary" size="sm" onClick={() => allowAndRetry(error.kind)}>
                Allow DUX on {page.domain}
              </Button>
            )}
          </div>
        )}

        <div className="mt-4 flex flex-col gap-3">
          {job && <Warnings items={job.warnings} />}
          <FieldRow label="Role" value={jobForm.roleTitle} source={job?.fields.roleTitle?.source} onChange={(v) => update({ ...draft, jobForm: { ...jobForm, roleTitle: v } })} />
          <FieldRow label="Company" value={jobForm.company} source={job?.fields.company?.source} onChange={(v) => update({ ...draft, jobForm: { ...jobForm, company: v } })} />
          <div className="grid grid-cols-2 gap-3">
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
          </div>

          <SectionLabel>Links</SectionLabel>
          <UrlField label="Job page URL" value={jobUrlOf(draft)} openLabel="Open job page" onChange={(v) => update({ ...draft, jobForm: { ...jobForm, jobUrl: v } })} />
          <UrlField label="Company website" value={jobForm.companyWebsite} openLabel="Open company website" onChange={(v) => update({ ...draft, jobForm: { ...jobForm, companyWebsite: v } })} />
          {(job || jobForm.companyProfileUrl) && (
            <UrlField
              label="Company profile"
              value={jobForm.companyProfileUrl}
              openLabel="Open company profile"
              hint={job?.fields.companyLink?.source ? SOURCE_LABEL[job.fields.companyLink.source] : undefined}
              onChange={(v) => update({ ...draft, jobForm: { ...jobForm, companyProfileUrl: v } })}
            />
          )}

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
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
              <Button
                variant="link"
                size="sm"
                icon={<Undo2 size={12} />}
                onClick={() => update({ ...draft, jobForm: { ...jobForm, description: job.mainText } })}
              >
                Reset to captured text
              </Button>
            )}
          </div>
        </div>
      </Card>

      <Card step={2} title="Recruiter" optional subtitle="Open the recruiter's LinkedIn profile, then capture it. Or type the details.">
        <Button
          variant="secondary"
          block
          onClick={() => capture('recruiter')}
          disabled={!!recHint}
          loading={busy === 'recruiter'}
          icon={<UserRound size={18} />}
        >
          {busy === 'recruiter' ? 'Capturing…' : recruiter ? 'Recapture recruiter' : 'Capture recruiter'}
        </Button>
        {recHint && <p className="mt-2 text-center text-xs text-muted">{recHint}</p>}

        <div className="mt-4 grid grid-cols-2 gap-3">
          <FieldRow label="Name" value={recruiterForm.name} source={recruiter?.fields.name?.source} onChange={(v) => update({ ...draft, recruiterForm: { ...recruiterForm, name: v } })} />
          <FieldRow label="Title" value={recruiterForm.title} source={recruiter?.fields.headline?.source} onChange={(v) => update({ ...draft, recruiterForm: { ...recruiterForm, title: v } })} />
        </div>
        <div className="mt-3">
          <UrlField label="Profile URL" value={recruiterForm.profileUrl} openLabel="Open recruiter profile" onChange={(v) => update({ ...draft, recruiterForm: { ...recruiterForm, profileUrl: v } })} />
        </div>
        {recruiter?.fields.currentCompany?.value && (
          <p className="mt-2 text-xs text-muted">Current company: {recruiter.fields.currentCompany.value}</p>
        )}
      </Card>

      <Card step={3} title="Company research" optional subtitle="Job capture often fills this already. For more, open the company's site (for example its About page) and summarize it.">
        <div className="flex items-center gap-2 rounded-xl border border-[var(--card-border)] bg-neutral px-3 py-2">
          <Globe size={16} className="shrink-0 text-muted" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-xs" title={draft.jobForm.companyWebsite}>
            {draft.jobForm.companyWebsite.trim() || <span className="text-muted">Add the company website in card 1</span>}
          </span>
          {onCompanySite && <span className="shrink-0 rounded-full bg-success/15 px-2 py-px text-[11px] font-medium text-success">You're here</span>}
          <IconButton size="sm" label="Open company website" disabled={!draft.jobForm.companyWebsite.trim()} onClick={() => openInNewTab(draft.jobForm.companyWebsite)} className="border-transparent bg-transparent">
            <ExternalLink size={14} strokeWidth={1.75} />
          </IconButton>
        </div>
        <Button
          variant="ai"
          block
          className="mt-3"
          onClick={runResearch}
          loading={researchBusy}
          disabled={!draft.jobForm.companyWebsite.trim() || !onCompanySite}
          icon={<Sparkles size={18} className={researchBusy ? 'animate-spin' : ''} />}
        >
          {researchBusy ? 'Summarizing this page…' : draft.companySummary ? 'Refresh research from this page' : 'Research company from this page'}
        </Button>
        {!onCompanySite && draft.jobForm.companyWebsite.trim() && (
          <p className="mt-2 text-center text-xs text-muted">Open the company website in the active tab to enable research.</p>
        )}
        <div className="mt-4">
          <div className="mb-1 flex items-center justify-between">
            <label htmlFor="company-summary" className="text-xs font-medium text-muted">Company summary</label>
            <Button variant="link" size="sm" icon={<Eraser size={12} />} onClick={clearCompanySummary} disabled={!draft.companySummary.trim()}>
              Clear
            </Button>
          </div>
          <textarea
            id="company-summary"
            rows={6}
            value={draft.companySummary}
            onChange={(e) => update({ ...draft, companySummary: e.target.value })}
            className={`w-full rounded-xl bg-field px-3 py-2 text-sm ${researchBusy ? 'opacity-60' : ''}`}
            placeholder="Summary appears here after research. You can edit it before generating the letter."
          />
          <div className="mt-2 border-t border-[var(--card-border)] pt-2">
            <Toggle
              checked={draft.includeCompanySummary}
              onChange={(v) => update({ ...draft, includeCompanySummary: v })}
              label="Use company summary in the letter"
              text="Use summary in the letter"
              hint="Off = the AI ignores this summary."
            />
          </div>
        </div>
      </Card>

      <Card
        step={4}
        title={isAsk ? 'Ask AI' : 'Generate letter'}
        subtitle={isAsk ? 'Answer an application question using your profile and this job.' : undefined}
      >
        <SegmentedControl
          label="What to write"
          value={draft.mode}
          onChange={(mode) => update({ ...draft, mode })}
          options={[
            { value: 'letter', label: 'Cover letter', icon: <FileText size={14} aria-hidden /> },
            { value: 'ask', label: 'Ask', icon: <MessageCircleQuestion size={14} aria-hidden /> },
          ]}
        />
        <div className="mt-3">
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
          {settings && !modelOptions.length && (
            <p className="mt-1 text-xs text-danger">Add a model in Settings → AI providers first.</p>
          )}
        </div>

        {isAsk ? (
          <>
            <div className="mt-3">
              <label htmlFor="ask-question" className="mb-1 block text-xs font-medium text-muted">Your question</label>
              <textarea
                id="ask-question"
                rows={4}
                value={draft.askQuestion}
                onChange={(e) => update({ ...draft, askQuestion: e.target.value })}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && draft.askQuestion.trim() && !letterBusy) void askAi(); }}
                className="w-full rounded-xl bg-field px-3 py-2 text-sm"
                placeholder={'Paste a question from the application form, for example:\n"How many years of experience do you have with React?"'}
              />
              <p className="mt-1 text-xs text-muted">Answers use only facts from your profile. If something is missing, DUX says so instead of guessing.</p>
            </div>
            <MaxCharsField
              id="ask-max-chars"
              text={askMaxText}
              setText={setAskMaxText}
              commit={commitAskMax}
              range={ASK_MAX_CHARS}
              clamp={clampAskMaxChars}
              hint="Many forms cap answers. Match their limit here."
            />
            <Button
              variant="ai"
              block
              className="mt-4 h-11"
              onClick={() => void askAi()}
              loading={asking}
              disabled={(letterBusy !== null && !asking) || !selectedModel || !draft.askQuestion.trim()}
              icon={<Sparkles size={18} className={asking ? 'animate-spin [animation-duration:2.5s]' : ''} />}
            >
              <span key={asking ? busyStep : 'idle'} className={asking ? 'dux-fade-in' : ''}>
                {asking ? ASK_STEPS[busyStep] : 'Ask AI'}
              </span>
            </Button>
          </>
        ) : (
          <>
            <MaxCharsField
              id="max-chars"
              text={maxCharsText}
              setText={setMaxCharsText}
              commit={commitMaxChars}
              range={LETTER_MAX_CHARS}
              clamp={clampLetterMaxChars}
              hint="Sign-off included. DUX never goes over it."
            />
            <div className="mt-3">
              <label htmlFor="emphasis" className="mb-1 block text-xs font-medium text-muted">Additional instructions <span className="font-normal">(optional)</span></label>
              <textarea
                id="emphasis"
                rows={3}
                value={draft.letterOptions.emphasis}
                onChange={(e) => update({ ...draft, letterOptions: { ...draft.letterOptions, emphasis: e.target.value } })}
                className="w-full rounded-xl bg-field px-3 py-2 text-sm"
                placeholder="Example: Mention my React migration project. Keep it warm."
              />
            </div>
            <Button
              variant="ai"
              block
              className="mt-4 h-11"
              onClick={generateLetter}
              loading={generating}
              disabled={(letterBusy !== null && !generating) || !selectedModel}
              icon={<Sparkles size={18} className={generating ? 'animate-spin [animation-duration:2.5s]' : ''} />}
            >
              <span key={generating ? busyStep : 'idle'} className={generating ? 'dux-fade-in' : ''}>
                {generating ? GENERATE_STEPS[busyStep] : draft.letterText ? 'Regenerate cover letter' : 'Generate cover letter'}
              </span>
            </Button>
          </>
        )}
      </Card>

      <Card
        step={5}
        title={isAsk ? 'Answer' : 'Result'}
        action={(
          <>
            <span className="inline-flex items-center gap-1.5 text-xs text-muted" title="Show a desktop notification when the result is ready">
              {notifyOnResult ? <Bell size={13} className="text-primary" aria-hidden /> : <BellOff size={13} aria-hidden />}
              Notify
              <Toggle checked={notifyOnResult} onChange={(v) => void toggleNotify(v)} label="Desktop notification when the result is ready" />
            </span>
            <span className="mx-0.5 h-4 w-px bg-[var(--card-border)]" aria-hidden />
            <Button
              variant="link"
              size="sm"
              icon={<Eraser size={12} />}
              onClick={isAsk ? clearAnswer : clearResult}
              disabled={!(isAsk ? draft.askAnswer : displayLetter).trim() || letterBusy !== null}
            >
              Clear
            </Button>
          </>
        )}
      >
        {letterBusy && (
          <div className="mb-3" role="status" aria-live="polite">
            <div className="dux-progress" />
            <p key={busyStep} className="dux-fade-in mt-2 flex items-center gap-1.5 text-xs font-medium text-secondary">
              <WandSparkles size={14} aria-hidden /> {busySteps[busyStep]}
            </p>
          </div>
        )}
        {!isAsk && (<>
        {generating ? (
          <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--card-border)] bg-field p-3" aria-hidden>
            {[92, 100, 85, 97, 60, 0, 95, 88, 70].map((w, i) => (
              w ? <div key={i} className="dux-skeleton h-3" style={{ width: `${w}%`, animationDelay: `${i * 80}ms` }} /> : <div key={i} className="h-1" />
            ))}
          </div>
        ) : (
          <textarea
            rows={12}
            value={displayLetter}
            onChange={(e) => {
              setDisplayLetter(e.target.value);
              update({ ...draft, letterText: e.target.value });
            }}
            readOnly={letterBusy !== null}
            aria-label="Cover letter"
            className={`w-full rounded-xl bg-field p-3 text-sm leading-relaxed transition-opacity ${letterBusy === 'refine' ? 'opacity-60' : ''}`}
            placeholder="Your letter will appear here."
          />
        )}
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 text-xs text-muted">
          <span className={overLimit ? 'text-accent' : ''}>
            {displayLetter.length.toLocaleString()} / {maxChars.toLocaleString()} chars · {letterWords.toLocaleString()} words
          </span>
          {draft.letterUsage && (
            <span title={`Input ${draft.letterUsage.inputTokens.toLocaleString()} tokens · Output ${draft.letterUsage.outputTokens.toLocaleString()} tokens`}>
              {(draft.letterUsage.inputTokens + draft.letterUsage.outputTokens).toLocaleString()} tokens · ~${draft.letterUsage.estimatedCostUsd.toFixed(4)}
            </span>
          )}
        </div>

        {!generating && (limitNotice || showOverLimitNotice || letterNeeds.length > 0) && (
          <div className="mt-2 flex flex-col gap-1" role="status">
            {limitNotice && <p className="rounded-xl bg-field px-3 py-2 text-xs text-muted">{limitNotice}</p>}
            {showOverLimitNotice && (
              <p className="rounded-xl bg-field px-3 py-2 text-xs text-muted">{OVER_LIMIT_NOTICE}</p>
            )}
            {letterNeeds.length > 0 && (
              <div className="rounded-xl bg-accent/15 px-3 py-2 text-xs text-ink">
                <Tag tone="accent">Fill in before sending</Tag>
                <ul className="mt-1 list-disc pl-4">
                  {letterNeeds.map((n) => <li key={n}>{n}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="mt-3 flex items-center justify-between gap-3">
          <CopyButton text={displayLetter} label="Copy letter" disabled={!displayLetter.trim() || letterBusy !== null} onCopied={() => toast('Copied.')} />
          <div className="inline-flex items-center gap-2 text-xs text-muted">
            <span>Sign-off</span>
            <Toggle checked={draft.includeSignOff} onChange={(v) => void toggleSignOff(v)} label="Include sign-off" disabled={letterBusy !== null} />
          </div>
        </div>

        <div className="mt-4 border-t border-[var(--card-border)] pt-3">
          <label htmlFor="revision" className="mb-1 block text-xs font-medium text-muted">Ask for changes</label>
          <div className="flex items-end gap-2">
            <textarea
              id="revision"
              rows={2}
              value={revisionInstruction}
              onChange={(e) => setRevisionInstruction(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && revisionInstruction.trim() && !letterBusy) void revise(revisionInstruction.trim());
              }}
              className="min-w-0 flex-1 resize-y rounded-xl bg-field px-3 py-2 text-sm"
              placeholder="Example: Make paragraph 2 more specific and don't mention the location."
            />
            <Button
              variant="ai"
              className="!h-10 shrink-0 !px-4"
              title="Apply revision (Ctrl+Enter)"
              aria-label="Apply revision"
              onClick={() => {
                const text = revisionInstruction.trim();
                if (text) void revise(text);
              }}
              loading={letterBusy === 'refine'}
              disabled={letterBusy === 'generate' || !displayLetter.trim() || !revisionInstruction.trim() || !selectedModel}
              icon={<Send size={16} className={letterBusy === 'refine' ? 'animate-pulse' : ''} />}
            >
              Apply
            </Button>
          </div>
        </div>

        {draft.letterVersions.length > 0 && (
          <details className="group mt-3 rounded-xl border border-[var(--card-border)] bg-neutral px-3 py-2">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-medium text-muted">
              <span className="inline-flex items-center gap-1.5"><History size={14} aria-hidden /> History ({draft.letterVersions.length}/{MAX_LETTER_HISTORY})</span>
              <Button
                variant="link"
                size="sm"
                icon={<Undo2 size={12} />}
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
                        : <Button size="sm" variant="secondary" className="shrink-0" disabled={letterBusy !== null} onClick={() => restoreVersion(i)}>Restore</Button>}
                    </div>
                  </li>
                );
              })}
            </ol>
            <p className="mt-2 text-xs text-muted">Keeps your last {MAX_LETTER_HISTORY} results. Restoring doesn't delete anything.</p>
          </details>
        )}
        </>)}
        {isAsk && (
          <>
            {asking ? (
              <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--card-border)] bg-field p-3" aria-hidden>
                {[95, 88, 100, 70].map((w, i) => <div key={i} className="dux-skeleton h-3" style={{ width: `${w}%`, animationDelay: `${i * 80}ms` }} />)}
              </div>
            ) : (
              <textarea
                rows={6}
                value={draft.askAnswer}
                onChange={(e) => editAnswer(e.target.value)}
                aria-label="Answer"
                className="w-full rounded-xl bg-field p-3 text-sm leading-relaxed"
                placeholder="Your answer will appear here."
              />
            )}
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 text-xs text-muted">
              <span className={draft.askAnswer.length > askMax ? 'text-accent' : ''}>
                {draft.askAnswer.length.toLocaleString()} / {askMax.toLocaleString()} chars
              </span>
              {draft.askUsage && (
                <span title={`Input ${draft.askUsage.inputTokens.toLocaleString()} tokens · Output ${draft.askUsage.outputTokens.toLocaleString()} tokens`}>
                  {(draft.askUsage.inputTokens + draft.askUsage.outputTokens).toLocaleString()} tokens · ~${draft.askUsage.estimatedCostUsd.toFixed(4)}
                </span>
              )}
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <CopyButton text={draft.askAnswer} label="Copy answer" disabled={!draft.askAnswer.trim() || letterBusy !== null} onCopied={() => toast('Copied.')} />
              <span className="text-xs text-muted">Saved to Q&amp;A on Save to tracker</span>
            </div>

            {draft.qa.length > 0 && (
              <details className="mt-3 rounded-xl border border-[var(--card-border)] bg-neutral px-3 py-2" open>
                <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-medium text-muted">
                  <MessageCircleQuestion size={14} aria-hidden /> Answered for this application ({draft.qa.length})
                </summary>
                <ol className="mt-2 flex flex-col gap-2">
                  {draft.qa.map((item, i) => (
                    <li key={`${item.question}-${i}`} className="rounded-lg border border-[var(--card-border)] bg-field px-2.5 py-2">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          className="min-w-0 cursor-pointer text-left text-xs font-medium hover:text-primary"
                          title="Show this answer above"
                          onClick={() => update({ ...draft, askQuestion: item.question, askAnswer: item.answer, askUsage: null })}
                        >
                          {item.question}
                        </button>
                        <div className="flex shrink-0 items-center gap-1">
                          <IconButton size="sm" label="Copy answer" onClick={() => void navigator.clipboard.writeText(item.answer).then(() => toast('Copied.'))}>
                            <Copy size={12} />
                          </IconButton>
                          <IconButton size="sm" tone="danger" label="Remove this answer" onClick={() => removeQa(i)}>
                            <Trash2 size={12} />
                          </IconButton>
                        </div>
                      </div>
                      <p className="mt-1 line-clamp-3 whitespace-pre-line text-xs text-muted">{item.answer}</p>
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </>
        )}
      </Card>

      <div className="sticky bottom-0 z-20 -mx-1 rounded-2xl border border-[var(--card-border)] bg-[var(--card)]/95 px-3 py-2 shadow-[var(--shadow)] backdrop-blur-md">
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 truncate text-xs text-muted">
            {!canSaveToTracker
              ? 'Add a role and company to save.'
              : draft.savedApplicationId ? 'In your tracker. Save again to update it.' : `${jobForm.company} · ${jobForm.roleTitle}`}
          </p>
          <Button className="shrink-0" onClick={() => void saveWithRules()} disabled={!canSaveToTracker}>
            {draft.savedApplicationId ? 'Update tracker' : 'Save to tracker'}
          </Button>
        </div>
      </div>

      {showSavePopup && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/30 p-3 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label="Save to tracker">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-[var(--radius-card)] border border-[var(--card-border)] bg-[var(--bg)] p-4 shadow-2xl [animation:toast-in_.2s_ease-out]">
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
              <Button onClick={() => void confirmSaveFromPopup()} loading={saveSubmitting}>{saveSubmitting ? 'Saving…' : 'Save now'}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}



