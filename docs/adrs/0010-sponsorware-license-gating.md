# ADR-0010: Sponsorware License Gating via Polar.sh

## Status
Accepted

## Context
Kupangai is open source (AGPL-3.0) but needs a revenue model to sustain development. The codebase should remain in a single public repository — no private downstream fork for premium features. Revenue should come from convenience and support, not from hiding code.

## Decision
- **Polar.sh** as the license platform. It handles payments, license key generation, and provides a validation API. It integrates naturally with the open-source ecosystem and GitHub Sponsors.
- **Runtime feature gating** via license key validation. All code (free and premium) lives in the same public repo. Premium features check `isPremiumActive()` (`src/lib/license.ts`) at runtime; without a valid key they return a "requires Pro" error.
- **License keys validated against Polar's API** (`POST /v1/customer-portal/license-keys/validate`) from the background service worker. The key and validation status are stored in `browser.storage.local`. Re-validation runs every 24 hours on extension startup.
- **`POLAR_ORG_ID` is a build-time constant** injected via Vite `define` in `wxt.config.ts`. It is set via the `POLAR_ORG_ID` environment variable. In CI (GitHub Actions), this should be a **repository variable** (`vars.POLAR_ORG_ID`), not a secret — it is a public organization identifier that ships in the client-side bundle and is visible to anyone who inspects the extension code.

### Feature split

| Feature | Tier |
|---------|------|
| Organize uncategorized bookmarks | Free |
| Manual health check | Free |
| Duplicate detection | Free |
| Quick search | Free |
| Undo / action history | Free |
| Empty folder cleanup | Free |
| Dark mode | Free |
| Re-organize all bookmarks | Pro |
| Auto-organize on bookmark creation | Pro |
| AI-generated tags | Pro |
| AI-generated notes | Pro |
| Periodic scheduled health checks | Pro |
| Export reports (CSV / JSON) | Pro |

## Alternatives Considered
- **Lemonsqueezy**: general-purpose digital product platform with license key validation. Rejected because Polar.sh is more aligned with the open-source ecosystem and offers tighter GitHub integration.
- **GitHub Sponsors alone (no license keys)**: tier-based sponsorship with feature access verified via GitHub API. Rejected because it requires the user to have a GitHub account and link it to the extension, adding friction. License keys are simpler — paste and go.
- **Separate private repo for premium features**: maintain a private downstream fork with premium code. Rejected because syncing two repos is high-maintenance, and the client-side code can be reverse-engineered anyway — the value is in the convenience, not the secrecy.
- **Obfuscation / anti-tamper**: add JavaScript obfuscation to make the license check harder to bypass. Rejected — it increases bundle size, complicates debugging, and only delays a determined user by minutes. The honest majority will pay; the rest were never going to.

## Consequences
- A determined user can disable the license check in the client-side code. This is accepted — the revenue model targets the convenience-paying majority, not the edge case.
- The `POLAR_ORG_ID` must be set in CI for production builds. Without it, license validation calls will fail (empty org ID). Development builds work without it — all features are effectively ungated when validation fails open.
- Adding a new premium feature requires adding an `isPremiumActive()` check in the background message handler and optionally a PRO badge in the popup UI.
