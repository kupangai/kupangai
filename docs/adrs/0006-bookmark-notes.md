# ADR-0006: Bookmark Notes / Descriptions

## Status
Accepted

## Context
Many bookmarks have cryptic titles ("Dashboard", "Untitled", "localhost:3000"). A short AI-generated description helps users identify them.

## Decision
- Store notes in `browser.storage.local` as a map `{ bookmarkId: string }`, alongside the existing tag storage.
- AI generates notes via a dedicated prompt that takes title + URL and returns a one-line description (~80 chars).
- Notes are generated on-demand (batch or single), not automatically on every bookmark creation, to avoid unnecessary API calls.
- Users can manually edit notes.

## Alternatives Considered
- **Fetch and summarize page content**: inject a content script to extract full page text and generate a richer summary. Rejected because it requires content script injection, is slow, and fails on pages behind auth — title + URL inference is good enough for most cases.
- **Store notes in bookmark title**: append the note after a separator (e.g., `| note text`) in the native bookmark title field, requiring no extra storage. Rejected because it pollutes the native bookmark manager view and risks data loss if the title is edited externally.
- **Auto-generate on bookmark creation**: automatically generate a note for every new bookmark as it is created. Rejected because it burns API calls for bookmarks the user may delete immediately — on-demand generation is more economical.

## Consequences
- **Positive**: makes cryptic bookmarks identifiable at a glance. Useful in search results and duplicate review.
- **Negative**: notes are local-only and do not sync across devices. Notes reference bookmark IDs, which change if a bookmark is deleted and recreated (e.g., via undo).
- **Neutral**: storage scales linearly (~100 bytes per note). No impact on users who don't use the feature.

## Who Is Impacted
- **Users with messy bookmark collections**: primary beneficiaries — especially those with many "Untitled" or auto-generated titles.
- **AI provider**: note generation consumes API tokens, but the prompt is small.
