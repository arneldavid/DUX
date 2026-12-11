import { useEffect, useRef, useState } from 'react';
import { Building2, Crosshair, RefreshCw, RotateCcw, UserRound } from 'lucide-react';
import { send } from '../../../messaging/client';
import { toDuxError } from '../../../shared/errors';
import { requestSiteAccess } from '../siteAccess';
import { captureHint, contactKind } from '../../../features/capture/pageInfo';
import { WriteDraftSchema, type WriteDraft } from '../../../features/capture/draft';
import type { CaptureKind } from '../../../features/capture/types';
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
  const [error, setError] = useState<{ message: string; needsAccess: boolean; kind: CaptureKind } | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    void send('draft.get').then((d) => setDraft(d)).finally(() => setLoaded(true));
  }, []);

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
      <p className="px-1 pb-2 text-center text-xs text-muted">Company research and letters arrive in the next milestones.</p>
    </div>
  );
}



