---
name: release
description: Cut a Kupangai release. Bumps the version in package.json and package-lock.json to match the new tag, commits it, creates the vX.Y.Z tag, and pushes. Use when the user asks to release, tag, cut, or bump the version.
---

# Release Kupangai

The release workflow (`.github/workflows/release.yml`) triggers on `v*` tags. The extension version, and so the zip file names, comes from `package.json`. The workflow fails if `package.json` doesn't match the tag, so this skill bumps it before tagging.

## Steps

1. **Pick the version.** If the user didn't give one, look at the commits since the last tag (`git describe --tags --abbrev=0`, then `git log <tag>..HEAD --oneline`) and suggest a semver bump (patch for fixes, minor for features, major for breaking changes). Confirm it with the user. The new version is `X.Y.Z` with no `v` prefix; the tag is `vX.Y.Z`.

2. **Check the starting state.**
   - On `main`, working tree clean (`git status --short` is empty), up to date with `origin/main`.
   - The tag does not exist yet (`git tag -l vX.Y.Z`).
   - Run `npx svelte-check --tsconfig .wxt/tsconfig.json` and `npx vitest run`; stop on any failure.

3. **Bump the version** in both files with one command:
   ```
   npm version X.Y.Z --no-git-tag-version
   ```
   Confirm `git diff` touches only the `version` fields of `package.json` and `package-lock.json`.

4. **Commit** with the message `Release vX.Y.Z`. Do not add a Co-Authored-By or any other AI attribution trailer (project rule).

5. **Tag** the commit: `git tag vX.Y.Z`.

6. **Ask before pushing.** Pushing the tag publishes a GitHub release **and submits the version to the Chrome Web Store and Firefox Add-ons** for review, so get explicit confirmation first. Then:
   ```
   git push origin main
   git push origin vX.Y.Z
   ```

7. **Report** the tag, the commit, and the Actions run to watch (`gh run list --workflow Release --limit 1`). Remind the user that each store reviews the submission before it goes live, that Edge is not submitted automatically, that the release notes are auto-generated and that the Safari build is not part of the release.

## Notes

- Never move or delete a pushed tag without the user asking; cut a new patch version instead.
- If the user only wants to align `package.json` with an existing tag, do steps 3–4 and skip the tag and tag push.
- If only a `Submit to …` job failed, fix the cause and re-run that job (`gh run rerun <run-id> --failed`); do not re-tag.
- If the workflow fails its version check, the tag was pushed with a stale `package.json`. Delete the tag only with the user's approval, bump the version, and re-tag.
