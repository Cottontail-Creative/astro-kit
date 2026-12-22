# Changelog

## Unreleased

## 1.1.0 — 2026-12-22

- Add optional GA4 `Analytics.astro` with measurement ID validation and production-only output using the kit's shared environment settings.

## 1.0.0 — 2026-12-22

- 1.0.0 marks the post-pilot stable contract.

- K5-kit: Permit exact same-site slashless-to-slash 301s only for a built directory index, with subpath matching off and no target query/fragment. Exempt only that index from shadow checks; preserve other collision and loop protections. Matches CI 68a3cb7 (backward-compatible minor).

- K4: Add optional site-wide and per-page robots directives for production; preserve preview noindex output and production noindex precedence, with page overrides and explicit empty suppression (backward-compatible minor).

- K3: Require the description key while accepting explicit empty descriptions and omitting empty description tags; add independent social titles/descriptions, Twitter creator, OG image dimensions, and site-wide locale with per-page precedence (backward-compatible minor).

## 0.2.0 - 2026-12-20

- Generate Cloudflare Workers static-assets `_redirects` at Astro build completion in every environment and in standalone mirror builds, using one shared JavaScript parser/converter.
- Map apex/www hosts to local paths, retain external targets and explicit statuses, order static rules before the most specific subpath rules, and reject duplicates, unsupported semantics, loops and Workers limits with record attribution.
- Fail when query removal cannot be represented: Workers retains incoming queries unless the target has a nonempty replacement query. Change empty/omitted `preserve_query_string` from the Bulk Redirects default `FALSE` to `TRUE`, because Workers is now the applier and preserves queries by default. Two-column rows work without flags; other flags still default to false. Explicit `FALSE` without a fixed target query and `TRUE` (including empty/omitted) with a target query still fail. Suffix preservation requires matching trailing-slash styles on both sides.
- Deprecate `loadRedirects()` as a warning-producing empty-map shim, eliminating CSV meta-refresh pages. Custom loader paths now give a migration error; the integration owns the project-root CSV.
- Keep page/endpoint collision failures independently of Astro redirects and extend them to wildcard rules, generated pages, public assets and mirror files. Reject site-owned `public/_redirects` and `mirror/_redirects`.
- Document the template changes, Workers semantics and mirror `--site` option. Prepared only; tagging and consumer verification remain release gates.

## 0.1.0 - 2026-12-20

- Harden mirror previews by emptying nested sitemap URL sets/indexes, preserving HTML bytes across encodings, and protecting extensionless HTML; production remains byte-identical.
- Reject committed public sitemap XML and separate `@astrojs/sitemap` integrations in every environment so they cannot expose preview URLs.
- Fail builds when a configured redirect shadows a page or endpoint, treating trailing-slash variants as the same path and naming both sources.
- Ship public type declarations for the Prettier and Unlighthouse presets so strict TypeScript consumers can import and extend them.
- Export shared Astro-strict TypeScript, Astro-aware Prettier, and Unlighthouse configs (budget 90, 200 routes, expanded JSON report).
- Add the plain-JavaScript `mirror-build` bin with unchanged production copies, preview noindex/robots protection, and missing/empty source checks.
- Share parser-based noindex insertion between Astro and mirror builds, preserving existing markup outside the inserted directive.
- Define `redirects.csv`, export its parser/file validator and `loadRedirects()` for Astro's static meta-refresh fallback.
- Add unstyled `Form.astro` with site-local forms config, a honeypot, redirect fields, and Turnstile loaded once per form page.
- Add the extendable `baseSchema` content schema using Zod 4 from `astro/zod`; missing title or description fails content validation.
- Add `cottontailKit()` with production sitemap and robots output and preview noindex protection.
- Add `Seo.astro`, site-wide `seo.config.ts` defaults, and typed JSON-LD helpers for organizations, local businesses, breadcrumbs, and articles.
- Add Node 24/pnpm tooling, Vitest fixtures, and SHA-pinned push/PR CI for lint, typechecks, and tests.
- Document every public export, exact consumer setup, the separate static-forms Worker contract, and Git-tag releases with strict semver and consumer verification gates.
