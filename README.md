# DUX

A personal Chrome and Brave extension that helps you apply for jobs faster and better:

- **Capture** a job post with one click, with optional recruiter/company enrichment (available now).
- **Write** honest, tailored cover letters with the AI of your choice: Claude, OpenAI, OpenRouter, or a local model in LM Studio.
- **Track** every application in one place, locally and optionally in your own Airtable base (milestones 5 and 7).
- **Snippets**: saved text you can copy or insert into web forms (available now).

> **Status: milestone 7 of 8 (Airtable).** Capture, letters, research, tracker, snippets and Airtable sync are now available. Final polish remains in milestone 8. See [CHANGELOG.md](CHANGELOG.md).

The full product spec is in [SPEC.md](SPEC.md). Design choices that differ from the spec are in [docs/DECISIONS.md](docs/DECISIONS.md).

## Requirements

- Chrome or Brave (any recent version)
- [Node.js](https://nodejs.org) 20 or newer
- At least one AI provider:
  - an API key from Claude (Anthropic), OpenAI or OpenRouter. Create a key used only for DUX and set a spend limit on it; or
  - [LM Studio](https://lmstudio.ai) on your computer (free, runs models locally, no key needed).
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

Open **Settings → AI providers**, open a provider, paste its key, press **Save key** and then **Test key**. Add the models you want (see below) and press **Save changes**. Keys are stored only in this browser (`chrome.storage.local`) and are only ever read by the background worker.

DUX shows a small first-run checklist at the top of the side panel until an AI provider, resume text, and first snippets are set up.

## AI providers and models

DUX does not hard-code model names, because providers change them often. You add the models yourself, up to **3 per provider**, and pick one from the **Model** dropdown in the Write tab.

| Provider | Key | Model ID example | Where to find model IDs |
| --- | --- | --- | --- |
| Claude (Anthropic) | `sk-ant-…` from platform.claude.com | `claude-haiku-5-5` | Claude docs → Models overview |
| OpenAI | `sk-…` from platform.openai.com | `gpt-5.4-mini` | OpenAI docs → Models |
| OpenRouter | `sk-or-…` from openrouter.ai/keys | `anthropic/claude-sonnet-5.5` | openrouter.ai/models (copy the ID under the name) |
| LM Studio (local) | none (optional token if you turned on authentication) | `qwen/qwen3-8b` | LM Studio → My Models / Developer tab |

Each model has optional settings under **Name and parameters**. Leave a field empty to use the model's own default:

- **Display name**: what the Write-tab dropdown shows.
- **Max output tokens**: the most the model may write. Reasoning models spend tokens on "thinking" first, so if you see an "ran out of output tokens" message, raise this.
- **Temperature**: lower = more predictable, higher = more varied (Claude 0–1, others 0–2). Some reasoning models reject it; clear it if you get an error.
- **Effort / Reasoning effort**: how hard the model thinks (Claude, OpenAI and OpenRouter only). Lower is cheaper and faster.
- **Input / Output $ per 1M tokens**: used for the cost estimate under the letter. OpenRouter reports the real cost itself.

The **Default model** at the top of the card is used when a draft has no model chosen (and as a fallback if you delete the chosen model). Existing installs keep the two Claude models they had.

### LM Studio (local models)

1. Install LM Studio and download a model.
2. In LM Studio open the **Developer** tab and start the server (Status: Running). The default address is `http://localhost:1234`.
3. In DUX open **Settings → AI providers → LM Studio (local)**, check the server address, and press **Test connection**. The browser asks once for permission to reach `localhost`; accept it.
4. Add the model identifier exactly as LM Studio shows it, then **Save changes**.

Local models can be slower and less precise at following rules than cloud models; pick a model with at least 7–8B parameters for decent letters. Nothing is sent to the internet when you use LM Studio.

## Using capture (milestone 2)

1. Open a job post: a LinkedIn job page, or any company or job-board page.
2. Open DUX and go to **Write**. The header shows the detected page type (for example *LinkedIn job post*).
3. Press **Capture job**. DUX reads only the page you are on, and only when you press the button. Check and edit the role, company, location and work type. The small grey note under each label shows where the value came from (*from the page*, *from page data*, *best guess* or *not found*).
4. On many LinkedIn job pages, this same capture now also fills optional card-2 details found on the post itself (company profile link and recruiter name/profile when shown).
5. Optional enrichment: if you still want extra details, open a company's LinkedIn page and press **Capture company details** (name, tagline, size, website), or open a recruiter's profile (linkedin.com/in/...) and press **Capture recruiter details**. You only need this if the job post capture missed something.

Good to know:

- **Allowing a site.** Browsers only let an extension read a page it has permission for. If DUX says it isn't allowed to read the page, press **Allow DUX on <site>** and accept the browser's prompt; DUX then captures straight away. The permission is per site and you can remove it any time in the extension's details page. DUX still reads a page only when you press Capture, including on LinkedIn.
- Capture is disabled, with a hint, on browser pages, the Web Store, PDFs and LinkedIn pages that are not a job or a profile.
- Your edits are kept while you switch tabs or close the panel. **New application** clears the job/application content but keeps card-4 generation preferences (model, additional instructions, max characters).
- **Job description** is an editable box: trim the captured text, fix it, or replace it. It's exactly what the AI reads.

### Jobs outside LinkedIn (manual entry)

DUX is built around LinkedIn, but you can use it for any job. In card 1, skip Capture and type the role, company, location, job page URL and company website, then paste the job description. Everything else (research, letters, revisions, Save to tracker) works the same way. On first save, DUX asks for save status/details; later saves from the same draft update directly.
- If LinkedIn changes its layout and a field shows *not found*, fill it in by hand; the main text is still captured. Selector editing in Settings comes in a later milestone.

## Generating letters (milestone 3 core)

1. In **Settings → My profile**, paste your resume and about-me text, then save.
2. In **Write**, capture a job post first.
3. In card 4 (**Generate letter**), choose a model, set **Max characters**, add optional instructions, then click **Generate cover letter**. The button animates and the Result card shows progress while the AI works.
4. **Max characters** is the only length setting: default **1,000**, allowed **500–5,000**. Type any number; DUX corrects it when you leave the box. The limit includes the greeting and sign-off, and the AI aims for about one word per 6 characters.
5. In card 5 (**Result**), edit as needed, then press **Copy letter**. **Clear** empties the result (Undo is offered for a few seconds).
6. **Notify** (switch in the Result header) shows a desktop notification when a letter is ready, so you can work in another tab meanwhile. It is saved in this browser only and is on by default.
7. Use **Ask for changes** to change the current letter, for example "make paragraph 2 more specific" or "don't mention the location". The revision edits the letter you have instead of writing a new one, keeps everything you didn't ask to change, and always keeps the greeting and your sign-off.
8. **History** (under the letter) keeps your last 5 results, from generating and revising. Press **Undo** to go back one step, or **Restore** on any entry. Restoring never deletes anything, so you can switch back and forth.
9. **Sign-off** adds or removes your sign-off block (sign-off, name, email, phone from My profile) right away, without calling the AI.

Notes:
- Contact details are removed from resume text before it is sent to the AI, then added back to the letter locally in the signature block.
- The AI writes only the greeting and body; DUX always adds the sign-off itself, so it is never lost or duplicated.
- The cost line is an estimate from token usage and the prices you entered for the model (OpenRouter's own cost when available; local models are free).
- The prompt explicitly tells the model to look for candidate-directed requirements in the job description (questions to address, required words/phrases, strict limits) and to ignore FAQ-style company self-answer sections.
- When the post asks questions, the letter answers each one in order, in its own short paragraph of natural prose (no numbering unless the post asks for it).
- If the post asks two or more questions (lines like "1.", "2)", "Q1" or lines ending in "?", in the "How to apply" part when there is one), DUX does not cut a letter that runs past **Max characters**. Instead it raises **Max characters for this letter only** (letter length + 10%, rounded up to the next 100, at most 5,000) and tells you. Press **Regenerate** if you want a version written for that limit; DUX never regenerates by itself. Your saved default is unchanged, and **New** goes back to it. If even 5,000 is too short, a note explains why the letter is longer.
- When your resume or About me lacks something the post asks for (for example a specific campaign or your rate), the AI says so honestly and answers from your closest real experience; for rate or availability it says you are happy to discuss it. It never invents experience or leaves placeholders. If a model still leaves a `[NEEDS: …]` gap, DUX asks it once to rewrite that part; only if that fails are the gaps listed above **Copy letter**.

### Ask mode (answer application questions)

1. In card 4, switch from **Cover letter** to **Ask**.
2. Paste a question from the application form, for example "How many years of experience do you have with React?", and set **Max characters** to match the form's limit (default 500).
3. Press **Ask AI**. The answer uses only facts from your profile and the job in card 1. If something isn't in your profile, the answer says so honestly and then answers from your closest real experience (for rate or availability, it says you are happy to discuss it). It never invents experience or leaves placeholders.
4. Copy the answer from the **Answer** card. Every answer is listed under **Answered for this application**; click a question to show it again.
5. **Save to tracker** adds the answers to the application's **Q&A** (also synced to Airtable). Asking the same question again replaces the old answer.

## Company research (milestone 4)

1. Capture a job first so company name/website are filled.
2. The extension first reuses company details already visible on the job post when possible.
3. If you need more context, click the open-link icon next to the company website and go to a rich company page (for example About).
4. With that page active, click **Research company from this page** to summarize the current page text.
5. Edit the summary if needed (**Clear** empties it, with Undo), then generate your letter. Switch off **Use summary in the letter** to leave it out.

Notes:
- LinkedIn URLs are rejected for research. Use the company's own website.
- Research uses AI to summarize the currently open company-site page (not broad auto-crawling), then stores the summary in your current draft for the letter prompt.
- If AI returns no text, DUX now places a fallback summary you can edit manually.

## Tracker (milestone 5)

### Side panel tracker
- Search box + status chips.
- Dashboard snapshot: weekly applied vs goal, status counts, follow-ups due.
- Compact list cards.
- Detail editor with inline fields (including the cover letter with a Copy button), status change, follow-up date, notes, copy contact email, open job/company links.
- Link fields include quick open shortcuts for Job URL, Company website, Company profile and Recruiter profile.

### Full-page tracker
- Open from side panel (**Open full tracker**).
- Table columns for company, role, job description, cover letter, status, job URL, company website, company profile, recruiter profile, applied, follow-up, source, contact email, tags, notes.
- Clear grid borders, resizable columns, and minimum editor heights for long fields (job description, cover letter and notes).
- Filters (status, source, tag, applied date range).
- Bulk actions: mark selected Applied, delete selected.
- Export CSV / Import CSV (includes the cover letter; multi-line text is kept intact).

### Write-tab integration
- Sticky glass footer keeps **Save to tracker** always visible while scrolling.
- Save dialog appears on save/update while important fields are still empty (status, contact email, company website, notes). When those are filled, updates run directly.
- In the dialog, **Applied via** appears only when status is **Applied**.
- Tags are suggested automatically in the background when a cover letter exists; no extra AI call is made when no letter was generated.

## Snippets (milestone 6)

- Snippets tab now supports search, categories, add/edit/delete, pinning, copy with confirmation, drag-to-reorder, and icon selection.
- You can insert a snippet directly into the currently focused field on an allowed site.
- Right-click on any editable field and choose **Insert with DUX** from the context menu.
- Shortcut **Alt+Shift+S** opens the snippet popup on the current page.
- Use the **Page popup** switch in the Snippets tab to control automatic on-focus popup behavior.
- The in-page popup is blocked on `linkedin.com` and on password fields.
- The in-page popup shows snippet value previews, sticky category tabs, separate **Copy**/**Insert** actions, and per-copy button feedback.
- Popup behavior now includes **Keep window open** and **Close** controls.
- Snippet order in the popup follows your snippet order from the Snippets tab (drag or use up/down controls).
- You can add custom snippet categories and choose which categories/snippets are visible in the popup.
- Snippets tab uses one **Save** button for arrangement + popup/category visibility changes.

## Airtable sync (milestone 7)

1. In **Settings → Airtable connection → Airtable setup**, follow the three steps: save your token (starts with `pat`), enter the Base ID (starts with `app`; you can paste the whole base address), then press **Test connection**. You can test before saving. If you paste something in the wrong field, DUX tells you; use **Remove** (click twice) to delete a saved token.
2. Turn on **Enable Airtable sync** and press **Save changes**.
3. Press **Sync with Airtable** (in Settings, the Tracker tab, or the full tracker). Sync works both ways:
   - rows you added or edited **in Airtable** appear in DUX (rows typed by hand need at least a Company or Role; Snippets need a Label);
   - records you added, edited or deleted **in DUX** are sent to Airtable;
   - rows you deleted in Airtable are removed from DUX;
   - resume, about-me, style samples, phrases to avoid, letter defaults, autofill and model lists come from the Config table.
4. If the same record changed in both places since the last sync, the DUX edit that hasn't been sent yet wins.
5. **Reload everything from Airtable** (Settings, click twice) replaces DUX's data with Airtable's and drops changes not yet sent.
6. The first sync in a new browser keeps the profile and settings you already filled in DUX (and sends them to Airtable); everything else comes from Airtable.
   You can keep working while a sync runs; anything you change meanwhile is sent on the next sync. If most rows can't be read (usually a renamed column), the sync stops and asks you to check the column names.
7. The sync button shows how many changes are waiting to be sent, when you last synced, and the monthly API calls. A sync uses about one call per 100 rows plus one per 10 changes.
8. Non-secret configuration is synced through Config rows (profile fields, write preferences, theme/goal, Airtable table/base settings, autofill, and models). API keys and the Airtable token are never sent to Airtable.

## Move setup to another browser

In **Settings → Data portability**:

1. Click **Export config** to download one JSON file.
2. On another browser profile, install DUX, open the same section, and click **Import config**.

The file includes non-secret settings, profile, and snippets. It does **not** include API keys or Airtable token, so you must paste those once per browser.

Required Applications fields include **Job description** and **Company profile** so these details are stored and can be reloaded later.

If sync shows **Airtable request failed**, first run **Test connection** in Settings. A common cause is a missing Applications field (for example **Company profile**) after a new DUX update.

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
  services/      http.ts (timeout + retry), sse.ts (streaming), ai/ (Claude + OpenAI-compatible clients), airtable.ts
  storage/       schema.ts (Zod), migrations.ts, repositories/ (interfaces + local)
  ui/            tokens.css (design tokens), components/
  shared/        constants.ts, providers.ts (provider facts), models.ts (model references), errors.ts, utils.ts
```

- The UI never calls `fetch` or `chrome.storage`. It sends typed messages to the background.
- Only the background worker talks to AI providers and reads secrets.
- All stored data is validated with Zod and wrapped in a versioned envelope so migrations are safe.

## Privacy

Your data stays in your own browser (and, later, your own Airtable base). Page text, resume and letters go only to the AI provider you picked (or stay on your computer with LM Studio), and only when you start a request. No analytics, no tracking, no third-party scripts.

## LinkedIn caution

LinkedIn's User Agreement prohibits extensions that scrape or automate activity on LinkedIn. DUX only reads a page when you press a capture button, never opens or clicks anything on LinkedIn by itself, and keeps the in-page snippet popup off linkedin.com.

## License

MIT (the LICENSE file is added before the repository is made public).



