# Kupangai

[![Support development](https://img.shields.io/badge/Support_development-pink?logo=githubsponsors&logoColor=white)](https://buy.polar.sh/polar_cl_f5zGuURyxk09XW0WAJSlzakaBIFDzoTapLZGs1EVTml)
[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](LICENSE)

> *Kupanga* (Swahili) — to organize, classify, put in order.
> **Kupangai** blends this with *AI*: intelligent bookmark organization.

A cross-browser extension that uses AI to organize, clean up, and maintain your native browser bookmarks. Works with remote AI providers (OpenAI, Anthropic, Google Gemini) and local inference servers (Ollama, LocalAI, LM Studio, vLLM).

## Features

Kupangai is fully functional for free. A small one-time license unlocks extra power features and helps sustain development.

### Free

- **AI-powered organization** — Categorizes uncategorized bookmarks into folders using your preferred AI model. Preview suggested moves before applying.
- **Broken link detection** — On-demand health check for all bookmarks: dead links, timeouts, and redirects. Offers Wayback Machine archived versions for broken URLs.
- **Duplicate detection** — Finds exact duplicates (identical URLs), near-duplicates (same page, different URL), and title-based matches. Filter by type to review, delete or export only those.
- **Quick search** — Instant search overlay across all bookmarks.
- **Empty folder cleanup** — Scan and remove empty bookmark folders left behind after reorganization.
- **Dark mode** — Follows your system preference.
- **Multi-provider AI** — Bring your own key. Supports any OpenAI-compatible endpoint (OpenAI, Ollama, LocalAI, LM Studio, Groq, OpenRouter, vLLM), Anthropic (Claude), and Google Gemini natively.
- **Dynamic model picker** — Fetches available models from your server for easy selection.
- **Privacy-first** — No analytics and no Kupangai servers. API keys stay in your browser, never synced. See the [privacy policy](https://kupang.ai/privacy/).
- **Keyboard shortcut** — `Alt+Shift+B` to open the popup.

### Pro

Unlock with a [license key](https://buy.polar.sh/polar_cl_f5zGuURyxk09XW0WAJSlzakaBIFDzoTapLZGs1EVTml):

- **Re-organize all bookmarks** — Re-categorize your entire bookmark collection, not just uncategorized ones.
- **Auto-organize** — Automatically categorizes new bookmarks as you add them.
- **AI-generated tags** — Automatically generate relevant tags for your bookmarks using AI, with a 50-tag cap.
- **Bookmark notes** — AI-generated descriptions for your bookmarks, editable inline.
- **Periodic health checks** — Scheduled background checks to keep your collection healthy.
- **Export reports** — Export health check and duplicate reports as CSV or JSON.

## Support Development

Kupangai is open-source under AGPL-3.0. If you find it useful, consider [purchasing a license](https://buy.polar.sh/polar_cl_f5zGuURyxk09XW0WAJSlzakaBIFDzoTapLZGs1EVTml) to unlock Pro features and support ongoing development. Every license helps keep the project maintained and growing.

## Supported Browsers

| Browser | Manifest | Status |
|---------|----------|--------|
| Chrome  | V3       | Supported |
| Edge    | V3       | Supported |
| Vivaldi | V3       | Supported |
| Firefox | V2       | Supported |
| Safari  | —        | Not yet   |

## Installation

- **Chrome / Edge / Vivaldi:** download `kupangai-<version>-chrome.zip` (or `-edge.zip`) from the [latest release](https://github.com/kupangai/kupangai/releases/latest), unzip it, open `chrome://extensions`, enable Developer mode and click "Load unpacked".
- **Firefox:** release zips on GitHub are **not signed**, so Firefox refuses to install them permanently (it may report the file as "corrupt"). Use `about:debugging#/runtime/this-firefox` → "Load Temporary Add-on" (lasts until restart), or install from addons.mozilla.org once listed.

Store listings are being prepared; see [docs/publishing.md](docs/publishing.md).

## Getting Started

### Prerequisites

- [mise](https://mise.jdx.dev/) (recommended) or [Node.js](https://nodejs.org/) 24+

### Install

```sh
git clone https://github.com/kupangai/kupangai.git
cd kupangai
```

**With mise:**

```sh
mise install   # installs Node 24
npm install
```

**Without mise:**

```sh
# Make sure Node.js 24+ is installed, then:
npm install
```

### Development

**With mise:**

```sh
mise run dev            # Chrome with HMR
mise run dev:firefox    # Firefox with HMR
```

**Without mise:**

```sh
npm run dev             # Chrome with HMR
npm run dev:firefox     # Firefox with HMR
```

Then load the extension in your browser:

- **Chrome/Edge/Vivaldi**: Go to `chrome://extensions`, enable Developer mode, click "Load unpacked", select `.output/chrome-mv3/`
- **Firefox**: Go to `about:debugging#/runtime/this-firefox`, click "Load Temporary Add-on", select any file in `.output/firefox-mv2/`

### Build

**With mise:**

```sh
mise run build:all      # production build for all browsers
mise run zip:all        # build + zip for distribution
```

**Without mise:**

```sh
npm run build           # production build for Chrome
npm run build:firefox   # production build for Firefox
npm run zip             # build + zip for Chrome
npm run zip:firefox     # build + zip for Firefox
```

### Type Check & Test

```sh
npm run check           # Svelte type checking
npm run test            # run tests
```

## Configuration

After installing the extension, click the extension icon and open **Settings** (gear icon):

1. **AI Provider** — Select your provider type, enter the base URL and API key, choose a model (or fetch the list from your server), and hit "Test Connection".
2. **Organization** — Toggle auto-organize, allow/disallow new folder creation, set batch size.
3. **Health Checks** — Enable periodic checks and set the interval.

### Example Provider Configs

| Provider | Type | Base URL | Model |
|----------|------|----------|-------|
| OpenAI | OpenAI-Compatible | `https://api.openai.com/v1` | `gpt-4o` |
| Ollama (local) | OpenAI-Compatible | `http://localhost:11434/v1` | `llama3` |
| Anthropic | Anthropic | `https://api.anthropic.com` | `claude-sonnet-4-20250514` |
| Gemini | Google Gemini | `https://generativelanguage.googleapis.com` | `gemini-2.0-flash` |
| Groq | OpenAI-Compatible | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` |
| LM Studio (local) | OpenAI-Compatible | `http://localhost:1234/v1` | (your loaded model) |

## Releasing

Use the `release` agent skill (`.agents/skills/release`), or do it by hand:

```sh
npm version X.Y.Z --no-git-tag-version   # updates package.json and the lockfile
git commit -am "Release vX.Y.Z"
git tag vX.Y.Z
git push origin main vX.Y.Z
```

The release workflow fails if the tag does not match the `package.json` version. It then builds Chrome, Firefox and Edge zips, plus a sources zip, and attaches them to a GitHub Release.

## Building from source

Required by addons.mozilla.org reviewers, and handy for anyone verifying a release. Needs Node.js 24+ and npm.

```sh
npm ci
npx wxt zip --browser firefox   # output in .output/ (also writes the sources zip)
```

`POLAR_ORG_ID` (optional) sets the Polar organization used to validate license keys; without it, license validation is disabled. No other environment variables are needed.

## Tech Stack

- [WXT](https://wxt.dev) — Cross-browser extension framework
- [Svelte 5](https://svelte.dev) — UI framework
- [TypeScript](https://www.typescriptlang.org/)
- [Tailwind CSS 4](https://tailwindcss.com/)
- [Vitest](https://vitest.dev/) — Testing

## License

[AGPL-3.0](LICENSE)
