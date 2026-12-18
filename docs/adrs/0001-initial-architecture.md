# ADR-0001: Initial Architecture

## Status
Accepted

## Context
We need a cross-browser extension to organize bookmarks with AI. The extension must work with multiple AI providers (remote and local) and integrate directly with the browser's native bookmark tree.

## Decision
- **WXT** as the extension framework (Vite-based, cross-browser MV3/MV2 output from one codebase).
- **Svelte 5 + TypeScript** for UI, **Tailwind CSS 4** for styling.
- **Multi-protocol AI adapters** behind a common interface: OpenAI-compatible (covers Ollama, LocalAI, LM Studio, Groq, OpenRouter, vLLM), Anthropic (native Messages API), Google Gemini (native REST API).
- **Folder-based organization** as primary (native bookmark tree manipulation via `browser.bookmarks` API), with virtual tags stored in `browser.storage.local` as supplementary.
- All AI network calls routed through the **background service worker** to avoid CORS issues in popup/options contexts.
- API keys stored in `browser.storage.local` without additional encryption (browser sandbox is the security boundary).

## Alternatives Considered
- **Plasmo**: a popular cross-browser extension framework with built-in React support and declarative content scripts. Rejected because it is React-centric and has weaker Svelte support compared to WXT.
- **React / Vue**: mainstream frontend frameworks with large ecosystems. Rejected because they ship a heavier runtime and produce larger bundles — Svelte compiles away and suits the constrained extension popup environment.
- **Single OpenAI-compatible adapter only**: use one adapter for all providers by targeting the OpenAI `/v1/chat/completions` format. Rejected because Anthropic and Gemini have different enough APIs (system message handling, content blocks) that a generic adapter produces worse results or breaks.
- **Client-side encryption for API keys**: encrypt keys at rest in `browser.storage.local` using a passphrase or derived key. Rejected because the encryption key would be stored alongside the ciphertext in the same extension storage, adding complexity without real security.

## Consequences
- **Positive**: Single codebase builds for Chrome, Firefox, and Edge. Adding a new AI provider requires only one adapter class (~50 lines). Svelte keeps the popup fast and the bundle small (~149 KB total).
- **Negative**: WXT is a younger framework than Plasmo — smaller community, though actively maintained (~10K stars). MV3 service worker's 30s inactivity timeout means long-running tasks must be chunked.
- **Neutral**: Tailwind v4 uses `@import "tailwindcss"` instead of directives — different from most tutorials but functionally equivalent.

## Who Is Impacted
- **End users**: get a fast, lightweight extension that works across browsers.
- **Contributors**: need familiarity with Svelte 5 (runes API) and WXT's file-based entrypoint conventions.
