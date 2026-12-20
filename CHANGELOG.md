# Changelog

## Unreleased

Initial v0.1.0 development; no release tag yet:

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
