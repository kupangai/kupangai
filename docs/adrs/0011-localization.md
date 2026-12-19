# ADR-0011: Localization with an In-App Language Picker

## Status
Accepted

## Context
All user-facing text is hardcoded English: the Svelte UI, messages returned by the background worker, undo history descriptions, and the AI prompts. Users on localized browsers, or with non-English bookmark trees, get an English interface, and the AI creates English-named folders, notes and tags next to their existing ones.

## Decision
- **Custom i18n runtime in `src/lib/i18n/`**, with an in-app language preference (`"auto" | "en" | "fr"`) stored in `browser.storage.local` (`local:language`). "Auto" resolves from the browser language by prefix match and falls back to English.
- **`en` is the source of truth.** Messages live in typed flat objects (`locales/en.ts`, `locales/fr.ts`). `fr` is typed against the keys of `en`, so a missing translation is a compile error caught by `svelte-check` in CI. Placeholders use `{name}`; plurals are `{ one, other }` selected with `Intl.PluralRules`. Dates use `Intl.DateTimeFormat` with the active locale.
- **Pure core, reactive wrapper.** `core.ts` has no Svelte dependency, so the background worker can translate with the locale read from storage. `index.svelte.ts` wraps it in a `$state` locale so open popup, side panel and options pages switch language live.
- **Languages shipped initially:** English and French. Adding a language means one new locale file plus one entry in the picker.
- **Structured undo history.** `ActionEntry` keeps `type`, `title` and a new optional `targetFolder`, and the label is rendered in the UI language at display time. Entries written by earlier versions fall back to their stored English `description`; no migration.
- **AI output language.** Prompts take a `language` parameter. The model is told to reuse the language of the user's existing folder names; with no existing folders, it uses the UI language. The JSON-only response contract in `AGENTS.md` does not change. The "Unsorted" fallback folder name is localized.
- **Out of scope:** CSV/JSON export column headers (kept English and stable for machine consumers), raw third-party error text such as HTTP bodies from AI providers or Polar, localized store listing text, and right-to-left layouts.

## Alternatives Considered
- **`browser.i18n` with `_locales/` (or the `@wxt-dev/i18n` module):** the standard extension mechanism, and it localizes the store listing. Rejected because the language always follows the browser UI language and cannot be overridden in-app, and the native API has no plural support.
- **A third-party runtime library (for example svelte-i18n):** rejected as an extra dependency for a small, flat message set that `Intl` already covers.
- **AI always responds in English:** rejected, it mixes English folders into non-English trees.
- **AI always uses the UI language:** rejected, a user whose browser is English but whose folders are French would get a second set of English-named folders.

## Consequences
- Every new user-facing string needs an `en` and `fr` entry. The type check enforces this; hardcoding text in a template is a review failure.
- The store listing name and description stay English, since the language is chosen in-app.
- The UI language and the AI output language can differ, by design: existing folder names win.
- Exported reports are not localized, so scripts that parse them keep working.
