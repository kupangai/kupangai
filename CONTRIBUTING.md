# Contributing to Kupangai

Thanks for your interest in contributing! This guide covers everything you need to get started.

## Prerequisites

- [Node.js](https://nodejs.org/) 24+ (or [mise](https://mise.jdx.dev/) which installs it for you)
- A Chromium-based browser (Chrome, Edge, Vivaldi) or Firefox for testing

## Setup

```sh
git clone https://github.com/kupangai/kupangai.git
cd kupangai
npm install
```

## Development Workflow

Start the dev server with hot-reload:

```sh
npm run dev             # Chrome
npm run dev:firefox     # Firefox
```

Load the unpacked extension:

- **Chrome/Edge/Vivaldi**: `chrome://extensions` → Developer mode → Load unpacked → select `.output/chrome-mv3-dev/`
- **Firefox**: `about:debugging#/runtime/this-firefox` → Load Temporary Add-on → select any file in `.output/firefox-mv2-dev/`

The extension auto-reloads when you save a file.

## Project Structure

```
src/
├── entrypoints/
│   ├── background/       # Service worker (MV3) — all AI calls and bookmark operations
│   ├── popup/            # Extension popup UI
│   └── options/          # Full-page settings UI
├── components/           # Shared Svelte components
├── lib/
│   ├── ai/               # AI provider adapters (OpenAI-compat, Anthropic, Gemini)
│   ├── bookmarks/        # Bookmark tree, organizer, health checks, duplicates
│   ├── storage/           # WXT storage wrappers (settings, tags, notes, history)
│   ├── prompts/          # AI prompt templates
│   └── messaging.ts      # Type-safe popup ↔ background messaging
└── assets/
    └── main.css          # Tailwind CSS entry point
```

## Key Conventions

- **Svelte 5** with runes API (`$state`, `$derived`, `$effect`, `$props`)
- **Tailwind CSS 4** — styles go in utility classes, not `<style>` blocks. Dark mode uses the `dark:` variant (follows system preference).
- **TypeScript** — strict mode. No `any` unless absolutely necessary.
- **AI calls go through the background service worker** — the popup and options page send messages via `src/lib/messaging.ts`. This avoids CORS issues.

## Running Tests

```sh
npm run test            # single run
npm run test:watch      # watch mode
npm run check           # Svelte/TypeScript type checking
npm run test:e2e        # end-to-end tests (builds the extension first)
```

### End-to-end tests

E2E tests (`tests/e2e/*.e2e.ts`) use [Playwright](https://playwright.dev) to load the built Chrome extension in Chromium and drive the popup UI. A local mock server (`tests/e2e/mock-server.ts`) stands in for both the AI provider and the bookmarked websites, so no API key or network is needed. Install the browser once with `npx playwright install chromium`. Firefox is not covered (Playwright can't load extensions into it).

## Building for Production

```sh
npm run build           # Chrome (Manifest V3)
npm run build:firefox   # Firefox (Manifest V2)
```

Output goes to `.output/chrome-mv3/` and `.output/firefox-mv2/`.

## Submitting Changes

1. Fork the repository and create a branch from `main`.
2. Make your changes. Keep commits focused — one logical change per commit.
3. Run `npm run check` and `npm run test` before pushing.
4. Open a pull request against `main`. Describe what you changed and why.

## Adding a New AI Provider Adapter

1. Create a new file in `src/lib/ai/` implementing the `AIProvider` interface from `types.ts`.
2. Add the provider type to `ProviderConfig` in `types.ts` and add a preset to `PROVIDER_PRESETS`.
3. Register the adapter in `src/lib/ai/provider.ts`.
4. If the provider has a model listing API, add support in `fetchModelList()` in `src/entrypoints/background/index.ts`.

## Modifying AI Prompts

Prompts live in `src/lib/prompts/index.ts`. If you change the response format expected from the AI, update the parser in `src/lib/bookmarks/organizer.ts:parseAIResponse()` accordingly. The batch prompt expects raw JSON (no markdown fences). The single-bookmark prompt expects plain text (just the folder path).

## Architecture Decisions

See `docs/adrs/` for Architecture Decision Records that explain key design choices and their rationale.

## Code of Conduct

Be respectful, constructive, and welcoming. We're building something useful together.
