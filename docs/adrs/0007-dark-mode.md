# ADR-0007: Dark Mode

## Status
Accepted

## Context
Modern extensions are expected to respect the user's system color scheme preference.

## Decision
- Use Tailwind CSS `dark:` variant classes with `@media (prefers-color-scheme: dark)` (the Tailwind v4 default).
- No manual toggle — follow the OS/browser preference automatically.
- Apply to both popup and options page.

## Alternatives Considered
- **Manual toggle with storage**: add a light/dark toggle in settings, storing the preference in `browser.storage.local`. Rejected because it adds UI clutter and a settings entry — can be added later if requested.
- **Dark only**: ship only a dark theme for a sleek, modern look. Rejected because it excludes users who prefer light mode.
- **CSS `color-scheme: dark light` only**: let the browser natively recolor elements without custom styling. Rejected because it produces inconsistent results with custom UI components like badges, cards, and modals.

## Consequences
- **Positive**: the extension feels native in both light and dark system themes. Zero user configuration needed.
- **Negative**: every UI component needs dark variant styles — increases CSS surface area and review burden for contributors.
- **Neutral**: no additional storage, permissions, or settings.

## Who Is Impacted
- **All users**: the extension appearance automatically matches their OS preference.
- **Contributors**: must include `dark:` variants when adding or modifying UI components.
