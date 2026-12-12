# Decisions

Choices that differ from, or add to, SPEC.md, with the reason.

## 2026-12-12 - Higher letter limit and honest Ask answers

1. **Letter Max characters range is now 500–5,000** (default 1,000), chosen by the user so multi-question posts fit. It replaces the earlier 500–3,000 entry. No storage change was needed: the schemas already accept up to 10,000. The Ask range (100–3,000) is unchanged.
2. **Ask uses the letter honesty rules.** Ask previously said "say briefly what is missing so the candidate can fill it in", which led to fill-in gaps. It now answers honestly from real experience instead.
3. **Ask's safety net is a single retry, not a revision pass.** An answer has no greeting or sign-off to keep, so DUX simply asks again with a firmer note.

## 2026-12-12 - Honest answers instead of placeholders; per-letter Max characters

1. **No `[NEEDS: …]` placeholders.** A letter with gaps is not ready to send, so the AI now states a missing fact honestly and answers from the closest real experience. A one-pass rewrite (the same mechanism as banned phrases) is the safety net; the on-screen list of gaps is only the last fallback.
2. **Auto-raised Max characters is per draft.** When a multi-question letter is longer than the limit, DUX sets the draft's limit to length + 10%, rounded up to 100, capped at 3,000. It does not regenerate on its own (that costs money and the user may like the letter). The saved default changes only when the user types a value; **New** restores it.
3. **Saving the default moved from "any change" to "user typed it".** Previously every change to the draft's Max characters was copied to the saved preferences, which would have made the automatic raise permanent.

## 2026-12-12 - Letters address every instruction in the job post

1. **Applicant instructions in `<job>` are requirements, not ignored text.** The block is still untrusted: only text that tries to change the model's role, reveal or override the rules is ignored.
2. **Answers stay prose.** Questions are answered in order, one short paragraph each, without numbering, labels or bullets unless the post asks for them, so the letter still reads like a letter.
3. **Completeness beats the character limit only when the post asks several questions.** A simple local check (two or more numbered lines, "Q1"-style lines or lines ending in "?", limited to the application section when one is found) turns off the local cut. Otherwise the limit is enforced as before, so ordinary letters are unchanged.
4. **`[NEEDS: …]` placeholders instead of guesses**, shown as a warning before Copy. The sign-off cleaner never removes a `[NEEDS: …]` line even though it looks like `[Your Name]`.

## 2026-12-12 - Prompt-first requirement handling

1. **No deterministic JD requirement extractor.** The previous rule-based detector was removed because FAQ/headline questions in job descriptions caused false positives.
2. **Model reasons over candidate-directed instructions.** Prompt guidance now tells the model to identify and apply only applicant-directed requirements (questions to answer, required words/phrases, strict limits) from `<job>`.
3. **FAQ/self-answer guardrail in prompt.** Prompt now explicitly says to ignore company FAQ/self-answered sections (for example “What does remote mean…?” followed by company policy text) when deciding what the applicant must address.

## 2026-12-11 - Milestone 1

1. **Extra `tabs` permission.** The spec lists six permissions. The header shows the current site's domain and (milestone 2) the detected page type, which needs the tab URL without a click. `tabs` gives that. DUX still reads page content only on a user click (`activeTab` + `scripting`).
2. **Extra dependencies: `lucide-react` and `@fontsource-variable/inter`.** Spec section 13 requires the Lucide icon set and the Inter font, but section 4 does not list them. Inter is bundled locally so no font is fetched from the internet. Approved by the user.
3. **`anthropic-version: 2023-06-01`.** This is the spec's value and is still accepted; the docs list 2026-10-21 as the newest. We keep the proven value and can bump it later. Source: https://platform.claude.com/docs/en/api/versioning
4. **`anthropic-dangerous-direct-browser-access: true` header.** Required by the Claude API for calls made straight from a browser extension. Acceptable for a personal unpacked extension (spec section 16). If the Claude organisation blocks browser calls, the key test shows a clear message.
5. **Popup fallback.** If `chrome.sidePanel` is missing, the action opens `sidepanel.html` as a toolbar popup. The shortcut opens it in a tab. Chosen at runtime in the background worker.
6. **`tsconfig.json`.** TypeScript 7 does not auto-load `@types/*`, so `types` is set explicitly (`chrome`, `react`, `react-dom`) and `jsx` is `react-jsx`.
7. **Secrets never reach the UI.** The Settings screen only learns whether a key exists (`secrets.status`). Testing a typed key saves it first, then the background tests the saved key.

## 2026-12-11 - Milestone 2

1. **jsdom (dev-only) for tests.** Adapters are tested against saved HTML, which needs a DOM outside the browser. jsdom is a dev dependency only and is not in the built extension. Approved by the user.
2. **Per-site access button instead of relying on ctiveTab.** In the side panel, ctiveTab is not reliably granted for the tab being viewed (it is tied to clicking the toolbar icon on that tab), and testing showed capture failing on a LinkedIn job page. DUX now shows the browser's real error and an **Allow DUX on <site>** button that requests that one site as an optional host permission (already declared in the manifest, spec section 4). Access is only requested on a click, only for the current site, and removable by the user. Capture itself still happens only when the user presses Capture; the LinkedIn rules in spec section 3 are unchanged.
3. **Page rules and selectors are built-in config for now.** They live in `features/capture/config.ts`, validated by a Zod schema, ready for the Settings editor, which comes later (spec section 12). The `linkedin-other` rule matches every other LinkedIn page, so generic capture can never run on LinkedIn (spec rule 1).
4. **Capture script runs in the isolated world and passes data through globals.** The background sets the input, injects `capture.js` (a WXT unlisted script), then reads and deletes the output. Nothing stays on the page, and the page's own scripts can't see it.
5. **Layer 3 (optional Haiku extraction) is not built yet.** Spec section 7 calls it optional and it needs the Claude client work in milestone 3. When no description is found DUX shows a warning and manual paste, as the spec requires.
6. **Company website.** Filled from schema.org data when present, otherwise from the page's own address unless it's a job board or ATS host.
7. **Links.** Links are collected from the captured page only (max 100, absolute, de-duplicated); DUX never opens or follows any of them.



8. **Layout-based LinkedIn reader.** LinkedIn's current job page uses generated CSS class names, so the built-in selectors matched nothing. `features/capture/linkedinLayout.ts` follows the page's visible structure instead and is tried after the configured selectors and before schema.org data and Readability. It still only reads the page the user is viewing, on a button click. Tested with a synthetic page that copies the structure only (no real LinkedIn content).
9. **Company pages can be captured (spec change approved by the user).** Most LinkedIn jobs are posted under a company, so the second capture button works on `linkedin.com/company/...` as well as `linkedin.com/in/...`. The button label follows the page type. Company capture never overwrites job-card values the user already has, and it only reads the page the user is viewing, on a click (spec section 3 unchanged). SPEC.md sections 7 and 14 were updated to match.
10. **Card 2 is optional enrichment, not a required step.** Job-post capture already provides the basic fields in most cases. The UI text now says this clearly, and the button labels were changed to **Capture company details** / **Capture recruiter details**.
11. **Job capture also pre-fills card 2 when possible.** On LinkedIn job pages, card-1 capture now extracts company profile and recruiter details shown on the same post and places them into card 2 automatically. Users only need to open a separate profile/company page when those details are missing.

## 2026-12-11 - Milestone 3

1. **Letter-generation core shipped before downloads/context-menu Q&A.** The milestone now includes prompt building, generation/refinement/short-message, usage cost display and profile editing; PDF/Word export and "Answer with DUX" are deferred follow-up work.
2. **Background-only API path maintained.** All Claude calls remain in the background worker (`letter.generate`, `letter.refine`, `letter.shortMessage`), so the UI still never sees API keys.
3. **Streaming UI effect is local for now.** The result appears progressively in the textarea after a completed API response to keep the writing experience responsive while preserving the existing typed request/response message bus. True network streaming events are a follow-up.

## 2026-12-11 - Milestone 4

1. **Research implementation uses controlled direct fetch + summarization.** The spec asks for Anthropic server-side web fetch tooling; this milestone implements same-domain page fetch in the background worker (`/`, `/about`, `/careers`, max 3) followed by Claude summarization. This preserves user control, keeps LinkedIn blocked, and avoids broad crawling while delivering the intended workflow.
2. **Strict domain boundary.** Research URLs are constrained to the same registrable domain as the company website input. This prevents accidental cross-site fetches.
3. **Manual-friendly fallback.** If AI summary output is empty, DUX now writes a fallback summary from fetched text so the user can edit manually instead of seeing a blank state.
4. **Simplified result actions.** The result card now focuses on copy + optional character-limit adjustment, removing multiple style shortcut buttons to reduce UI clutter.
5. **Research interaction simplified.** Instead of automatic multi-page crawling, research now summarizes the active company-site page (the user chooses the page by navigating there) and keeps manual summary editing as the fallback-first workflow.
6. **Letter controls simplified for revision-first workflow.** Tone chips and the separate "adjust to max characters" action were removed. The flow now uses (a) optional additional instructions during generation and (b) a freeform revision-request box after generation.
7. **Default target length set to 800 chars.** New drafts start at 800 max characters to give a short but complete default output.
8. **Short/incomplete model outputs are retried once.** If the model returns sign-off-only or otherwise too-short content, DUX retries with a stricter prompt before showing an error.

## 2026-12-11 - Milestone 5

1. **Tracker scope shipped as practical core.** Side-panel tracker + full-page table + CSV + bulk actions are implemented in local storage first, matching milestone intent without Airtable sync yet.
2. **Column resizing deferred.** Full-page tracker supports sorting and inline editing now; resizable columns are deferred to polish to keep this milestone stable.
3. **Delete undo in side-panel flow.** A 5-second undo path is implemented in side-panel tracker delete flow; full-page bulk delete uses confirmation.

## 2026-12-11 - Milestone 6

1. **Popup trigger uses focus with enable/disable control.** When popup mode is enabled, DUX injects the popup helper on allowed tabs so snippet suggestions appear on focused editable fields; users can disable this at any time in the Snippets tab.
2. **Autofill remains blocked on LinkedIn and password fields.** This keeps the LinkedIn safety rule from SPEC section 3 intact and avoids unsafe insertions into credential fields.
3. **Popup site-control buttons removed.** The in-page popup no longer has "Always allow" and "Block this site" actions; popup behavior is controlled from the Snippets tab toggle, which matched user feedback better.

## 2026-12-11 - Milestone 7

1. **Schema-first Airtable connection test.** DUX validates the exact tables/fields via Airtable metadata API before enabling sync, so setup errors are explicit.
2. **Batched upsert sync model.** Save-to-Airtable writes only unsynced local application/snippet records in chunks of up to 10, then marks them synced locally.
3. **Explicit reload flow with discard guard.** Reload replaces local Applications/Snippets/Config from Airtable, but refuses by default when local unsaved changes exist unless the user confirms discard.
4. **Settings actions are grouped by frequency.** Rare actions (key test/remove, Airtable connection test) were moved into collapsible sections, while common actions stay visible.
5. **Snippet popup actions are task-focused.** The popup now prioritizes per-snippet Copy/Insert and quick Disable popup, with site allow/block controls removed per user preference.
6. **Top-header navigation in side panel.** The bottom nav was moved to the header to prevent clipping/overlap in narrow side-panel heights while keeping the same four-tab structure.
7. **Single settings save flow.** Profile and non-secret settings use one shared "Save changes" action to reduce button overload; secret key/token saves remain separate explicit actions.

## 2026-12-11 - Tracker polish (post-milestone 7)

1. **Job description promoted to first-class tracker field.** It is now editable in side-panel/full tracker, included in CSV import/export, and mapped in Airtable sync for later review quality.
2. **Table readability over dense fit.** Full tracker now uses stronger grid borders, larger base width, and minimum text-area heights to prevent clipping during column resizing.
3. **Sticky controls for long tables.** Full tracker controls and table headers are kept visible during vertical scrolling to reduce context loss while editing many rows.
4. **Popup navigation by category.** Snippet popup now groups snippets behind category tabs while preserving saved snippet order.
5. **Popup visibility is user-filtered.** Category and snippet-level inclusion are controlled from the Snippets tab and stored in autofill settings.
6. **Order save is explicit for snippet arrangement.** Reordering in the Snippets tab can be staged locally and then committed with the unified Save action, which also attempts Airtable sync.
7. **Unified snippets save action.** Snippets tab now uses one Save action for order plus popup/category visibility settings to reduce fragmented controls.

## 2026-12-12 - Multiple AI providers

1. **OpenAI, OpenRouter and LM Studio besides Claude.** Requested by the user. Spec sections 3, 4, 8 and 16 name only Claude; the same rules now apply to every provider: calls run only in the background worker, keys stay in `chrome.storage.local` (never in Airtable or exports), and data goes only to the provider the user picked. SPEC.md was updated.
2. **No new dependencies.** OpenAI, OpenRouter and LM Studio all speak the OpenAI Chat Completions format, so one small `fetch`-based client covers them; Claude keeps its own client. Request shapes per provider, from the docs: OpenAI uses `max_completion_tokens` (`max_tokens` is deprecated and rejected by reasoning models) and `reasoning_effort` (https://developers.openai.com/api/reference/resources/chat); OpenRouter uses `max_tokens` and `reasoning.effort` and reports `usage.cost` (https://openrouter.ai/docs/api_reference/parameters); LM Studio accepts `temperature`/`max_tokens` and has no effort setting (https://lmstudio.ai/docs/developer/openai-compat/chat-completions); Claude uses `output_config.effort` and temperature 0–1 (https://platform.claude.com/docs/en/build-with-claude/effort).
3. **User-entered models, max 3 per provider.** Model IDs change too often to hard-code (spec section 12 already asks for "add new IDs without code changes"). Every parameter is optional and is only sent when set, because models differ in what they accept. Models are referenced as `provider:modelId`; older plain IDs (for example `claude-haiku-5-5` in saved drafts) are read as Claude models, and new installs and existing ones get the two Claude models as editable starter entries.
4. **No schema version bump.** The new settings and secrets fields have defaults, so data saved by the previous version still parses unchanged. The old global `effort` setting is ignored (effort is now per model).
5. **Streaming for every provider.** A slow or local model can take longer than Chrome's 30-second fetch rule for service workers, so responses stream (bytes keep arriving), a 90-second stall timeout stops hung requests, and a light keep-alive runs while an AI call is in progress. Source: https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle. AI calls don't retry network errors or timeouts, so a slow request can't multiply the wait.
6. **New host permissions** for `api.openai.com` and `openrouter.ai`. LM Studio uses the existing optional `http://*/*` permission and asks for `http://localhost/*` (all ports) only when the user presses **Test connection**; without it Chrome would block the call because LM Studio doesn't send CORS headers by default.
7. **Key tests don't generate text.** Claude, OpenAI and LM Studio list models (`GET /models`); OpenRouter's model list is public, so its test uses `GET /key`. Found model IDs are offered as suggestions in the model field.
8. **Revision edits the current letter.** Before, a revision regenerated the whole letter from the job and then ran regex clean-up, which ignored most requests and lost the greeting and sign-off. Now the model receives the current letter and the request in separate tags, with instructions to change only what was asked. The model writes only greeting + body for both generate and revise; DUX removes any closing it writes anyway and adds the user's sign-off locally (spec section 8 already keeps contact details local), so the sign-off can't be lost or duplicated.
9. **Max characters includes the signature block.** The prompt gets the character budget left after the sign-off, and the final letter is trimmed at a sentence end so it never stops mid-word.
10. **Reasoning text from local models is removed.** Some open models print `<think>…</think>` before the answer; DUX strips it.
11. **Cover letter in the tracker table and CSV.** Requested by the user; mirrors the Job description column. CSV import now follows RFC 4180 so multi-line letters round-trip.

## 2026-12-12 - Manual job entry and letter history

1. **Manual job entry.** Requested by the user so DUX also works outside LinkedIn. The job fields are always visible; capture just fills them. LinkedIn rules (spec section 3) are unchanged: typing never touches any page.
2. **Editable job description stored on the draft.** `jobForm.description` holds the text the AI reads. It is unset in drafts saved before this change, and then DUX falls back to the captured text, so old drafts behave as before without a schema version bump. `jobForm.jobUrl` works the same way.
3. **Tracker matching by saved ID.** Hand-typed jobs may have no URL, so the draft remembers the application ID it was saved to (`savedApplicationId`) and matches on that first, then on the job URL.
4. **History of 5.** The draft's `letterVersions` keeps only the newest 5 results. Restore/Undo copies an earlier text back as the current letter and keeps the history, so it works like undo and redo. Hand edits in the result box are not separate history entries.

## 2026-12-12 - Extension icon

1. **Original artwork.** The user's reference image is a watermarked stock icon, so DUX's icon is a new drawing of the same idea (open rounded frame, diagonal pencil, three sparkles) rather than a copy, using the design-token gradient (#6366F1 → #A855F7 → #EC4899).
2. **No new dependencies.** The PNGs were rendered once from the SVG source and committed; WXT adds `public/icon/{size}.png` to the manifest automatically. The SVG source lives in `docs/assets/` so it isn't shipped in the extension.

## 2026-12-12 - Keys and connection setup

1. **Format checks on keys and IDs.** The user pasted an Airtable Base ID into the token field and couldn't remove it. Values are now checked by their documented prefixes before saving (Airtable tokens "pat", base IDs "app"; Claude "sk-ant-", OpenRouter "sk-or-", OpenAI "sk-"). LM Studio tokens have no documented prefix, so only obvious Airtable values are rejected there. The background repeats the check so nothing invalid is stored.
2. **One shared key field.** Saving, replacing, removing (with a confirm click) and status messages work the same for every provider and for Airtable (`SecretField.tsx`). Saved values are still never sent back to the UI.
3. **Test before save.** Airtable Test connection takes the Base ID and table names currently on screen, falling back to saved values, so the user isn't asked to save something that might be wrong. A pasted airtable.com URL is reduced to its "app…" ID.

## 2026-12-12 - Two-way Airtable sync

1. **Sync is two-way.** Spec section 10 has separate Save (upload) and Reload (replace local) actions and assumes Airtable isn't edited by hand. The user keeps data in Airtable and expects it in DUX, so one **Sync** now downloads, merges and uploads. Reload stays as an explicit "replace local with Airtable" action. SPEC.md was updated.
2. **Merge rules** (`features/sync/merge.ts`): records match by Airtable record ID, then Local ID. A record with unsent DUX edits keeps the DUX version; otherwise Airtable's wins. Synced records missing from Airtable were deleted there and are removed. DUX-only fields (activity log, letter versions, snippet icon/pin) are kept.
3. **Deletions are tracked.** Deleting a synced record in DUX stores its Airtable record ID; the next sync deletes it there (`DELETE ?records[]=…`, 10 per call, https://airtable.com/developers/web/api/delete-multiple-records). Undo delete cancels this.
4. **Rows made in Airtable.** They have no Local ID, so their Airtable record ID becomes the DUX ID. Select values are matched ignoring case and spacing; unknown ones fall back to a safe default instead of dropping the row.
5. **Calls stay within the free plan.** A sync lists each table (1 call per 100 rows) and writes only changed records (1 call per 10), so typical use stays far below 1,000 calls a month. There is still no automatic background sync.
6. **Work done during a sync is never lost.** The sync works on a snapshot; afterwards `reconcile` applies its result only to records unchanged since the snapshot. Records edited/added meanwhile stay pending; records deleted meanwhile stay deleted (their new Airtable rows are queued for deletion). `configDirty` is cleared only if `configVersion` didn't change. Airtable meta is written through one queue so parallel updates (call counter, deletions) don't overwrite each other.
7. **Unreadable rows aren't deletions.** A row that exists but can't be read leaves the matching DUX record untouched. If more than half of a table's rows (3 or more) can't be read, the sync stops, because that usually means renamed columns.
8. **First sync keeps local values.** A key counts as filled in DUX when it differs from the default; those are kept and uploaded, the rest come from Airtable. A browser with any record that has an Airtable record ID isn't treated as a first sync, so updating DUX doesn't overwrite local settings.

## 2026-12-12 - Config portability and phrase enforcement

1. **New application keeps card-4 preferences.** User asked to avoid retyping Generate-letter settings every time. New application now clears only job/application-specific content and keeps tone, length, model, additional instructions, and max characters.
2. **Write preferences are persisted in settings.** These values are now stored in non-secret settings (`writePreferences`) so they can travel through export/import and Airtable Config sync.
3. **Export/import scope includes snippets.** The user wanted setup portability between browsers. The config transfer bundle includes non-secret settings + profile + snippets, but excludes secrets (API keys and Airtable token) by design.
4. **Phrase blocking is exact and case-insensitive.** "Phrases to avoid" now has active enforcement: when a generated/revised letter still contains a blocked phrase, DUX runs one automatic rewrite pass to remove exact phrase matches. This keeps behavior predictable and avoids aggressive semantic rewrites.
5. **Airtable Config sync expanded via row keys, not schema changes.** Config table columns stay `Key`, `Value`, `Type`, `Updated`; new behavior is represented by additional keys (for example `write_preferences`, `full_name`, `theme`, `weekly_goal`). This avoids structural table migrations.

## 2026-12-12 - Tracker save flow and link shortcuts

1. **First-save popup, quick updates after.** To avoid repeated friction, Write tab asks for save status/details only on first save from a draft, then uses direct updates for later saves from that same draft.
2. **Status options simplified at save time.** Popup intentionally offers only two save statuses: `Saved` (save for later) and `Applied`, which matches the user workflow.
3. **Applied date defaults to today, still editable.** Choosing `Applied` auto-fills today’s date but keeps manual edit available in the popup.
4. **Conditional popup fields.** Save popup hides fields already filled in the sidepanel draft context (currently company website), so users only fill missing data.
5. **`companyProfileUrl` added as first-class application data.** Company LinkedIn profile URL is now persisted in local tracker storage, CSV, and Airtable Applications mapping.
6. **Open-shortcut UX for links.** Full tracker and sidepanel now include direct open-in-new-tab shortcuts for all URL fields, reducing copy/paste navigation.
7. **Sticky Save footer in Write tab.** Save to Tracker lives in a sticky glass footer with extra bottom spacing to stay visible without blocking lower content.

## 2026-12-12 - Save popup completion rule, tag generation and Airtable errors

1. **Popup trigger now depends on missing important fields.** Instead of first-save-only, popup appears on save/update while any important field is empty (`status`, `contactEmail`, `companyWebsite`, `notes`). Once complete, save/update is direct.
2. **`Applied via` only for Applied.** The popup only renders `Applied via` when effective status is `Applied`; this keeps Save-for-later flow minimal.
3. **Contact email added to save popup.** This fills tracker data earlier and reduces empty rows.
4. **AI tags are best-effort and letter-dependent.** Tags are generated in background only when a cover letter exists and tracker tags are still empty. No cover letter means no tag generation call.
5. **Airtable error details are surfaced.** 422/other request failures now show Airtable's message (for example unknown field names) so base fixes are clear.

## 2026-12-12 - Write tab UI polish (phase A)

1. **Max characters replaces the Length choice.** Two controls could contradict each other (for example "Detailed" with a 500-character limit). The prompt now asks for about `maxChars / 6` words. The `length` field stays in stored data for compatibility but is no longer shown or sent.
2. **Max characters range is 500–3,000, default 1,000.** Chosen by the user. Stored values outside this range are clamped when the Write tab loads. The schema still accepts the old wider range, so older data and Airtable rows never fail to load.
3. **Typing is validated on blur, not per keystroke.** The input is a text box with a numeric keypad, so partial numbers like "1" while typing "1500" are allowed.
4. **`notifications` permission added.** Used only for the optional "result ready" alert. The on/off switch lives in a separate browser-only store (`dux:local-prefs`), so it is never synced to Airtable or included in config export, like the API keys.
5. **Button variants have one meaning each.** AI actions share a violet→pink style so users can see which buttons cost tokens. Utility and text actions are visually quieter than commit actions.
6. **Open-link actions moved into URL fields.** One icon per field replaces separate button rows. This removes the duplicates that did the same thing.

## 2026-12-12 - Ask mode (phase B)

1. **Ask is a mode of card 4, not a separate tab.** It reuses the job context, model choice and result area the user already has open. This also covers the spec's "Answer application questions" need from inside the panel. The context-menu entry point (section 8) remains a possible later addition.
2. **Separate question box and limit.** "Additional instructions" stays letter-only, so switching modes never mixes one-off questions into saved letter preferences. Ask has its own max characters (100–3,000, default 500), because form answers are usually shorter.
3. **Answers are kept on the draft and merged into Application.qa on save**, matched by question text (case- and spacing-insensitive). Newest answer wins. This reuses the existing `qa` field and its Airtable "Q&A" column, so there is no schema or table change.
4. **No sign-off or greeting on answers**, and answers are trimmed locally at a sentence end to respect the limit.

## 2026-12-12 - Consistent UI across DUX (phase C)

1. **Destructive actions use the `danger` style and offer Undo where possible.** This replaces the plain "Undo delete" button and grey Delete buttons, so the risky action always looks the same.
2. **Snippets popup on/off became a switch.** A labelled switch shows the current state at a glance. It calls the same toggle as before.
3. **Tracker dashboard shows only statuses in use.** Nine zero-count tags were noise in the narrow panel; the full list is still in the filter chips.
4. **Autofill popup stays dark.** It sits on arbitrary websites and must not depend on DUX's theme; only radius, accents and button shapes were aligned with the side panel.
