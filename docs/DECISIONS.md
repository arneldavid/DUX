# Decisions

Choices that differ from, or add to, SPEC.md, with the reason.

## 2026-12-11 - Milestone 1

1. **Extra `tabs` permission.** The spec lists six permissions. The header shows the current site's domain and (milestone 2) the detected page type, which needs the tab URL without a click. `tabs` gives that. DUX still reads page content only on a user click (`activeTab` + `scripting`).
2. **Extra dependencies: `lucide-react` and `@fontsource-variable/inter`.** Spec section 13 requires the Lucide icon set and the Inter font, but section 4 does not list them. Inter is bundled locally so no font is fetched from the internet. Approved by the user.
3. **`anthropic-version: 2023-06-01`.** This is the spec's value and is still accepted; the docs list 2026-10-21 as the newest. We keep the proven value and can bump it later. Source: https://platform.claude.com/docs/en/api/versioning
4. **`anthropic-dangerous-direct-browser-access: true` header.** Required by the Claude API for calls made straight from a browser extension. Acceptable for a personal unpacked extension (spec section 16). If the Claude organisation blocks browser calls, the key test shows a clear message.
5. **Popup fallback.** If `chrome.sidePanel` is missing, the action opens `sidepanel.html` as a toolbar popup. The shortcut opens it in a tab. Chosen at runtime in the background worker.
6. **`tsconfig.json`.** TypeScript 7 does not auto-load `@types/*`, so `types` is set explicitly (`chrome`, `react`, `react-dom`) and `jsx` is `react-jsx`.
7. **Secrets never reach the UI.** The Settings screen only learns whether a key exists (`secrets.status`). Testing a typed key saves it first, then the background tests the saved key.
