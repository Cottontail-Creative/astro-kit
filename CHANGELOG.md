# Changelog

## Unreleased

Initial v0.1.0 development:

- Add unstyled `Form.astro` with site-local forms config, a honeypot, redirect fields, and Turnstile loaded once per form page.

- Add the extendable `baseSchema` content schema using Zod 4 from `astro/zod`; missing title or description fails content validation.

- Add `cottontailKit()` with production sitemap and robots output and preview noindex protection.
- Add `Seo.astro`, site-wide `seo.config.ts` defaults, and typed JSON-LD helpers for organizations, local businesses, breadcrumbs, and articles.
