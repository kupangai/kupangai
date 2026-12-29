# Publishing Kupangai to the browser stores

Release zips come from the GitHub release (see the `release` skill). Every store update needs a version higher than the last one, and the tag must match `package.json`.

| Store | Upload | Cost |
|---|---|---|
| Chrome Web Store | `kupangai-X.Y.Z-chrome.zip` | $5 one-time |
| Firefox Add-ons (AMO) | `kupangai-X.Y.Z-firefox.zip` + `kupangai-X.Y.Z-sources.zip` | free |
| Edge Add-ons | `kupangai-X.Y.Z-edge.zip` | free |

## Checklist before the first submission

- [ ] Privacy policy URL: `https://kupang.ai/privacy/` (source: the `privacy/index.html` page in the kupangai/kupang.ai repo)
- [ ] Screenshots: 1280×800 (Chrome/Edge) and any size for AMO. Capture the dashboard, organize preview, health check and the dark mode.
- [ ] Icon: `public/icons/icon-128.png`
- [ ] Firefox add-on ID `kupangai@kupang.ai` is set in `wxt.config.ts`. **It can never change after the first AMO submission.**

## Chrome Web Store

1. Register at https://chrome.google.com/webstore/devconsole and pay the $5 fee. Verify your contact email.
2. **New item** → upload the Chrome zip.
3. **Store listing**: paste the text below; category *Productivity*; add screenshots and the website (https://kupang.ai).
4. **Privacy** tab:
   - Single purpose: see the text below.
   - Permission justifications: see the table below.
   - Data usage: bookmarks and website content are handled; none sold or used for unrelated purposes; none used for creditworthiness or lending.
   - Privacy policy URL: see above.
5. Choose visibility and regions, then **Submit for review** (hours to several days; the optional `<all_urls>` permission may add time).

## Firefox Add-ons (addons.mozilla.org)

1. Sign in at https://addons.mozilla.org/developers (free Mozilla account).
2. **Submit a New Add-on** → **On this site** → upload the Firefox zip. The validator may warn about `<all_urls>`; that is expected.
3. When asked whether the code is minified/bundled, answer **yes**, upload the **sources zip** and paste the build instructions from the README's "Building from source" section (Node 24+, `npm ci`, `npx wxt zip --browser firefox`).
4. Fill in the listing (text below), license (AGPL-3.0), support URL (GitHub issues), privacy policy URL and screenshots.
5. Add the reviewer notes below, then submit.

For a signed `.xpi` without listing it publicly, choose **On your own** (unlisted) instead.

## Edge Add-ons

Same as Chrome: https://partner.microsoft.com/dashboard/microsoftedge → new extension → upload the Edge zip → reuse the Chrome listing and privacy answers.

## Listing text

**Name:** Kupangai

**Summary (≤132 chars):** Organize your bookmarks with the AI you choose. Find dead links and duplicates. Private, no accounts, no tracking.

**Description:**

> Kupangai ("kupanga" is Swahili for "to organize") uses an AI model of your choice to sort your bookmarks into folders, and keeps your collection healthy.
>
> • AI organization: sorts uncategorized bookmarks into folders. Preview every move before it is applied.
> • Broken-link detection with archived versions from the Wayback Machine
> • Duplicate detection: exact, near-duplicate and same-title matches
> • Instant bookmark search and empty-folder cleanup
> • Bring your own AI: OpenAI, Anthropic, Google Gemini, or local servers such as Ollama and LM Studio
> • English and French interface
> • Open source (AGPL-3.0). No analytics, no accounts, no Kupangai servers.
>
> Optional Pro license (one-time): re-organize all bookmarks, auto-organize new bookmarks, AI tags and notes, scheduled health checks, and CSV/JSON export. All free features keep working without it.
>
> Bookmark titles and URLs are sent only to the AI provider you configure. Use a local model to keep everything on your machine.
>
> No access to websites is needed to install. Kupangai asks for it when you first need it: access to your AI provider's address when you save it, and access to all sites when you run a health check, because your bookmarks can point anywhere. It never reads or changes the pages you visit.

**Single purpose (Chrome):** Organize and maintain the user's bookmarks (categorize, find broken links and duplicates).

## Permission justifications

| Permission | Why |
|---|---|
| `bookmarks` | Read the bookmark tree and move/create folders as the user requests |
| `storage` | Save settings, API key, notes, tags and results locally |
| `alarms` | Optional periodic health checks and retry of auto-organize |
| `downloads` | Save CSV/JSON exports requested by the user (Pro) |
| `<all_urls>` (optional, requested at runtime) | Health checks fetch arbitrary bookmarked URLs from the background worker; the domains can't be known in advance. Saving an AI provider requests only that server's address. No content scripts: pages the user browses are never read or modified. |
| `sidePanel` (Chrome) | Show the UI in the side panel |

## Notes for reviewers

> Kupangai needs a user-supplied AI endpoint to exercise organization. To test without an API key, run a local OpenAI-compatible server (e.g. Ollama at `http://localhost:11434/v1`), open Settings, choose "OpenAI-Compatible", enter that URL and a model name, then use Organize → "Organize uncategorized". Health check, duplicate detection and search work without any AI provider. Pro features need a license key from https://kupang.ai; all code is in the package and nothing is loaded remotely. Host access is optional: saving a provider asks for that server only, and `<all_urls>` is asked for when running a health check (HEAD/GET requests to the user's own bookmarked URLs).

## Automated submission

Pushing a `v*` tag makes the release workflow submit the Chrome and Firefox zips with `wxt submit`. Each store still reviews the version before it goes live. The first submission to a store must be done by hand, and Edge is still uploaded by hand.

### One-time setup

1. In the GitHub repository, under **Settings → Environments**, create `stores`. Under **Deployment branches and tags**, allow only tags matching `v*`. Optionally add yourself as a required reviewer to approve each submission.
2. Chrome: in Google Cloud, enable the **Chrome Web Store API**, create a service account and download a JSON key. In the Web Store developer dashboard, under **Account**, add the service account's email.
3. Firefox: create API credentials at https://addons.mozilla.org/developers/addon/api/key/.
4. Add to the `stores` environment:

| Kind | Name | Value |
|---|---|---|
| Variable | `CHROME_EXTENSION_ID` | Item ID in the developer dashboard |
| Variable | `CHROME_PUBLISHER_ID` | Publisher ID in the developer dashboard |
| Secret | `CHROME_SERVICE_ACCOUNT_CLIENT_EMAIL` | `client_email` from the JSON key |
| Secret | `CHROME_SERVICE_ACCOUNT_PRIVATE_KEY` | `private_key` from the JSON key |
| Secret | `FIREFOX_JWT_ISSUER` | JWT issuer |
| Secret | `FIREFOX_JWT_SECRET` | JWT secret |

To check credentials without uploading, export the same names as environment variables (plus `CHROME_API_VERSION=v2` and `FIREFOX_EXTENSION_ID=kupangai@kupang.ai`) and run `npx wxt submit --dry-run` with the `--chrome-zip`, `--firefox-zip` and `--firefox-sources-zip` options.
