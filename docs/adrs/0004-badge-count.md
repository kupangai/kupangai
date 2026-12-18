# ADR-0004: Badge Count on Extension Icon

## Status
Accepted

## Context
Users should have passive awareness of bookmark health without opening the popup.

## Decision
- After each health check (manual or periodic), set `browser.action.setBadgeText()` with the count of broken + error bookmarks.
- Badge background color: red for issues, cleared (empty) when count is zero.
- Badge updates from the background service worker only — no polling from the popup.

## Alternatives Considered
- **Desktop notifications**: send a system notification when broken links are detected during periodic health checks. Rejected because notifications are intrusive, and users tend to dismiss or disable them — a badge is ambient and non-disruptive.
- **Badge showing total bookmark count**: display the total number of bookmarks instead of the broken count. Rejected because it provides less actionable information — the broken count drives the user to act.
- **No passive indicator**: rely entirely on the user opening the popup and manually running a health check. Rejected because users would not discover issues until they actively looked for them.

## Consequences
- **Positive**: users notice problems without actively checking. Drives engagement with the health check feature.
- **Negative**: badge count becomes stale between health checks. A badge showing "3" from last week's check could be misleading.
- **Neutral**: requires no additional permissions.

## Who Is Impacted
- **All users**: the badge is visible whenever the extension is installed, even if they never open the popup.
