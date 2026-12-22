# Releasing astro-kit

Releases are immutable Git tags in `Cottontail-Creative/astro-kit`, consumed as `github:Cottontail-Creative/astro-kit#semver:^1.0.0`. Do not publish to npm. Source files and the JavaScript bin must work directly from Git without `prepare` or a prebuilt `dist/`.

Finish `astro-template` consumer validation before tagging a release. During the orchestrated starter-kit build, only the orchestrator creates commits and tags; the commands below are the subsequent maintainer procedure.

## Choose a version

- Patch: a compatible fix requiring no site changes.
- Minor: an additive API or compatible behavior requiring no site changes.
- Major: any change requiring a site to change its own code or configuration, including removing/renaming exports, changing form field contracts, or raising a required toolchain incompatibly.

1.0.0 marks the post-pilot stable contract. Use strict semantic versioning: any change requiring site changes needs a major release. A `^1.0.0` consumer admits compatible 1.x releases; moving to 2.x needs a dependency range update. Renovate tracks `#semver:` Git dependencies and delivers updates; review breaking upgrades explicitly. Never move or overwrite an existing tag.

## Prepare and validate

1. Work in this repository on an up-to-date, clean `main`. Before the first GitHub command of the session, run `gh auth status` and confirm `aidanweltner` is active. If not, ask Aidan to switch accounts; do not switch it yourself. Verify `origin` uses `aidanweltner:Cottontail-Creative/astro-kit.git` with `git remote -v`.
2. Use Node 24 and the `packageManager` version of pnpm. Update `package.json`'s version, run `pnpm install` to refresh any affected lockfile metadata, and move the completed `CHANGELOG.md` entries from Unreleased to `## X.Y.Z — YYYY-MM-DD`. Leave a new Unreleased section. Document every breaking change and the exact migration in README/release notes.
3. Run the complete local checks:

   ```sh
   pnpm install --frozen-lockfile
   pnpm lint
   pnpm test
   pnpm build
   git diff --check
   ```

4. Commit and push the release preparation to `main`. Wait for `.github/workflows/test.yml` to pass for that exact commit; inspect failures before continuing:

   ```sh
   git add package.json pnpm-lock.yaml CHANGELOG.md README.md RELEASING.md
   git commit -m "Prepare release vX.Y.Z"
   git push origin main
   gh run list -R Cottontail-Creative/astro-kit -L 5
   ```

5. In a disposable clean `astro-template` checkout, test the exact candidate commit through a Git dependency (`github:Cottontail-Creative/astro-kit#<full-commit-sha>`), not a workspace link. Follow that template's verification instructions and run its CI with both `SITE_ENV=production` and `SITE_ENV` unset. Check sitemap URLs and actual destination files, robots and noindex output, SEO/JSON-LD, required-title failure, required description key; explicit empty description accepted, form markup, and redirects. Lighthouse runs by hand per the workspace’s `docs/testing.md`, not in CI. Record the candidate SHA and green run URLs. Do not commit a temporary candidate pin to a live site.
6. In a disposable minimal mirror consumer, install that same Git commit with only the kit dependency and `"build": "mirror-build"`. Build a small `mirror/` with `SITE_ENV` unset and with `SITE_ENV=production`; verify preview noindex/disallow-all and unchanged production file bytes. This checks Git installation and the executable bin without Astro or install-time compilation.

Do not tag if any check is red or if template verification has not happened. The kit's internal fixtures supplement these consumer checks; they do not replace them. A real Worker submission test is a separate `static-forms` service acceptance check, not something the kit's markup tests prove.

## Tag and verify delivery

Replace `X.Y.Z` and `<verified-commit-sha>` below with the prepared version and the commit that passed all checks. Confirm `package.json` and the changelog match. Check `git status --short` is empty and `git rev-parse HEAD` matches that SHA. Check the proposed tag does not already exist locally or remotely before creating it.

```sh
git tag --list vX.Y.Z
git ls-remote --tags origin refs/tags/vX.Y.Z
git tag -a vX.Y.Z <verified-commit-sha> -m "Release vX.Y.Z"
git push origin refs/tags/vX.Y.Z
```

Install the tagged `#semver:` dependency in a fresh consumer, commit its generated lockfile through its normal workflow, and rerun its build/CI in both environments. Confirm the resolved commit is the tagged candidate. This final check verifies tag resolution, beyond the pre-tag commit installation.

Publish a GitHub release with the version's changelog and any migration instructions (use a release-notes file to preserve formatting):

```sh
gh release create vX.Y.Z --verify-tag --title "vX.Y.Z" --notes-file /path/to/release-notes.md
```

Check Renovate proposes the intended dependency update in consumer repositories. Do not edit every site's plumbing by hand. If a released version is faulty, fix forward in a new version and direct consumers to the previous known-good tag while it is prepared; never force-push, delete, or reuse a published tag.
