import { firstText, normalizeWorkType, readJobPosting } from '../dom';
import { field, type SiteAdapter } from './types';
import { readMainText } from './readable';

/** Any page: JobPosting data if present, otherwise Readability text. Works for Workday, Greenhouse, Lever, etc. */
export const genericAdapter: SiteAdapter = {
  id: 'generic',
  pageType: 'generic',
  kind: 'job',
  extract(doc, _url, config) {
    const sel = config.adapters.generic?.selectors ?? {};
    const job = readJobPosting(doc);
    const readable = readMainText(doc);
    const useStructured = !!job?.description && job.description.length > 150;
    const mainText = useStructured ? (job!.description as string) : readable;

    const pick = (structured: string | undefined, selectors: string[] | undefined) =>
      structured ? field(structured, 'structured') : field(firstText(doc, selectors), 'selector');

    const roleTitle = pick(job?.title, sel.roleTitle);
    const company = pick(job?.company, sel.company);
    const location = field(job?.location, 'structured');
    const salary = field(job?.salary, 'structured');
    const fromJob = normalizeWorkType(job?.workType);
    const fromText = normalizeWorkType(/\b(remote|hybrid|on-?site)\b/i.exec(readable.slice(0, 3000))?.[1]);
    const workType = fromJob ? field(fromJob, 'structured') : field(fromText, 'fallback');

    return {
      mainText,
      mainTextSource: useStructured ? 'structured' : 'fallback',
      fields: { roleTitle, company, location, workType, salaryRange: salary, companyWebsite: field(job?.companyUrl, 'structured') },
    };
  },
};

