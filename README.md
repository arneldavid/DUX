# DUX

A personal Chrome and Brave extension that helps you apply for jobs faster and better:

- **Write** honest, tailored cover letters with Claude (coming in milestone 3).
- **Track** every application in one place, locally and optionally in your own Airtable base (milestones 5 and 7).
- **Snippets**: saved text you can copy or insert into any web form (milestone 6).

> **Status: milestone 1 of 8 (skeleton).** The side panel, navigation, settings and Claude API key test work. Capture, letters, tracker and snippets are placeholders for now. See [CHANGELOG.md](CHANGELOG.md).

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
  entrypoints/   background.ts (service worker), sidepanel/ (React app)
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
