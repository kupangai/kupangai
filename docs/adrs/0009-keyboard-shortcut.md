# ADR-0009: Keyboard Shortcut

## Status
Accepted

## Context
Power users want quick access to the extension without clicking the toolbar icon.

## Decision
- Register `Alt+Shift+B` as the default shortcut via the manifest `commands._execute_action` key.
- Users can rebind via `chrome://extensions/shortcuts` (Chrome) or `about:addons` (Firefox).

## Alternatives Considered
- **No default shortcut**: ship without a pre-configured shortcut and let users set one themselves via browser settings. Rejected because the feature becomes undiscoverable — users would have to know to visit the shortcuts settings page.
- **Alt-based shortcut (e.g., `Alt+B`)**: use an `Alt`-modifier shortcut which has fewer conflicts with existing browser shortcuts. Rejected because `Alt` shortcuts are reserved for menu/menubar access on Windows and Linux.
- **Custom shortcut settings page**: build an in-extension UI for configuring the keyboard shortcut. Rejected because it is overkill — browsers already provide a native shortcut configuration UI.

## Consequences
- **Positive**: one keystroke to open the extension. Consistent with how users expect browser extensions to work.
- **Negative**: `Alt+Shift+B` may conflict with existing shortcuts in some applications or browser configurations. Users who experience conflicts will need to rebind via their browser's shortcut settings.
- **Neutral**: the shortcut is a suggestion — browsers allow users to change or remove it at any time.

## Who Is Impacted
- **Power users / keyboard-driven users**: primary beneficiaries.
- **Users with conflicting shortcuts**: will need to rebind via their browser's shortcut configuration page.
