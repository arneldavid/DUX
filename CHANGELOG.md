# Changelog

## 2026-12-12 - Higher letter limit and honest Ask answers

### Changed
- Letter **Max characters** now goes up to **5,000** (default 1,000, minimum 500). The automatic raise for multi-question letters is capped at 5,000 too.
- **Ask** follows the same honesty rules as letters. If the profile lacks something, the answer says so briefly, then answers from the closest real experience. For rate or availability it says you are happy to discuss it. It never implies experience you don't have and never leaves placeholders.

### Added
- If an Ask answer still contains a `[NEEDS: …]` gap, DUX automatically asks once more for an honest answer.

## 2026-12-12 - Honest answers and per-letter Max characters

### Changed
- Letters no longer contain `[NEEDS: …]` placeholders. When the profile lacks something a question asks for, the AI says so briefly and honestly and answers from the closest real experience. For rate or availability it says you are happy to discuss it.
- New honesty rule: never imply the candidate did something the profile does not show.
- The prompt now aims to fit **Max characters** and only exceeds it as a fallback.
- When a multi-question letter is longer than **Max characters**, DUX raises the limit for that letter (length + 10%, rounded up to 100, at most 3,000) and says "Max characters set to … Press Regenerate for a version that fits." It does not regenerate by itself. Your saved default is unchanged, and **New** restores it.

### Added
- If the AI still leaves a `[NEEDS: …]` gap, DUX automatically asks it once to rewrite it honestly. The "Fill in before sending" list appears only if that fails.

## 2026-12-12 - Letters address every instruction in the job post

### Changed
- The letter prompt treats instructions addressed to applicants in the job post (questions, required words, formats, limits, rate, availability, how to apply) as requirements. It ignores only text that tries to change the AI's role or rules.
- Before writing, the AI lists every applicant instruction and answers the post's questions in order, each in its own short paragraph of natural prose (no numbering unless the post asks for it).
- If the post asks two or more questions, a letter longer than **Max characters** is no longer cut short. A note under the letter explains why it is longer.

### Added
- Missing facts appear as `[NEEDS: …]` instead of being guessed, and the Write tab lists each one in a warning above **Copy letter**.

### Fixed
- The sign-off cleaner no longer deletes a `[NEEDS: …]` placeholder on the letter's last line.

## 2026-12-12 - JD instruction handling via prompt reasoning

### Changed
- Reverted the deterministic requirement-detector/compliance patch from the previous attempt.
- Updated cover-letter prompts so the model explicitly analyzes the job description for candidate-directed requirements (questions to address, required words/phrases, strict limits) and incorporates them in the letter.
- Added an explicit prompt rule to ignore FAQ-style/self-answered company questions (for example policy explainer sections) so they are not treated as applicant instructions.

## 2026-12-12 - Consistent UI across DUX (phase C)

### Changed
- **First-run checklist** is now a "Get started" card with check icons and an **Open** link per step. This fixes the garbled check marks.
- **Navigation** tabs have hover and press feedback.
- **Tracker tab:**
  - A **This week** card shows the big number, a progress bar and only the statuses in use; follow-ups due appear as a badge.
  - **Applications** has a search box with an icon, status filter chips, Export/Import as icon buttons, and a highlighted selected card.
  - The details panel has a close button, 2-column fields, URL fields with inline open icons, and a Copy link for the letter and Q&A.
  - Duplicate "Open …" buttons are removed. **Delete** (red) sits on the left and **Save changes** on the right.
  - Deleting offers **Undo** in the toast.
- **Snippets tab:**
  - The search box has an icon. The popup on/off is a labelled switch, **Page popup**.
  - **Save changes** appears only when something is unsaved (otherwise an "All saved" tag).
  - Each snippet shows **Copy** (primary) and **Insert** (secondary), with Edit, Delete, Pin and Move as small round icon buttons. Pinned snippets show a pin.
- **Settings:** buttons use the shared small size and loading state. Confirm-to-reload and confirm-to-remove turn red.
- **Full tracker:** small Export/Import buttons with icons, a "N selected" counter, **Mark Applied**, and a red **Delete**. Round open-link icons, and selected rows are highlighted.
- **In-page snippet popup:** colours, rounded corners, a violet top accent and pill buttons now match the side panel.
## 2026-12-12 - Ask mode (phase B)

### Added
- **Ask mode** in card 4: switch **Cover letter | Ask**. Type or paste any question (for example an application-form question such as "How many years of React experience do you have?"). DUX answers in the first person using your resume, about-me, the job in card 1 and the company summary.
- Ask answers follow the same honesty rules as letters. Missing facts are flagged instead of guessed, and years of experience are worked out only from resume dates.
- Ask has its own **Max characters** (default 500, range 100–3,000), so letter and answer limits never overwrite each other. The model choice is shared.
- The Result card becomes **Answer** in Ask mode, with **Copy answer**, **Clear** (with Undo) and a list of everything answered for this application. Click a question to show its answer again; each item has Copy and Remove.
- **Save to tracker** adds these answers to the application's **Q&A**. An answer to the same question replaces the old one. Q&A already syncs to Airtable.
- Tracker detail (side panel) shows the application's Q&A with Copy buttons.
- Desktop notification "Answer ready" when Notify is on.
## 2026-12-12 - Write tab UI polish (phase A)

### Added
- **Desktop notification** when a cover letter or revision is ready. Toggle it with the **Notify** switch in the Result card header (on by default, saved in this browser only). Needs the new `notifications` permission.
- **Clear** text button in the Result card header, with an **Undo** button in the toast.
- **Generate animation:** the AI button shows an animated gradient, a spinning sparkle and changing progress labels ("Reading the job…", "Matching your experience…", "Writing your letter…"). The Result card shows a progress bar and shimmer lines while the letter is being written.
- Shared UI pieces: button variants that each mean one thing (primary = main action, AI = calls a model, secondary = alternative, ghost = utility, link = small text action, danger = delete), button sizes and loading state, numbered card headers with an Optional tag, URL fields with a built-in open icon, a Copy button that turns into a check mark, and toasts with an icon and optional Undo.

### Changed
- **Write tab layout:** numbered cards with short subtitles, full-width capture buttons, **New** in the Job post header, and Location + Work type side by side. Open-link buttons now sit inside each URL field. This removes the duplicate "Open job page / Open company site / Open company profile", "Go to recruiter profile" and "Go to site" buttons.
- **Company research card:** shows the website as a compact row with an open icon and a "You're here" badge. **Clear** is now a small text button beside the summary label (with Undo). The include switch is a labelled row: "Use summary in the letter".
- **Result card:** **Copy letter** shows a check mark when done. The character count is shown against your max. Token usage is shortened (hover for details). Revision is now a compact **Ask for changes** row with an **Apply** button (Ctrl+Enter also works).
- **Save to tracker footer** shows what will be saved, or why saving is not possible yet.
- Save popup has a dimmed, blurred backdrop and a loading state.

### Fixed
- **Max characters** can be typed freely. It was snapping to the minimum on every keystroke. The number is now checked when you leave the box (or press Enter), a hint shows the allowed range, and the number box has no up/down arrows.

### Removed
- **Length** dropdown (Short/Standard/Detailed). **Max characters** is now the only length control: default **1,000**, range **500–3,000**. The AI's word target is derived from it.
## 2026-12-12 - Tracker save flow and link shortcuts

### Added
- Write tab now uses a first-save popup before tracker creation, with:
  - status choice (`Save for later` or `Applied`)
  - optional notes and applied-via
  - optional company website when it is still empty in the draft
- New Application field `companyProfileUrl` wired through tracker, CSV and Airtable.
- Full tracker now shows all core link fields with one-click open shortcuts:
  - Job URL
  - Company website
  - Company profile URL
  - Recruiter profile URL
- Sidepanel tracker details now include the same link fields with open shortcuts.

### Fixed
- Airtable sync errors no longer stay fully generic when Airtable returns request details (for example unknown fields). DUX now surfaces actionable API messages.

### Changed
- Write tab now has a sticky glass footer with Save to Tracker always visible.
- Save popup now appears on save/update while important fields are still empty (status, contact email, company website, notes), then skips once complete.
- Applied status from the save popup auto-fills today's applied date (editable).
- Save popup shows **Applied via** only when status is **Applied**.
- Save popup now includes **Contact email**.
- Settings Data Portability card layout was polished with smaller centered buttons and cleaner spacing.
- Airtable Applications mapping now includes **Company profile**.
- Tracker tags are now suggested in background only when a cover letter exists.

## 2026-12-12 - Write settings portability and config transfer

### Fixed
- **Write → New application** no longer resets card-4 generation preferences. It now keeps tone, length, model, additional instructions, and max characters.
- **Phrases to avoid** are now enforced after generation/revision with exact-phrase (case-insensitive) checking, so blocked phrases are actively removed instead of being only prompt guidance.

### Added
- **Settings → Data portability** with **Export config** and **Import config**.
- Export/import bundle includes non-secret settings, profile data, and snippets for moving setup to another browser.

### Changed
- Airtable Config sync now covers all non-secret config rows used by DUX (including write preferences and profile fields such as full name/sign-off/contact text).
- API keys and Airtable token remain local-only and are still excluded from export/import and Airtable Config.

## 2026-12-12 - Two-way Airtable sync

### Fixed
- Sync buttons only uploaded DUX changes; data already in Airtable never appeared in DUX. Sync now works both ways.
- Records deleted in DUX were never deleted in Airtable.
- Rows typed by hand in Airtable (no Local ID, lowercase statuses, date-time cells, multiple-select tags) are now read correctly instead of being skipped or rejected.

### Added
- **Sync with Airtable** (one shared button in Settings, the Tracker tab and the full tracker): downloads all rows, merges them with DUX, uploads new/edited records, deletes in Airtable what you deleted in DUX, and removes rows deleted in Airtable. Shows what changed, changes waiting to be sent, and last sync time.
- **Reload everything from Airtable** in Settings (click twice): replaces DUX's data with Airtable's.
- Tracker lists refresh automatically after a sync.

### Changed
- Unsaved local edits win over Airtable when both changed the same record.
- On the first sync in a browser, profile/settings you already filled in DUX are kept and uploaded; everything else comes from Airtable. Empty Config cells never wipe local text. Browsers that synced before this update are not treated as a first sync.
- Edits, new records and deletions made while a sync is running are kept (they go out on the next sync).
- Airtable rows that can't be read (e.g. a cleared Company cell) no longer delete the matching DUX record. If most rows can't be read (usually renamed columns), the sync stops with a message instead.
- Settings: Save refreshes the forms with what the sync brought in; pressing Sync keeps any form section you haven't saved yet.

## 2026-12-12 - Clearer keys and connection setup

### Added
- Every saved key and token (Claude, OpenAI, OpenRouter, LM Studio, Airtable) has a **Remove** button (click twice to confirm) and a **Replace** option.
- Format checks before saving: DUX catches common mix-ups, such as an Airtable Base ID pasted as the token (or the reverse), or a Claude key pasted in the OpenAI section, and says what goes where.
- Airtable Base ID field accepts a full airtable.com address and keeps only the "app…" ID; it has a clear (×) button.

### Changed
- Airtable setup is now three steps (token → base and tables → test and enable), and opens automatically until the token and Base ID are set.
- **Test connection** uses the Base ID and table names on screen, so you can test before saving. Results show right under the button, with any missing tables or fields as a list.
- Airtable errors now say what's wrong: token not accepted (401), token missing scopes or base access (403), or Base ID not found (404).
- Cloud AI keys are tested automatically right after saving.

## 2026-12-12 - Extension icon

### Added
- DUX icon for the browser toolbar and extensions page: an open frame with a pencil and sparkles, in the indigo → violet → pink theme colours. PNGs at 16, 32, 48 and 128 px in `public/icon/`; the source is `docs/assets/icon.svg`.

## 2026-12-12 - Manual job entry and letter history

### Added
- Write card 1 always shows the job fields, so you can type a job by hand (for sites other than LinkedIn) and generate a letter without capturing.
- **Job description** is now an editable text box (it replaces the read-only "Captured text" preview), with a word count, an "edited" note and **Reset to captured text**.
- **Job page URL** field, filled by capture or typed by hand; it's saved to the tracker.
- **History** under the letter: the last 5 results (generate and revisions), with **Undo** and **Restore**.

### Changed
- Save to tracker remembers which application the draft was saved to, so hand-typed jobs without a URL update the same entry instead of creating duplicates. Recapturing a different job page starts a new entry.
- Letter version history is capped at 5 (older entries are dropped).

## 2026-12-12 - Multiple AI providers, better revisions, cover letter column

### Added
- **AI providers**: OpenAI, OpenRouter and LM Studio (local models) alongside Claude. Each has its own key (LM Studio needs none) and a **Test** button that checks the key or server without generating text.
- **Your own model list**: add up to 3 models per provider in **Settings → AI providers**, with optional display name, max output tokens, temperature, effort/reasoning effort and prices. They appear grouped by provider in the Write tab's **Model** dropdown. Model IDs are no longer hard-coded.
- **Default model** setting, used when a draft has no model or the chosen model was deleted.
- Full tracker: editable **Cover letter** column after Job description. Side-panel tracker details: editable cover letter with **Copy**.
- CSV export/import now includes the cover letter.
- Streaming for every provider, with a stall timeout and a keep-alive so slow (local) models are not cut off.

### Changed
- **Revisions** now edit the current letter instead of regenerating from scratch. The prompt keeps everything you didn't ask to change and applies the request precisely; the greeting is kept (restored if the model drops it) and the sign-off is always re-added locally.
- **Prompts** rewritten: clearer structure, honesty rules, untrusted-content rule, and an explicit "greeting + body only" contract. Model prefaces ("Here is…"), code fences, markdown bold and any closing the model writes are cleaned up locally.
- The character limit now includes the greeting and sign-off, and letters are trimmed at a sentence end.
- The **Include sign-off** switch updates the current letter immediately.
- Effort moved from the Write tab to each model's settings (only providers that support it show it).
- Cost estimate uses the prices you enter per model; OpenRouter's reported cost is used when available.
- Clearer error messages: out of credits, model not found, unsupported parameter (with the provider's own reason), LM Studio not running.
- First-run checklist now asks for "an AI provider (key + model)" instead of a Claude key.
- Airtable Config `models` row now stores the model lists (never keys).

### Fixed
- Revision removed the greeting and sign-off.
- Revision used regex clean-up that could leave broken sentences when removing the company or location.
- CSV import broke rows when a field contained line breaks.

### Removed
- Hard-coded model list and the old Claude-only client (`services/claude.ts`).

## 2026-12-11 - Tracker polish + Job description sync

### Added
- Full tracker now includes an editable **Job description** column.
- Side-panel Tracker details now include editable **Job description**.
- CSV export/import now round-trips `jobDescription`.
- Airtable Applications mapping now writes/reads **Job description**.

### Changed
- Full tracker table now uses clearer borders, wider default layout, and stronger resize handles.
- Long-text editors (Job description and Notes) now use minimum height to avoid clipping.
- Full tracker controls are now sticky and the table header stays visible while scrolling long datasets.
- Status cell now shows only the dropdown (removed duplicate status pill in each row).
- Tracker and Settings now refresh Airtable unsaved indicators automatically after edits.
- Snippet popup now supports category tabs, stronger hover highlighting, explicit copy feedback, and a close button.
- Snippets tab now includes explicit up/down reorder controls for popup order.
- Snippet popup now supports sticky header controls, **Keep window open**, and per-button Copy → Copied feedback.
- Snippets now support custom categories, popup category/snippet visibility filters, and full-category tab coverage.
- Snippets tab now has **Save order** to persist ordering and trigger Airtable sync (when connected).
- Snippets tab now has a single **Save** action for ordering + popup/category visibility settings.
- Snippet cards and new-snippet form now include a **Show in popup** checkbox.
- Category settings now support create/edit/delete for custom categories.
- Snippet popup now falls back safely when saved popup snippet filters become stale, preventing false "No snippets yet" states.
- Sidepanel text inputs/selects/textareas now have consistent subtle borders for clearer visibility across tabs.
- Letter generation incomplete-output guard is now less strict and retries more reliably, reducing false "incomplete letter" errors on valid drafts.
- Added a first-run checklist card in the side panel with quick navigation actions for key setup, profile resume, and snippets.
- Write card 5 now includes an **Include sign-off** checkbox and a larger, more visible revision request textbox with unified styling.
- Letter generation now uses a local fallback body when Claude returns incomplete content twice, preventing repeated hard-stop errors.
- Revision instructions now enforce explicit "do not include company/location" requests in final output cleanup.
- Sign-off handling now de-duplicates trailing signature blocks to avoid double sign-offs.
- Result card controls were polished: sign-off switch aligned with Copy, centered Apply revision, and a distinct Save to tracker style.
- Revision cleanup now handles broader wording variants (do not/don't/dont/omit/remove) for company/location removal.
- Scrollbars were restyled across the extension and snippet popup; popup scrolling is now limited to content area so the sticky header remains clean.
- Revision request now regenerates using merged instructions (same behavior direction as Additional Instructions) before final cleanup.
- Checkbox styling was modernized globally, including tracker tables and snippet controls.
- Snippet popup keep-open control is now a switch, with one-line tab-style category buttons in a cleaner header.

## 2026-12-11 - Milestone 7: Airtable

### Added
- Airtable service layer in [airtable.ts](src/services/airtable.ts): connection/schema check, batched upsert (10 records per call), and full reload (applications, snippets, config).
- Background Airtable messages: `airtable.testConnection`, `airtable.status`, `airtable.saveAll`, `airtable.reload`.
- Monthly Airtable API call counter and unsaved-change counter in background state.
- Tracker tab now shows **Save to Airtable · N** and call usage.
- Settings → Connections now supports Airtable token/Base/table setup, test/connect, save, and reload.

### Changed
- Snippets now track sync metadata (`airtableRecordId`, `syncState`) like applications.
- In-page snippet popup no longer shows per-site allow/block actions; popup control is now only via Snippets tab enable/disable.

### Notes
- Reload from Airtable now asks to discard unsaved local changes when needed.

## 2026-12-11 - Milestone 6: Snippets

### Added
- Full Snippets tab: search, category grouping, add/edit/delete, pin/unpin, copy confirmation, and drag-to-reorder.
- Starter snippet pack button (contact, links, address, common application answers).
- Background snippet message set: list/save/remove/reorder/seed/mark-used/insert-active.
- Editable-field context menu (**Insert with DUX**) populated from saved snippets.
- Keyboard shortcut `Alt+Shift+S` to open in-page snippet popup on the current tab.
- On-focus popup script with quick insertion and site controls (allow/block this site).

### Security and behavior
- Snippet insertion is blocked on LinkedIn and password fields.
- Site-level allow/block controls update autofill settings and keep LinkedIn blocked by default.

### Tests
- Added snippet service tests (sorting, reorder, site policy, autofill blocking).
- Added local snippet repository coverage in repository tests.

### Fixed
- Tracker full-page date inputs now keep consistent width and alignment in both the filter row and follow-up column.
- Snippet popup now auto-activates on allowed pages when focusing editable fields (when popup is enabled).
- Snippet popup insertion is now more reliable when selecting a popup item after focus changes.
- Snippet popup now docks in the bottom-right corner to avoid overlap with browser-native autofill dropdowns.

### Changed
- Removed the starter-snippets action from the Snippets tab.
- Snippets tab now shows clearer popup enabled/disabled status and requests site access when enabling popup mode.
- Removed "Block this site" and "Always allow" actions from the in-page snippet popup; popup control is now only via the Snippets tab enable/disable toggle.
- Settings layout was decluttered: appearance card removed, advanced/rare actions moved into collapsible sections, and secondary actions use smaller button sizing.
- Snippets tab now opens the New Snippet form only when **Add snippet** is clicked.
- Snippets now support icon selection and icon display in list/popup.
- Snippet popup now shows value preview plus separate **Copy** and **Insert** actions per snippet, and includes a quick **Disable popup** control.
- Airtable card now has a compact mode with **Airtable Sync** always visible and setup inputs behind expand/collapse.
- Settings now use a single **Save changes** action for profile + non-secret settings, and sync to Airtable when enabled.
- Side-panel navigation moved into the header area to avoid bottom-bar clipping/overlap.
- AI connection now follows the same dropdown setup style as Airtable connection.
- Snippet popup cards are now clickable for insert (no separate Insert button), with Copy kept in the card header.
- Write tab result card now places **Save to tracker** at the bottom, below revision controls.
- Added basic hover/cursor polish across buttons and interactive surfaces.

## 2026-12-11 - Milestone 5: Tracker

### Added
- Tracker backend messages: list/save/remove, upsert from Write draft, dashboard, CSV export/import, bulk status, bulk delete.
- Side-panel Tracker tab with search, status chips, dashboard snapshot, compact list and editable detail view.
- Full-page tracker entrypoint (`tracker.html`) with table view, filters, inline edits, bulk actions, CSV export/import.
- Write card 5 **Save to tracker** action to create/update applications directly from Write flow.
- Follow-up due count wired to extension toolbar badge.

### Tests
- Added tracker service tests (application creation, status behavior, CSV roundtrip, dashboard metrics).

## 2026-12-11 - Milestone 4: Research

### Added
- Company research card in Write flow (**Research company** / **Refresh company research**).
- Background `research.company` message and research service.
- Company summary is now stored in write draft and sent to letter generation prompts.
- Unit tests for company research URL/origin helpers.

### Behavior
- Research reads only the company's own site (same domain), up to 3 pages (`/`, `/about`, `/careers`), summarizes key facts, and writes the summary back into the draft for editing.
- LinkedIn URLs are blocked for research.

### Fixed
- Research now requests per-site permission first, so missing host access no longer appears as a vague internet-connection failure.
- Research now writes a fallback manual summary when AI returns empty text.

### Changed
- Result-card actions were simplified: Copy is separated, and quick style/refinement buttons were removed.
- Added optional max-character control and **Adjust to max characters** rewrite action.
- Company research now summarizes the currently open company-site page instead of auto-crawling multiple pages.
- Company summary is auto-seeded from captured job-post text when possible.

### Changed (follow-up UX)
- Default max-character target for letters is now 800.
- Generate card removed tone chips; it now focuses on model, length, additional instructions and max characters.
- Result card replaced the old adjust action with a freeform **Revision request** input ("reply" style edits).
- Letter generation/refinement now retries once if the model returns incomplete output (for example only a sign-off).

### UI
- Tracker controls were adjusted to prevent action-button clipping in narrow panel layouts.

### Fixed
- LinkedIn job capture now extracts the separate **About the company** section and stores it as company summary, instead of relying only on job-description text.

## 2026-12-11 - Milestone 3: Letters (core)

### Added
- Generate card in Write tab: tone chips, length selector, model selector, effort and extra emphasis.
- Result card: editable letter text, word count, usage tokens and estimated cost line, copy, regenerate and refinement actions (Shorter, More formal, Warmer, custom instruction).
- Short message version button (300-char intro text) with copy.
- Background letter service (`letter.generate`, `letter.refine`, `letter.shortMessage`) using the existing Claude client in the background worker only.
- Prompt builder with XML-style tagged context, untrusted-content guard, style samples and banned phrases.
- Contact stripping before API calls (phone/email/address removed from resume text) and local signature append after generation.
- Settings → My profile card for resume/about-me/full name/sign-off/contact details/style samples/banned phrases.
- Unit tests for prompt building and letter service.

### Changed
- Job capture now pre-fills recruiter/company context more consistently for letter generation.
- The Write flow now continues through all four cards: Job post → Extra details → Generate letter → Result.

### Notes
- Download PDF/Word and "Answer with DUX" context-menu flow are still pending follow-up work.

## 2026-12-11 - Milestone 2: Capture

### Added
- Capture service: the side panel asks the background to capture the active tab; a script is injected only after the click, reads the page, and exits.
- Site adapters in one registry: LinkedIn job post, LinkedIn profile (recruiter) and a generic adapter (schema.org JobPosting data, then Readability, then main/body text).
- Text cleaning: collapses whitespace, removes navigation and cookie lines and duplicates, trims to 12,000 characters with a notice.
- Page detection with editable URL rules; the header shows the page type. Capture buttons are disabled with a one-line hint when they don't apply.
- Warnings for missing or very short descriptions, closed jobs and trimmed pages.
- Write tab: Job post card and Recruiter card with editable fields that show where each value came from, collapsible text preview, Recapture and New application. Work in progress is saved and restored.
- Safety: job capture never runs on non-job LinkedIn pages or profiles, and recruiter capture never runs off a profile.
- Tests with synthetic sample pages (jsdom): LinkedIn job, changed layout, profile, JobPosting data, article with closed notice, long pages, LinkedIn safety rules.

### Changed
- The second card is now framed as optional enrichment only. Job-post capture is the primary path for basic details.
- Button labels now read **Capture company details** / **Capture recruiter details** to reduce confusion.
- Capturing a LinkedIn job post now also pre-fills card-2 details from the same page when available (company profile link, recruiter name/profile/title) so extra navigation is often unnecessary.

## 2026-12-11 - Milestone 1: Skeleton

### Added
- WXT + React + Tailwind + Zod + Vitest project setup, Manifest V3.
- Side panel app with header (name, current site, theme toggle) and bottom navigation: Write, Tracker, Snippets, Settings.
- Automatic popup fallback when `chrome.sidePanel` is missing; Alt+Shift+D opens the panel.
- Typed messaging layer (UI client, background router).
- Local repositories for applications, snippets, profile, settings and secrets, with versioned, Zod-validated storage and migrations.
- Settings: Claude API key (masked, show/hide, Save and test, Remove) and theme.
- Claude client with shared timeout/retry and friendly error messages.
- Design tokens and base components (Button, Card, Input, Tag, Toggle, Toast).
- Unit tests for migrations, repositories, the message router, retry and Claude errors.
- README, CHANGELOG and docs/DECISIONS.md.

### Fixed
- TypeScript 7 no longer loads `@types/*` automatically; `tsconfig.json` now lists them and sets the JSX mode.




