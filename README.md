# @cottontail/astro-kit

Shared Astro plumbing for Cottontail sites: SEO, JSON-LD, content validation, forms, redirects, preview protection, and build configs. Sites own their layouts, styling, and visible form fields.

Use Node 24 and pnpm 12 (`pnpm@12.30.1` in this repo). Astro consumers install Astro `^7.5.2`; content schemas use Zod 4 through `astro/zod`. The package ships TypeScript and Astro source for Astro's Vite pipeline and plain JavaScript for `mirror-build`. No install-time build or `prepare` script is required. Astro and Prettier are optional peers so mirrors need neither.

The initial `v0.1.0` release is pending template validation and tagging. The tagged dependency examples below become installable after that release; see [RELEASING.md](RELEASING.md).

## Add to an Astro site

Merge into the site's `package.json`, keeping its existing Astro dependency and scripts:

```json
{
  "packageManager": "pnpm@12.30.1",
  "dependencies": {
    "@cottontail/astro-kit": "github:Cottontail-Creative/astro-kit#semver:^0.1.0"
  }
}
```

Put `24` in `.nvmrc`, run `pnpm install`, and commit the lockfile. Keep `#semver:` so Renovate can track Git tags. There is no npm registry release.

In `astro.config.mjs`:

```js
import { defineConfig } from "astro/config";
import cottontailKit from "@cottontail/astro-kit";
import { loadRedirects } from "@cottontail/astro-kit/redirects";

export default defineConfig({
  site: "https://example.com",
  integrations: [cottontailKit()],
  redirects: loadRedirects(),
});
```

Commit a root `redirects.csv`, even when empty. Replace the example origin with the site's canonical production origin. Leave `SITE_ENV` unset for local builds and previews. Only a production build sets `SITE_ENV=production`; this is a build-time decision, so rebuild when changing it.

## Integration and robots

The default export `cottontailKit(options?)` returns an Astro integration. `CottontailKitOptions` is exported as a type from the package root.

| Option                              | Default                | Behavior                                                                 |
| ----------------------------------- | ---------------------- | ------------------------------------------------------------------------ |
| `site?: string`                     | Astro's `site`         | Absolute HTTP(S) origin/URL; required for production or enabled sitemaps |
| `siteEnv?: string`                  | `process.env.SITE_ENV` | Only exact `production` enables indexing                                 |
| `sitemap?: SitemapOptions \| false` | `{}`                   | Options passed to `@astrojs/sitemap`; `false` disables it                |
| `robots?: false`                    | automatic route        | `false` delegates `/robots.txt` to the site                              |

Production generates sitemap URLs and an allow-all robots file with its sitemap-index URL (respecting Astro's base and sitemap `filenameBase`). With `sitemap: false`, robots omits the sitemap line. Preview builds expose no sitemap URL list, including supplied `customPages` and `customSitemaps`; robots disallows all crawling. Preview HTML gets `noindex, nofollow`, including copied public HTML and static redirect pages. Middleware also adds `X-Robots-Tag` on HTML responses; a static host serves the resulting meta tags.

Sitemap options include `filter`, `customPages`, `customSitemaps`, `serialize`, `entryLimit`, `changefreq`, `lastmod`, `priority`, `i18n`, `xslURL`, `filenameBase`, `namespaces`, and `chunks`. A custom filter passed through `cottontailKit({ sitemap: { filter } })` cannot enable preview URLs. Use a production filter when particular pages should be excluded; a page's `Seo noindex` prop does not itself configure sitemap filtering.

The kit owns sitemap output. Remove committed `public/sitemap*.xml` files (including `sitemap.xml` and sitemap indexes) and do not add a separate `@astrojs/sitemap` integration. Either causes a build error in every environment, even with `sitemap: false`. Configure sitemap options through `cottontailKit` instead. The public-file check respects Astro's configured `publicDir`.

Remove `public/robots.txt` when using the automatic route; a collision fails the build. For an explicit Astro route, set `cottontailKit({ robots: false })` and add `src/pages/robots.txt.ts`:

```ts
export { GET, prerender } from "@cottontail/astro-kit/robots.txt.ts";
```

This public endpoint export still needs the integration's settings. If supplying your own robots file instead, it must retain disallow-all behavior in previews.

## SEO and JSON-LD

Optional root `seo.config.ts` supplies defaults:

```ts
import type { SeoDefaults } from "@cottontail/astro-kit";

export default {
  siteName: "Example",
  titleTemplate: "%s · Example",
  ogImage: "/images/social.jpg",
  twitterSite: "@example",
} satisfies SeoDefaults;
```

Render `Seo` once inside the layout's `<head>`:

```astro
---
import Seo from "@cottontail/astro-kit/Seo.astro";
import { organization } from "@cottontail/astro-kit/schema";
---

<html lang="en">
  <head>
    <Seo
      title="Home"
      description="What this example site offers."
      jsonLd={organization({ name: "Example", url: "https://example.com" })}
    />
  </head>
  <body>
    <slot />
  </body>
</html>
```

`SeoProps` is exported from the package root. All props are listed here:

| Prop                       | Type                               | Default / effect                                                                |
| -------------------------- | ---------------------------------- | ------------------------------------------------------------------------------- |
| `title`                    | required nonempty string           | Page title, formatted through the template                                      |
| `description`              | required nonempty string           | Description, Open Graph and Twitter description                                 |
| `titleTemplate`            | string                             | Config default, then `%s · siteName`, then `%s`                                 |
| `canonical`                | string or URL                      | Current pathname against configured production site, without request query/hash |
| `noindex`                  | boolean                            | False in production; always true in previews                                    |
| `ogImage`                  | string or URL                      | Config default; resolved against site                                           |
| `ogType`                   | `website` or `article`             | `website`                                                                       |
| `publishedAt`, `updatedAt` | Date                               | Article timestamps                                                              |
| `twitterCard`              | `summary` or `summary_large_image` | `summary_large_image`                                                           |
| `twitterSite`              | string                             | Config default                                                                  |
| `jsonLd`                   | schema-dts `Thing` or `Thing[]`    | One JSON-LD script per object                                                   |
| `locale`                   | string                             | `en_US`                                                                         |

URLs must resolve to HTTP(S). Tags include canonical, robots when needed, Open Graph title/description/URL/type/locale, optional site name/image, and Twitter card/title/description with optional site/image. JSON-LD is escaped for safe embedding in HTML and adds no executable client JavaScript.

All four helpers return typed `WithContext<T>` objects with `@context` and `@type` filled in:

```ts
import {
  organization,
  localBusiness,
  breadcrumbs,
  article,
} from "@cottontail/astro-kit/schema";

const company = organization({ name: "Example", url: "https://example.com" });
const business = localBusiness({ name: "Example", url: "https://example.com" });
const trail = breadcrumbs({
  items: [
    { name: "Home", url: "https://example.com/" },
    { name: "News", url: "https://example.com/news/" },
  ],
});
const story = article({
  headline: "An example article",
  datePublished: "2026-01-01",
  author: { "@type": "Organization", name: "Example" },
});
```

Organization and local business require `name` and `url`; article requires `headline`. Other fields use the corresponding schema-dts shape (dates are schema strings here). Breadcrumbs requires `items` of `{ name, url }` and assigns one-based positions. Exported input types are `OrganizationOptions`, `LocalBusinessOptions`, `BreadcrumbsOptions`, and `ArticleOptions`. Pass any result, or an array of them, to `Seo`'s `jsonLd` prop.

## Content schema

In `src/content.config.ts`:

```ts
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { baseSchema } from "@cottontail/astro-kit/content";

export const collections = {
  pages: defineCollection({
    loader: glob({ pattern: "**/*.md", base: "./src/content/pages" }),
    schema: baseSchema.extend({ heroImage: z.string().optional() }),
  }),
};
```

`baseSchema` is a Zod object with required nonempty strings `title` and `description`, optional strings `seoTitle`, `ogImage`, `canonical`, and optional boolean `noindex`. Missing description fails the build. The site supplies its loader and extends the schema. Pass the collection data into `Seo` explicitly, using `title={data.seoTitle ?? data.title}`; content fields do not inject tags automatically.

## Forms and the static-forms contract

Root `forms.config.ts` contains public routing values only:

```ts
import type { FormsConfig } from "@cottontail/astro-kit";

export default {
  endpoint: "https://forms.example.com",
  site: "example",
  turnstileSiteKey: "REPLACE_WITH_PUBLIC_SITE_KEY",
} satisfies FormsConfig;
```

Replace the endpoint, site key, and public Turnstile key with provisioned values. The endpoint must be HTTP(S) without credentials, query, or fragment. The site and form keys must be nonempty and cannot be `.` or `..`. No config or script is needed on a site that does not render `Form`.

```astro
---
import Form from "@cottontail/astro-kit/Form.astro";
---

<Form name="contact" redirect="/thanks" errorRedirect="/contact?form=error">
  <label>
    Email <input name="email" type="email" required />
  </label>
  <label>
    Message <textarea name="message" required></textarea>
  </label>
  <button type="submit">Send</button>
</Form>
```

The site supplies fields, labels, button, styling, and success/error pages. `FormProps` is exported from the root:

| Prop                            | Default                                  | Behavior                                         |
| ------------------------------- | ---------------------------------------- | ------------------------------------------------ |
| `name: string`                  | required                                 | Form key known to the Worker                     |
| `redirect?: string`             | `/thanks`                                | Success destination                              |
| `errorRedirect?: string`        | Current pathname/query with `form=error` | Failure destination; fragment removed by default |
| `class?: string`, `id?: string` | absent                                   | Passed to the form                               |

The form posts to `<endpoint>/<encoded-site>/<encoded-name>`. Redirect props accept relative paths or HTTP(S) URLs without credentials. Same-origin destinations become local paths so previews can return to their own origin. The component emits:

| Field / markup                                         | Worker contract                              |
| ------------------------------------------------------ | -------------------------------------------- |
| `_honeypot` text input, hidden from view and tab order | Must be empty                                |
| `_redirect` hidden input                               | Requested success destination                |
| `_error_redirect` hidden input                         | Requested error destination                  |
| `cf-turnstile-response`                                | Token added by Turnstile; verify server-side |
| `.cf-turnstile` container with public site key         | Render the challenge                         |

The Turnstile script `https://challenges.cloudflare.com/turnstile/v0/api.js` is loaded once per form page. It is the only executable client JavaScript added by the kit.

The separate private `static-forms` Worker must enforce the configured site's allowed submission origins, reject a filled honeypot, verify the token through Turnstile `siteverify`, and validate the submitted fields. Resolve local redirect fields against the accepted submission `Origin`, then enforce the site's allowed destination origins for both redirects. Never trust these hidden fields as authorization. Successful stored submissions return a 303 to the success destination; validation/Turnstile failures use the approved error destination with a reason code. Do not redirect to an unapproved destination even for an error.

Per-site/per-form recipients, allowed origins, and optional webhook forwarding live only in the private Worker repository. The Worker stores submissions in D1 and sends notification mail through Mailgun's US API. Turnstile secrets and Mailgun API keys are Worker secrets; neither belongs in this kit, site source, or browser config. The public Turnstile site key is intentionally committed.

The Worker is a separate implementation after the kits and must be live before a production form cutover. These tests verify markup and routing, not delivery, storage, or real challenge verification. Internal fixtures use a test site key; do not use test keys on production forms.

## Redirect CSV and validation

Root `redirects.csv` has no header:

```text
source,target[,status,preserve_query_string,include_subdomains,subpath_matching,preserve_path_suffix]
```

```csv
example.com/old-about,https://example.com/about/,301,FALSE,FALSE,FALSE,FALSE
```

Source is `host/path` without scheme, query, or fragment. Targets are absolute HTTP(S) URLs, including same-site targets. Status defaults to 301 and accepts 301/302/307/308; flags are `TRUE`, `FALSE`, or empty (false). See [the full format and limitations](redirects/FORMAT.md).

```ts
import {
  loadRedirects,
  validateRedirects,
  parseRedirects,
  type RedirectRecord,
} from "@cottontail/astro-kit/redirects";

const astroRedirects = loadRedirects();
const records: RedirectRecord[] = validateRedirects("redirects.csv");
const parsed = parseRedirects("example.com/old,https://example.com/new");
```

File functions are synchronous, default to `redirects.csv` relative to the working directory, and also accept file URLs. Invalid or missing files throw; empty files are valid. Records contain `source`, `target`, `status`, `preserveQueryString`, `includeSubdomains`, `subpathMatching`, and `preservePathSuffix`.

`loadRedirects` strips source hosts and returns Astro redirects. On static hosting these are meta-refresh pages, not HTTP 301 responses. It cannot implement request query preservation, host/subdomain matching, or arbitrary subpath matching. Identical paths with conflicting destinations/statuses throw. The standalone validator does not check built destination files; the shared `ci/astro.yml` additionally checks same-site targets exist in `dist/` and uses the same absolute-target contract.

With `cottontailKit()` enabled, a build fails if a configured redirect shadows a page or endpoint, including injected routes. Trailing-slash variants count as the same path. The error names the redirect configuration and the page/endpoint source; remove the redirect or move the page before rebuilding. This applies in production and previews.

Actual HTTP redirects remain a migration decision: Aidan imports Bulk Redirects, or a separate redirects Worker applies this file. The kit does not deploy either, and redirects do not belong in `static-forms`.

## Mirror builds without Astro

A mirror site's complete minimal `package.json`:

```json
{
  "private": true,
  "type": "module",
  "packageManager": "pnpm@12.30.1",
  "scripts": { "build": "mirror-build" },
  "dependencies": {
    "@cottontail/astro-kit": "github:Cottontail-Creative/astro-kit#semver:^0.1.0"
  }
}
```

Put `24` in `.nvmrc`, commit the captured files under `mirror/`, install, and run `pnpm build`. The bin reads the current directory's `mirror/` and replaces `dist/`; it does not fetch a site. Missing/empty input, symlinks, and special files fail with a nonzero exit. Validation and staging precede replacement of the previous output.

With `SITE_ENV=production`, file bytes are copied unchanged, including any existing robots file and sitemaps; no robots file is invented if absent. With `SITE_ENV` unset or any other value, all `.html`/`.htm` files (including uppercase extensions and nested files) receive `noindex, nofollow`, and `dist/robots.txt` disallows all crawling. Extensionless files also receive the directive when they begin with `<!doctype html` or `<html`, case-insensitively, after optional whitespace and a UTF-8 BOM. HTML is read and written with a byte-preserving Latin-1 mapping, so the ASCII directive can be inserted without corrupting Latin-1 or UTF-8 content.

Preview builds replace every `sitemap*.xml` and `wp-sitemap*.xml` at any depth with an empty sitemap: `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"/>`, or an empty `<sitemapindex>` with the same namespace for index files. Production preserves their original bytes. Other assets and all source files remain unchanged. Keep `dist/` and `.mirror-build-*/` ignored.

## Shared configs

Site `tsconfig.json` extends Astro strict through the kit:

```json
{
  "extends": "@cottontail/astro-kit/tsconfig.json",
  "include": [".astro/types.d.ts", "**/*"],
  "exclude": ["dist"]
}
```

Install Prettier 3 in the site and add `prettier.config.js` (ESM):

```js
import config from "@cottontail/astro-kit/prettier";
export default { ...config };
```

The preset includes its Astro plugin, 80 columns, two-space indentation, semicolons, double quotes, and trailing commas. Override individual keys after the spread.

Site `unlighthouse.config.ts`:

```ts
import config from "@cottontail/astro-kit/unlighthouse";
export default {
  ...config,
  site: "http://localhost:4321",
  scanner: { ...config.scanner, maxRoutes: 200 },
  ci: { ...config.ci, budget: 90 },
};
```

Defaults are `ci.budget: 90`, `scanner.maxRoutes: 200`, and `ci.reporter: "jsonExpanded"`. Spread nested objects when overriding to retain other defaults. Importing the preset does not start a scanner or install browser tooling; the site/CI supplies Unlighthouse and serves its built site for audits.

## Development and environment

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm test
pnpm build
```

`pnpm typecheck` runs TypeScript and Astro checks. `pnpm build` runs those checks plus actual Astro/content/mirror fixture builds; this package has no compiled distribution. Vitest covers production and unset `SITE_ENV`, failure cases, and standalone config/bin consumption. Full consumer-site verification belongs to `astro-template`. Push and pull-request CI runs lint, typechecks, and tests with SHA-pinned actions.

The kit reads only `SITE_ENV` for environment selection; no secret environment variables are required. Public SEO and form values belong in their typed config files. See [CHANGELOG.md](CHANGELOG.md) for changes and [RELEASING.md](RELEASING.md) for versioning and release checks.
