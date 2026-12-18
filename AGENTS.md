# Agents

Context that cannot be inferred from the source code alone.

## Project Decisions

- **API key storage**: Keys are stored in plain `browser.storage.local` (not synced, not encrypted). This is intentional — the browser sandbox already isolates extension storage, and client-side encryption with a key stored alongside the ciphertext adds no real security. Do not add an encryption layer.
- **`host_permissions: <all_urls>`**: Required for the background service worker to fetch arbitrary bookmark URLs during health checks. There is no way to predict which domains the user has bookmarked.
- **Firefox builds as MV2**: WXT defaults to Manifest V2 for Firefox. This is correct for now — Firefox MV3 support is still maturing. When Firefox MV3 is stable, switch by setting `manifest: { ... }` per-browser in `wxt.config.ts`.

## AI Prompt Design

- Categorization prompts (`src/lib/prompts/index.ts`) instruct the model to respond with **raw JSON only** — no markdown fences, no explanation. This is because we parse the response with a regex (`/\{[\s\S]*\}/`) to extract JSON. If you change the prompt format, update the parser in `src/lib/bookmarks/organizer.ts:parseAIResponse()` accordingly.
- The single-bookmark prompt (used by auto-organize) expects **plain text** (just the folder path), not JSON.

## Testing

<!-- TODO: Describe your preferred testing approach (e.g., which features need integration tests vs. unit tests, whether to use wxt/testing/fake-browser, etc.) -->

## Deployment

<!-- TODO: Describe how you publish to Chrome Web Store / Firefox Add-ons if applicable (API keys, review process, etc.) -->

## Contacts

<!-- TODO: Who to reach out to for questions about this project -->
