# Changelog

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
