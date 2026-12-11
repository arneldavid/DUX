import { useEffect, useRef, useState } from 'react';
import { Copy, Crosshair, RefreshCw, RotateCcw, Sparkles, UserRound } from 'lucide-react';
import { send } from '../../../messaging/client';
import { toDuxError } from '../../../shared/errors';
import { requestSiteAccess } from '../siteAccess';
import { captureHint } from '../../../features/capture/pageInfo';
import { WriteDraftSchema, type WriteDraft } from '../../../features/capture/draft';
import type { CaptureKind } from '../../../features/capture/types';
import { MODELS } from '../../../shared/constants';
import { Button, Card, Toggle, useToast } from '../../../ui/components';
import type { PageInfo } from '../usePageInfo';
import { FieldRow, TextPreview, Warnings } from './CapturePreview';

const WORK_OPTIONS = ['', 'Remote', 'Hybrid', 'On-site'] as const;
const EMPTY: WriteDraft = WriteDraftSchema.parse({});

function escRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function enforceRevisionInstruction(text: string, instruction: string, draft: WriteDraft): string {
  const note = instruction.toLowerCase().replace(/[’']/g, "'");
  let out = text;

  const dropCompany = /(do not|don't|dont|without|remove|omit)\s+.*(company|company name|employer)/.test(note);
  const dropLocation = /(do not|don't|dont|without|remove|omit)\s+.*(location|city|country|region)/.test(note);

  if (dropCompany && draft.jobForm.company.trim()) {
    const company = draft.jobForm.company.trim();
    out = out
      .replace(new RegExp(`\\b${escRegExp(company)}\\b`, 'gi'), '')
      .replace(new RegExp(`\\bat\\s+${escRegExp(company)}\\b`, 'gi'), '')
      .replace(new RegExp(`\\bfor\\s+${escRegExp(company)}\\b`, 'gi'), '')
      .replace(/\s{2,}/g, ' ');
  }
  if (dropLocation && draft.jobForm.location.trim()) {
    const location = draft.jobForm.location.trim();
    out = out.replace(new RegExp(`\\b${escRegExp(location)}\\b`, 'gi'), '');
    for (const token of location.split(',').map((t) => t.trim()).filter((t) => t.length >= 3)) {
      out = out.replace(new RegExp(`\\b${escRegExp(token)}\\b`, 'gi'), '');
    }
    out = out
      .replace(/\(\s*[,;:-]?\s*\)/g, '')
      .replace(/\bin\s*[,;:-]?\s*(?=[).,]|$)/gi, '')
      .replace(/\s{2,}/g, ' ');
  }

  return out
    .replace(/\s+,/g, ',')
    .replace(/\s+\./g, '.')
    .replace(/[ ]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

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
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    void send('draft.get').then((d) => {
      const fixed = (d.letterOptions.maxChars ?? 0) <= 0 ? { ...d, letterOptions: { ...d.letterOptions, maxChars: 800 } } : d;
      setDraft(fixed);
      void send('draft.save', fixed).catch(() => {});
    }).finally(() => setLoaded(true));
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
          },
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
    if (!(displayLetter || draft.letterText).trim()) {
      toast('Generate a letter first.', 'error');
      return;
    }
    setLetterBusy('refine');
    try {
      const mergedInstruction = [draft.letterOptions.emphasis, action].filter(Boolean).join('\n');
      const regenerated = await send('letter.generate', {
        draft: {
          ...draft,
          letterOptions: {
            ...draft.letterOptions,
            emphasis: mergedInstruction,
          },
        },
        options: {
          ...draft.letterOptions,
          emphasis: mergedInstruction,
        },
      });
      const cleaned = enforceRevisionInstruction(regenerated.text, action, draft);
      streamIn(cleaned, () => {
        update({
          ...draft,
          letterText: cleaned,
          letterUsage: regenerated.usage,
          letterVersions: [...draft.letterVersions, { text: cleaned, model: regenerated.model, createdAt: regenerated.createdAt, settings: { ...draft.letterOptions, action } }],
        });
      });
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

  async function saveToTracker() {
    try {
      const app = await send('tracker.upsertFromDraft', { draft });
      toast(`Saved to tracker: ${app.company} · ${app.roleTitle}`);
    } catch (e) {
      toast(toDuxError(e).message, 'error');
    }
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
  const onCompanySite = !!(page?.url && draft.jobForm.companyWebsite && sameCompanySite(page.url, draft.jobForm.companyWebsite));
  if (!loaded) return <div className="mt-4 h-24 animate-pulse rounded-2xl bg-neutral" aria-label="Loading" />;

  return (
    <div className="flex flex-col gap-3 pt-2">
      <Card title="1. Job post">
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => capture('job')} disabled={!!jobHint || busy !== null} icon={job ? <RefreshCw size={18} /> : <Crosshair size={18} />}>
            {busy === 'job' ? 'Capturing…' : job ? 'Recapture' : 'Capture job'}
          </Button>
          {(job || recruiter) && (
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
            <FieldRow label="Company profile" value={jobForm.companyProfileUrl} source={job.fields.companyLink?.source} onChange={(v) => update({ ...draft, jobForm: { ...jobForm, companyProfileUrl: v } })} />
            <TextPreview capture={job} />
          </div>
        )}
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
                const url = recruiterForm.profileUrl.trim();
                if (!url) { toast('No recruiter profile URL yet.', 'error'); return; }
                void chrome.tabs.create({ url: /^https?:\/\//i.test(url) ? url : `https://${url}` });
              }}
              disabled={!recruiterForm.profileUrl.trim()}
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
              onChange={(v) => update({ ...draft, includeSignOff: v })}
              label="Include sign-off"
            />
          </div>
        </div>
        <div className="mt-3">
          <label htmlFor="revision" className="mb-1 block text-xs font-medium text-muted">Revision request (optional)</label>
          <div className="flex flex-col gap-2">
            <textarea
              id="revision"
              rows={3}
              value={revisionInstruction}
              onChange={(e) => setRevisionInstruction(e.target.value)}
              className="w-full rounded-xl bg-field px-3 py-2 text-sm"
              placeholder="Example: Rewrite this in a warmer tone and make paragraph 2 more specific."
            />
            <div className="flex justify-center">
              <Button
                variant="secondary"
                onClick={() => {
                  const text = revisionInstruction.trim();
                  if (!text) return;
                  void refine(text);
                  setRevisionInstruction('');
                }}
                disabled={letterBusy !== null || !displayLetter.trim() || !revisionInstruction.trim()}
              >
                {letterBusy === 'refine' ? 'Applying…' : 'Apply revision'}
              </Button>
            </div>
          </div>
        </div>
        <div className="mt-3 border-t border-[var(--card-border)] pt-3">
          <div className="flex justify-center">
            <Button
              className="bg-gradient-to-r from-tertiary to-secondary text-white hover:brightness-110"
              onClick={() => void saveToTracker()}
              disabled={!draft.jobForm.company.trim() || !draft.jobForm.roleTitle.trim()}
            >
              Save to tracker
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}



