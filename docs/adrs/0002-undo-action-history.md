# ADR-0002: Undo / Action History

## Status
Accepted

## Context
Bulk-organizing or deleting bookmarks is destructive. Users need confidence that they can revert mistakes, especially when AI suggestions are involved.

## Decision
- Maintain an action log in `browser.storage.local` recording each move/delete with enough state to reverse it (bookmark ID, original parent, title, URL).
- Cap the log at 100 entries (FIFO eviction).
- Expose an "Undo last action" button in the popup and a full history view.
- Undo for moves calls `browser.bookmarks.move()` back to the original parent. Undo for deletes calls `browser.bookmarks.create()` to recreate.

## Alternatives Considered
- **Full snapshot-based undo**: export the entire bookmark tree before each operation and restore on undo for a perfect rollback. Rejected because it is expensive on large collections (10K+ bookmarks) and complex to diff.
- **Browser-native undo**: leverage `document.execCommand("undo")` or similar browser primitives. Rejected because the bookmarks API has no built-in undo mechanism.
- **No undo, confirmation dialogs only**: show a confirmation prompt before each destructive action instead of maintaining an undo log. Rejected because it doesn't address accidental bulk mistakes discovered after the fact.

## Consequences
- **Positive**: users can safely experiment with AI-driven organization knowing it's reversible. Builds trust for the auto-organize feature.
- **Negative**: undo for deletes recreates the bookmark with a new ID — any tag/note references to the old ID are orphaned. Multi-step undo (undoing a 50-bookmark batch) requires 50 individual undo calls.
- **Neutral**: storage overhead is small (~50 KB for 100 entries). FIFO eviction means very old actions silently become permanent.

## Who Is Impacted
- **End users**: gain a safety net for all destructive operations.
- **Auto-organize users**: especially important since auto-mode acts without explicit confirmation.
