import { useEffect, useRef, useState } from 'react';
import { Building2, Copy, Crosshair, RefreshCw, RotateCcw, Sparkles, UserRound } from 'lucide-react';
import { send } from '../../../messaging/client';
import { toDuxError } from '../../../shared/errors';
import { requestSiteAccess } from '../siteAccess';
import { captureHint, contactKind } from '../../../features/capture/pageInfo';
import { WriteDraftSchema, type WriteDraft } from '../../../features/capture/draft';
import type { CaptureKind } from '../../../features/capture/types';
import { MODELS } from '../../../shared/constants';
import { Button, Card, useToast } from '../../../ui/components';
import type { PageInfo } from '../usePageInfo';
import { FieldRow, TextPreview, Warnings } from './CapturePreview';

const WORK_OPTIONS = ['', 'Remote', 'Hybrid', 'On-site'] as const;
const EMPTY: WriteDraft = WriteDraftSchema.parse({});

export function WriteTab({ page }: { page: PageInfo | null }) {
  const toast = useToast();
  const [draft, setDraft] = useState<WriteDraft>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<CaptureKind | null>(null);
  const [letterBusy, setLetterBusy] = useState<'generate' | 'refine' | 'short' | null>(null);
  const [researchBusy, setResearchBusy] = useState(false);
  const [error, setError] = useState<{ message: string; needsAccess: boolean; kind: CaptureKind } | null>(null);
  const [refineInstruction, setRefineInstruction] = useState('');
  const [displayLetter, setDisplayLetter] = useState('');
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    void send('draft.get').then((d) => setDraft(d)).finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    setDisplayLetter(draft.letterText);
  }, [draft.letterText]);

  // Save edits shortly after they happen so nothing is lost if the panel closes.
  function update(next: WriteDraft) {
    setDraft(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void send('draft.save', next).catch(() => {}), 400);
  }

  async function capture(kind: CaptureKind) {
    setBusy(kind);
    setError(null);
    try {
      const res = await send('capture.run', { kind });
      if (kind === 'job') {
        const f = res.fields;
        update({
          ...draft,
          job: res,
          jobForm: {
            roleTitle: f.roleTitle?.value ?? '',
            company: f.company?.value ?? '',
            location: f.location?.value ?? '',
            workType: (f.workType?.value ?? '') as WriteDraft['jobForm']['workType'],
            companyWebsite: f.companyWebsite?.value || page?.companyWebsite || '',
          },
          recruiterForm: {
            name: f.recruiterName?.value || draft.recruiterForm.name,
            title: f.recruiterTitle?.value || draft.recruiterForm.title,
            profileUrl: f.recruiterProfileUrl?.value || draft.recruiterForm.profileUrl,
          },
        });
      } else if (kind === 'company') {
        const f = res.fields;
        // Fill the job card's company details only where they are still empty, so edits are never overwritten.
        update({
          ...draft,
          companyPage: res,
          jobForm: {
            ...draft.jobForm,
            company: draft.jobForm.company || f.name?.value || '',
            companyWebsite: draft.jobForm.companyWebsite || f.website?.value || '',
          },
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
    if (!draft.job?.mainText && !draft.jobForm.roleTitle && !draft.jobForm.company) {
      toast('Capture a job first so DUX has context.', 'error');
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
          letterVersions: [...draft.letterVersions, { text: res.text, model: res.model, createdAt: res.createdAt, settings: { ...draft.letterOptions, action: 'generate' } }],
        });
      });
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    } finally {
      setLetterBusy(null);
    }
  }

  async function refine(action: string) {
    const base = displayLetter || draft.letterText;
    if (!base.trim()) {
      toast('Generate a letter first.', 'error');
      return;
    }
    setLetterBusy('refine');
    try {
      const res = await send('letter.refine', { currentLetter: base, instruction: action, options: draft.letterOptions });
      streamIn(res.text, () => {
        update({
          ...draft,
          letterText: res.text,
          letterUsage: res.usage,
          letterVersions: [...draft.letterVersions, { text: res.text, model: res.model, createdAt: res.createdAt, settings: { ...draft.letterOptions, action } }],
        });
      });
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    } finally {
      setLetterBusy(null);
    }
  }

  async function makeShortMessage() {
    const base = displayLetter || draft.letterText;
    if (!base.trim()) {
      toast('Generate a letter first.', 'error');
      return;
    }
    setLetterBusy('short');
    try {
      const res = await send('letter.shortMessage', { letterText: base, model: draft.letterOptions.model });
      update({ ...draft, shortMessage: res.text });
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    } finally {
      setLetterBusy(null);
    }
  }

  async function copyText(text: string) {
    await navigator.clipboard.writeText(text);
    toast('Copied.');
  }

  async function runResearch() {
    const website = draft.jobForm.companyWebsite.trim();
    if (!website) {
      toast('Add a company website first.', 'error');
      return;
    }
    const granted = await requestSiteAccess(website);
    if (!granted) {
      toast('DUX needs access to that company site before it can research it.', 'error');
      return;
    }
    setResearchBusy(true);
    try {
      const res = await send('research.company', {
        website,
        company: draft.jobForm.company,
        roleTitle: draft.jobForm.roleTitle,
        model: draft.letterOptions.model,
        maxUses: 3,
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
  const contact = page ? contactKind(page.pageType) : 'recruiter';
  const recHint = page ? captureHint(page.pageType, contact) : 'Checking this page…';
  const { job, recruiter, companyPage, jobForm, recruiterForm } = draft;
  if (!loaded) return <div className="mt-4 h-24 animate-pulse rounded-2xl bg-neutral" aria-label="Loading" />;

  return (
    <div className="flex flex-col gap-3 pt-2">
      <Card title="1. Job post">
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => capture('job')} disabled={!!jobHint || busy !== null} icon={job ? <RefreshCw size={18} /> : <Crosshair size={18} />}>
            {busy === 'job' ? 'Capturing…' : job ? 'Recapture' : 'Capture job'}
          </Button>
          {(job || recruiter || companyPage) && (
            <Button variant="ghost" icon={<RotateCcw size={18} />} onClick={() => { update(EMPTY); setError(null); toast('Started a new application.'); }}>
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

        {job && (
          <div className="mt-4 flex flex-col gap-3">
            <Warnings items={job.warnings} />
            <FieldRow label="Role" value={jobForm.roleTitle} source={job.fields.roleTitle?.source} onChange={(v) => update({ ...draft, jobForm: { ...jobForm, roleTitle: v } })} />
            <FieldRow label="Company" value={jobForm.company} source={job.fields.company?.source} onChange={(v) => update({ ...draft, jobForm: { ...jobForm, company: v } })} />
            <FieldRow label="Location" value={jobForm.location} source={job.fields.location?.source} onChange={(v) => update({ ...draft, jobForm: { ...jobForm, location: v } })} />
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
            <FieldRow label="Company website" value={jobForm.companyWebsite} onChange={(v) => update({ ...draft, jobForm: { ...jobForm, companyWebsite: v } })} />
            <TextPreview capture={job} />
          </div>
        )}
      </Card>

      <Card title="2. Extra details (optional)">
        <p className="mb-3 text-xs text-muted">
          You do not need this step for basics. Job capture already fills most details. Use this only to add missing recruiter or company details.
        </p>

        {(job?.fields.company?.value || job?.fields.companyLink?.value || job?.fields.recruiterName?.value || job?.fields.recruiterProfileUrl?.value) && (
          <div className="mb-3 flex flex-col gap-1 rounded-xl bg-neutral p-3 text-xs">
            <p className="font-medium text-muted">Found on this job post</p>
            {job?.fields.company?.value && <p>Company: {job.fields.company.value}</p>}
            {job?.fields.companyLink?.value && <p>Company profile: {job.fields.companyLink.value}</p>}
            {job?.fields.recruiterName?.value && <p>Recruiter: {job.fields.recruiterName.value}</p>}
            {job?.fields.recruiterProfileUrl?.value && <p>Recruiter profile: {job.fields.recruiterProfileUrl.value}</p>}
          </div>
        )}
        <Button
          variant="secondary"
          onClick={() => capture(contact)}
          disabled={!!recHint || busy !== null}
          icon={contact === 'company' ? <Building2 size={18} /> : <UserRound size={18} />}
        >
          {busy === contact ? 'Capturing…' : contact === 'company' ? 'Capture company details' : 'Capture recruiter details'}
        </Button>
        {recHint && <p className="mt-2 text-xs text-muted">{recHint}</p>}

        {companyPage && (
          <div className="mt-4 flex flex-col gap-2 rounded-xl bg-neutral p-3">
            <p className="text-sm font-semibold">{companyPage.fields.name?.value || 'Company page captured'}</p>
            {companyPage.fields.tagline?.value && <p className="text-xs">{companyPage.fields.tagline.value}</p>}
            {companyPage.fields.details?.value && <p className="text-xs text-muted">{companyPage.fields.details.value}</p>}
            <p className="text-xs text-muted">
              {companyPage.fields.website?.value
                ? `Website ${companyPage.fields.website.value} was added to the job card if it was empty.`
                : 'No website was found on this page. Add it in the job card above if you want it.'}
            </p>
            <TextPreview capture={companyPage} />
          </div>
        )}

        <div className="mt-4 flex flex-col gap-3">
          <p className="text-xs font-medium text-muted">Recruiter details</p>
          <FieldRow label="Name" value={recruiterForm.name} source={recruiter?.fields.name?.source} onChange={(v) => update({ ...draft, recruiterForm: { ...recruiterForm, name: v } })} />
          <FieldRow label="Title" value={recruiterForm.title} source={recruiter?.fields.headline?.source} onChange={(v) => update({ ...draft, recruiterForm: { ...recruiterForm, title: v } })} />
          <FieldRow label="Profile URL" value={recruiterForm.profileUrl} onChange={(v) => update({ ...draft, recruiterForm: { ...recruiterForm, profileUrl: v } })} />
          {recruiter?.fields.currentCompany?.value && (
            <p className="text-xs text-muted">Current company: {recruiter.fields.currentCompany.value}</p>
          )}
        </div>
      </Card>

      <Card title="3. Company research (optional)">
        <p className="mb-2 text-xs text-muted">
          This reads the company's own public website (homepage/about/careers) and saves a short summary for better company-specific letters.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={runResearch} disabled={researchBusy || !draft.jobForm.companyWebsite.trim()} icon={<Sparkles size={18} />}>
            {researchBusy ? 'Researching…' : draft.companySummary ? 'Refresh company research' : 'Research company'}
          </Button>
        </div>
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
        </div>
      </Card>

      <Card title="4. Generate letter">
        <div className="mb-3 grid grid-cols-2 gap-2">
          {(['Professional', 'Warm', 'Confident', 'Concise'] as const).map((tone) => (
            <button
              key={tone}
              onClick={() => update({ ...draft, letterOptions: { ...draft.letterOptions, tone } })}
              className={`h-9 rounded-xl text-xs font-medium ${draft.letterOptions.tone === tone ? 'bg-primary/20 text-primary' : 'bg-field text-ink'}`}
            >
              {tone}
            </button>
          ))}
        </div>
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
              value={draft.letterOptions.model}
              onChange={(e) => update({ ...draft, letterOptions: { ...draft.letterOptions, model: e.target.value } })}
              className="h-10 w-full rounded-xl bg-field px-3 text-sm"
            >
              <option value={MODELS.haiku}>{MODELS.haiku}</option>
              <option value={MODELS.sonnet}>{MODELS.sonnet}</option>
            </select>
          </div>
        </div>
        <div className="mt-3">
          <label htmlFor="effort" className="mb-1 block text-xs font-medium text-muted">Effort</label>
          <select
            id="effort"
            value={draft.letterOptions.effort}
            onChange={(e) => update({ ...draft, letterOptions: { ...draft.letterOptions, effort: e.target.value as WriteDraft['letterOptions']['effort'] } })}
            className="h-10 w-full rounded-xl bg-field px-3 text-sm"
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </div>
        <div className="mt-3">
          <label htmlFor="emphasis" className="mb-1 block text-xs font-medium text-muted">What to emphasise (optional)</label>
          <textarea
            id="emphasis"
            rows={3}
            value={draft.letterOptions.emphasis}
            onChange={(e) => update({ ...draft, letterOptions: { ...draft.letterOptions, emphasis: e.target.value } })}
            className="w-full rounded-xl bg-field px-3 py-2 text-sm"
          />
        </div>
        <div className="mt-3">
          <Button onClick={generateLetter} disabled={letterBusy !== null} icon={<Sparkles size={18} />}>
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
          {(displayLetter.trim() ? displayLetter.trim().split(/\s+/).length : 0).toLocaleString()} words
          {draft.letterUsage && ` · Input ${draft.letterUsage.inputTokens.toLocaleString()} · Output ${draft.letterUsage.outputTokens.toLocaleString()} · ~${draft.letterUsage.estimatedCostUsd.toFixed(4)} USD`}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => void copyText(displayLetter)} disabled={!displayLetter.trim()} icon={<Copy size={18} />}>Copy</Button>
          <Button variant="secondary" onClick={() => void refine('Make this shorter while keeping the strongest evidence.') } disabled={letterBusy !== null || !displayLetter.trim()}>Shorter</Button>
          <Button variant="secondary" onClick={() => void refine('Make this more formal.') } disabled={letterBusy !== null || !displayLetter.trim()}>More formal</Button>
          <Button variant="secondary" onClick={() => void refine('Make this warmer and friendlier.') } disabled={letterBusy !== null || !displayLetter.trim()}>Warmer</Button>
          <Button variant="ghost" onClick={makeShortMessage} disabled={letterBusy !== null || !displayLetter.trim()}>
            {letterBusy === 'short' ? 'Working…' : 'Short message version'}
          </Button>
        </div>
        <div className="mt-3">
          <label htmlFor="refine" className="mb-1 block text-xs font-medium text-muted">Tell Claude what to change</label>
          <div className="flex gap-2">
            <input
              id="refine"
              value={refineInstruction}
              onChange={(e) => setRefineInstruction(e.target.value)}
              className="h-10 flex-1 rounded-xl bg-field px-3 text-sm"
              placeholder="Example: Make paragraph 2 stronger with measurable impact."
            />
            <Button variant="secondary" onClick={() => { void refine(refineInstruction || 'Improve clarity and flow.'); setRefineInstruction(''); }} disabled={letterBusy !== null || !displayLetter.trim()}>
              Apply
            </Button>
          </div>
        </div>
        {draft.shortMessage && (
          <div className="mt-3 rounded-xl bg-neutral p-3">
            <p className="mb-1 text-xs font-medium text-muted">Short message</p>
            <p className="text-sm">{draft.shortMessage}</p>
            <p className="mt-1 text-xs text-muted">{draft.shortMessage.length}/300</p>
            <Button className="mt-2" variant="ghost" onClick={() => void copyText(draft.shortMessage)} icon={<Copy size={16} />}>Copy message</Button>
          </div>
        )}
      </Card>
    </div>
  );
}



