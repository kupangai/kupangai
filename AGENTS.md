# Agents

Context that cannot be inferred from the source code alone.

## Project Decisions

- **API key storage**: Keys are stored in plain `browser.storage.local` (not synced, not encrypted). This is intentional — the browser sandbox already isolates extension storage, and client-side encryption with a key stored alongside the ciphertext adds no real security. Do not add an encryption layer.
- **`<all_urls>` is an optional permission**: nothing is asked at install. Health checks need it because bookmarked domains can't be known in advance; saving an AI provider requests only that origin. Request it through `src/lib/permissions.ts`, straight from a click handler (before any `await`), and make the background cope with it being missing. Do not move it back to `host_permissions`. E2E builds set `E2E_GRANT_HOSTS` because nothing can click the browser prompt.
- **Firefox builds as MV2**: WXT defaults to Manifest V2 for Firefox. This is correct for now — Firefox MV3 support is still maturing. When Firefox MV3 is stable, switch by setting `manifest: { ... }` per-browser in `wxt.config.ts`.
- **Sponsorware / license gating**: Licenses are sold via [Polar.sh](https://polar.sh) and validated at runtime against their API. The Polar organization ID is injected at build time via the `POLAR_ORG_ID` env var (see `wxt.config.ts`). Premium features gated behind `isPremiumActive()` in `src/lib/license.ts`: auto-organize, re-organize all, AI tags, AI notes, periodic health checks, and CSV/JSON exports. Free features: manual organize (uncategorized), manual health check, duplicate detection, search, empty folder cleanup. The license key is stored in `browser.storage.local` and re-validated every 24 hours.

## AI Prompt Design

- Categorization prompts (`src/lib/prompts/index.ts`) instruct the model to respond with **raw JSON only** — no markdown fences, no explanation. This is because we parse the response with a regex (`/\{[\s\S]*\}/`) to extract JSON. If you change the prompt format, update the parser in `src/lib/bookmarks/organizer.ts:parseAIResponse()` accordingly.
- The single-bookmark prompt (used by auto-organize) expects **plain text** (just the folder path), not JSON.

## Localization

See `docs/adrs/0011-localization.md`. Never hardcode user-facing text: add a key to `src/lib/i18n/locales/en.ts` and `fr.ts` and use `t()`. To add a language, create a locale file typed against `en` and register it in the picker. Export column headers and raw third-party errors stay untranslated.

## Testing

<!-- TODO: Describe your preferred testing approach (e.g., which features need integration tests vs. unit tests, whether to use wxt/testing/fake-browser, etc.) -->

## Deployment

<!-- TODO: Describe how you publish to Chrome Web Store / Firefox Add-ons if applicable (API keys, review process, etc.) -->

## Contacts

<!-- TODO: Who to reach out to for questions about this project -->
