# DUX

A personal Chrome and Brave extension that helps you apply for jobs faster and better:

- **Capture** a job post with one click, with optional recruiter/company enrichment (available now).
- **Write** honest, tailored cover letters with Claude (available now).
- **Track** every application in one place, locally and optionally in your own Airtable base (milestones 5 and 7).
- **Snippets**: saved text you can copy or insert into web forms (available now).

> **Status: milestone 7 of 8 (Airtable).** Capture, letters, research, tracker, snippets and Airtable sync are now available. Final polish remains in milestone 8. See [CHANGELOG.md](CHANGELOG.md).

The full product spec is in [SPEC.md](SPEC.md). Design choices that differ from the spec are in [docs/DECISIONS.md](docs/DECISIONS.md).

## Requirements

- Chrome or Brave (any recent version)
- [Node.js](https://nodejs.org) 20 or newer
- Your own Claude API key. Create one used only for DUX and set a monthly spend limit in the Claude Console.
- Optional (later milestones): a free Airtable account

## Install (load unpacked)

```bash
git clone https://github.com/arneldavid/DUX.git
cd DUX
npm install
npm run build
```

Then, in the browser:

1. Open `chrome://extensions` (or `brave://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose the folder `.output/chrome-mv3`.
4. Pin DUX to the toolbar. Click it (or press **Alt+Shift+D**) to open the side panel.

If your browser has no side panel support, DUX opens the same app as a toolbar popup instead.

> On Windows PowerShell, if `npm` is blocked by the execution policy, use `npm.cmd` (for example `npm.cmd install`).

## First run

Open **Settings**, paste your Claude API key and press **Save and test**. The key is stored only in this browser (`chrome.storage.local`) and is only ever read by the background worker.

DUX now shows a small first-run checklist at the top of the side panel until the key setup, resume text, and first snippets are done.

## Using capture (milestone 2)

1. Open a job post: a LinkedIn job page, or any company or job-board page.
2. Open DUX and go to **Write**. The header shows the detected page type (for example *LinkedIn job post*).
3. Press **Capture job**. DUX reads only the page you are on, and only when you press the button. Check and edit the role, company, location and work type. The small grey note under each label shows where the value came from (*from the page*, *from page data*, *best guess* or *not found*).
4. On many LinkedIn job pages, this same capture now also fills optional card-2 details found on the post itself (company profile link and recruiter name/profile when shown).
5. Optional enrichment: if you still want extra details, open a company's LinkedIn page and press **Capture company details** (name, tagline, size, website), or open a recruiter's profile (linkedin.com/in/...) and press **Capture recruiter details**. You only need this if the job post capture missed something.

Good to know:

- **Allowing a site.** Browsers only let an extension read a page it has permission for. If DUX says it isn't allowed to read the page, press **Allow DUX on <site>** and accept the browser's prompt; DUX then captures straight away. The permission is per site and you can remove it any time in the extension's details page. DUX still reads a page only when you press Capture, including on LinkedIn.
- Capture is disabled, with a hint, on browser pages, the Web Store, PDFs and LinkedIn pages that are not a job or a profile.
- Your edits are kept while you switch tabs or close the panel. **New application** clears them.
- If LinkedIn changes its layout and a field shows *not found*, fill it in by hand; the main text is still captured. Selector editing in Settings comes in a later milestone.

## Generating letters (milestone 3 core)

1. In **Settings → My profile**, paste your resume and about-me text, then save.
2. In **Write**, capture a job post first.
3. In card 3 (**Generate letter**), choose length/model, add optional instructions, then click **Generate cover letter**.
4. Default max-character target is **800** (change it if needed).
5. In card 5 (**Result**), edit as needed, then copy.
6. Use **Revision request** for follow-up rewrites (for example tone changes or paragraph edits).

Notes:
- Contact details are removed from resume text before it is sent to Claude, then added back to the letter locally in the signature block.
- The cost line is an estimate from token usage and local model prices.

## Company research (milestone 4)

1. Capture a job first so company name/website are filled.
2. The extension first reuses company details already visible on the job post when possible.
3. If you need more context, click **Go to site** and open a rich company page (for example About).
4. With that page active, click **Research company** to summarize the current page text.
5. Edit the summary if needed, then generate your letter.

Notes:
- LinkedIn URLs are rejected for research. Use the company's own website.
- Research uses AI to summarize the currently open company-site page (not broad auto-crawling), then stores the summary in your current draft for the letter prompt.
- If AI returns no text, DUX now places a fallback summary you can edit manually.

## Tracker (milestone 5)

### Side panel tracker
- Search box + status chips.
- Dashboard snapshot: weekly applied vs goal, status counts, follow-ups due.
- Compact list cards.
- Detail editor with inline fields, status change, follow-up date, notes, copy contact email, open job/company links.

### Full-page tracker
- Open from side panel (**Open full tracker**).
- Table columns for company, role, job description, status, applied, follow-up, source, contact email, website, tags, notes.
- Clear grid borders, resizable columns, and minimum editor heights for long fields (job description and notes).
- Filters (status, source, tag, applied date range).
- Bulk actions: mark selected Applied, delete selected.
- Export CSV / Import CSV.

### Write-tab integration
- Card 5 now has **Save to tracker** to create/update application records from your captured job + generated letter.

## Snippets (milestone 6)

- Snippets tab now supports search, categories, add/edit/delete, pinning, copy with confirmation, drag-to-reorder, and icon selection.
- You can insert a snippet directly into the currently focused field on an allowed site.
- Right-click on any editable field and choose **Insert with DUX** from the context menu.
- Shortcut **Alt+Shift+S** opens the snippet popup on the current page.
- Use **Enable popup / Disable popup** in the Snippets tab to control automatic on-focus popup behavior.
- The in-page popup is blocked on `linkedin.com` and on password fields.
- The in-page popup shows snippet value previews, sticky category tabs, separate **Copy**/**Insert** actions, and per-copy button feedback.
- Popup behavior now includes **Keep window open** and **Close** controls.
- Snippet order in the popup follows your snippet order from the Snippets tab (drag or use up/down controls).
- You can add custom snippet categories and choose which categories/snippets are visible in the popup.
- Snippets tab uses one **Save** button for arrangement + popup/category visibility changes.

## Airtable sync (milestone 7)

1. In **Settings → Airtable connection**, save Airtable token, set Base ID and table names, then use **Test connection** (advanced).
2. DUX validates required tables/fields before sync.
3. Use **Airtable Sync** to push unsaved local changes in batches.
4. Use **Save changes** (bottom of Settings) to persist profile/settings and sync when Airtable is enabled.
5. Airtable card shows unsaved count and monthly API calls.
6. AI and Airtable setup panels are collapsible to keep Settings uncluttered.

Required Applications fields include **Job description** so this detail is stored and can be reloaded later.

## Developing

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server that rebuilds and reloads the extension automatically |
| `npm run build` | Production build into `.output/chrome-mv3` |
| `npm run compile` | Type-check (TypeScript strict mode) |
| `npm test` | Unit tests (Vitest) |

After a change, rebuild and press **Reload** on the DUX card in the extensions page. Pushing to GitHub changes nothing in the browser.

## Architecture

Layered, so features can be added without rewiring the app (SPEC section 4):

```
src/
  entrypoints/   background.ts (service worker), sidepanel/ (React app), capture.ts (injected on click)
  features/      capture/ (adapters, cleaning, page detection, config), more to come
  messaging/     one typed message bus: types.ts, client.ts (UI), router.ts (background)
  services/      http.ts (timeout + retry), claude.ts (Claude client)
  storage/       schema.ts (Zod), migrations.ts, repositories/ (interfaces + local)
  ui/            tokens.css (design tokens), components/
  shared/        constants.ts, errors.ts, utils.ts
```

- The UI never calls `fetch` or `chrome.storage`. It sends typed messages to the background.
- Only the background worker talks to Claude and reads secrets.
- All stored data is validated with Zod and wrapped in a versioned envelope so migrations are safe.

## Privacy

Your data stays in your own browser (and, later, your own Airtable base). Page text, resume and letters go only to the Claude API, and only when you start a request. No analytics, no tracking, no third-party scripts.

## LinkedIn caution

LinkedIn's User Agreement prohibits extensions that scrape or automate activity on LinkedIn. DUX only reads a page when you press a capture button, never opens or clicks anything on LinkedIn by itself, and keeps the in-page snippet popup off linkedin.com.

## License

MIT (the LICENSE file is added before the repository is made public).



