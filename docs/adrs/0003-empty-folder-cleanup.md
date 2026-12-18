# ADR-0003: Empty Folder Cleanup

## Status
Accepted

## Context
After AI-driven reorganization, the original folders often end up empty. Manual cleanup is tedious.

## Decision
- Add a "Clean empty folders" action to the dashboard.
- Recursively scan the bookmark tree bottom-up and remove folders that contain no bookmarks (direct or nested).
- Protect browser root folders (Bookmarks Bar, Other Bookmarks, Mobile Bookmarks) from deletion.
- Log deletions to the undo history so they can be reversed.

## Alternatives Considered
- **Auto-cleanup after every organize**: automatically remove empty folders whenever the organize operation completes. Rejected because it is surprising — users may keep empty folders intentionally as placeholders.
- **Prompt per folder**: show a confirmation dialog for each individual empty folder before removing it. Rejected because it creates too many dialogs for large cleanups — a batch approach with undo is a better UX.
- **Mark-and-sweep with preview**: show a list of folders that will be removed and let the user deselect before acting. Rejected because it adds UI complexity for marginal benefit given undo already exists.

## Consequences
- **Positive**: keeps the bookmark tree tidy after reorganization with one click.
- **Negative**: if a user intentionally keeps empty folders (e.g., as category placeholders), they'll be removed. Undo mitigates this.
- **Neutral**: runs as a user-triggered action, not automatically.

## Who Is Impacted
- **Users who reorganize frequently**: primary beneficiaries — avoids folder clutter accumulating over time.
