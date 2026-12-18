# ADR-0005: Quick Search

## Status
Accepted

## Context
Users with large bookmark collections need a fast way to find bookmarks without navigating the folder tree.

## Decision
- Add a persistent search bar at the top of the popup.
- Use `browser.bookmarks.search()` for the query — it matches against title and URL natively and is fast even on large collections.
- Display results as a flat list with folder path shown per result.
- Search is a separate view that overlays the current tab content when active.

## Alternatives Considered
- **Local search index with Fuse.js**: build a client-side fuzzy search index over all bookmarks for typo-tolerant matching. Rejected because it adds bundle size and memory overhead — the browser's built-in search is sufficient and already optimized.
- **Embedding-based semantic search**: generate vector embeddings for bookmarks and use cosine similarity to find semantically related results. Rejected because it requires storing vectors locally or calling an AI API per search — too heavy for v1.
- **Omnibox integration**: register a keyword via `chrome.omnibox` so users can search bookmarks from the address bar. Rejected because it is Chrome-only and offers limited UI for displaying results.

## Consequences
- **Positive**: instant search with zero indexing overhead. Works on collections of any size.
- **Negative**: search is substring-based, not fuzzy — "javascrpt" won't match "JavaScript". Acceptable for v1.
- **Neutral**: search results don't include tags or notes (browser API only searches native title/URL).

## Who Is Impacted
- **Power users with large collections**: primary beneficiaries.
- **All users**: search bar is always visible but non-intrusive.
