# @cottontail/astro-kit

Shared Astro plumbing for Cottontail sites: SEO, JSON-LD, content validation, forms, redirects, preview protection, and build configs. Sites own their layouts, styling, and visible form fields.

Use Node 24 and pnpm 12 (`pnpm@12.30.1` in this repo). Astro consumers install Astro `^7.5.2`; content schemas use Zod 4 through `astro/zod`. The package ships TypeScript and Astro source for Astro's Vite pipeline and plain JavaScript for `mirror-build`. No install-time build or `prepare` script is required. Astro and Prettier are optional peers so mirrors need neither.

See [RELEASING.md](RELEASING.md) for Git-tag releases and consumer validation.

## Add to an Astro site

Merge into the site's `package.json`, keeping its existing Astro dependency and scripts:

```json
{
  "packageManager": "pnpm@12.30.1",
  "dependencies": {
    "@cottontail/astro-kit": "github:Cottontail-Creative/astro-kit#semver:^1.1.0"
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

## Analytics

Analytics requires astro-kit 1.1.0 or later; use the Git dependency range `#semver:^1.1.0` to include this feature.

Add the optional GA4 component once in your layout's `<head>`:

```astro
---
import Analytics from "@cottontail/astro-kit/Analytics.astro";
---

<Analytics measurementId="G-XXXX" />
```

`measurementId?: string` is the only prop; `AnalyticsProps` is exported from the package root. An omitted or empty ID renders nothing. Nonempty IDs must match `/^G-[A-Z0-9]+$/`; malformed IDs fail the build with a clear error, including in previews.

The component requires `cottontailKit()` and uses its shared production setting, just like SEO and robots. It emits the async Google `gtag.js` loader and inline `dataLayer`/`gtag` initialization only in a production build with `SITE_ENV=production` (or the integration's explicit `siteEnv: "production"` override). Development and preview builds, including builds with `SITE_ENV` unset, emit nothing. The ID is JSON-encoded in the inline script. This is an opt-in analytics loader; sites own their consent and privacy UI.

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
| `description`              | required string                    | Description, Open Graph and Twitter description                                 |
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

### Production robots directives

Set `robots?: string` in `SeoDefaults` (`seo.config.ts`) for site-wide defaults on pages rendering `Seo`, or pass `robots?: string` to `Seo` for a page override.
For example: `robots: "max-snippet:-1, max-image-preview:standard, max-video-preview:-1"`.
The page value replaces the site default; an explicit empty or whitespace-only string suppresses it.
With neither supplied, production emits no robots meta, as before.
Only production emits these directives. Previews ignore both values and retain exactly one `noindex, nofollow` robots meta.
The existing `noindex: true` prop also takes precedence in production, emitting only `noindex, nofollow`.
This option does not change robots.txt or sitemap behavior.

### Preserving page social metadata

The description key is required in content and Seo props; a missing or undefined description fails validation. Use an explicit empty string to omit description tags. Empty or whitespace-only values omit their tags; no fallback text is invented.
Optional string props `ogDescription` and `twitterDescription` each default to the page `description`; an explicit empty string suppresses that tag.
Optional string props `ogTitle` and `twitterTitle` each default to the formatted HTML title.
`twitterCreator?: string`, `ogImageWidth?: number`, and `ogImageHeight?: number` emit their corresponding social tags only when supplied (dimensions are pixels).
`SeoDefaults.locale?: string` sets the site locale; the per-page `locale` wins, then the site default, then `en_US`.
Existing nonempty descriptions and social output stay unchanged when these props are absent.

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

`baseSchema` is a Zod object with required nonempty string `title`, required string `description`, optional strings `seoTitle`, `ogImage`, `canonical`, and optional boolean `noindex`. The description key is required; explicit empty descriptions are accepted. The site supplies its loader and extends the schema. Pass the collection data into `Seo` explicitly, using `title={data.seoTitle ?? data.title}`; content fields do not inject tags automatically.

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

The Turnstile script `https://challenges.cloudflare.com/turnstile/v0/api.js` is loaded once per form page. The optional Analytics component also adds executable client JavaScript when enabled.

The separate private `static-forms` Worker must enforce the configured site's allowed submission origins, reject a filled honeypot, verify the token through Turnstile `siteverify`, and validate the submitted fields. Resolve local redirect fields against the accepted submission `Origin`, then enforce the site's allowed destination origins for both redirects. Never trust these hidden fields as authorization. Successful stored submissions return a 303 to the success destination; validation/Turnstile failures use the approved error destination with a reason code. Do not redirect to an unapproved destination even for an error.

Per-site/per-form recipients, allowed origins, and optional webhook forwarding live only in the private Worker repository. The Worker stores submissions in D1 and sends notification mail through Mailgun's US API. Turnstile secrets and Mailgun API keys are Worker secrets; neither belongs in this kit, site source, or browser config. The public Turnstile site key is intentionally committed.

The Worker is a separate implementation after the kits and must be live before a production form cutover. These tests verify markup and routing, not delivery, storage, or real challenge verification. Internal fixtures use a test site key; do not use test keys on production forms.

## Redirects on Cloudflare Workers

`cottontailKit()` automatically reads the Astro project root's `redirects.csv` and writes `dist/_redirects` (or the configured `outDir`) at `astro:build:done`, in every `SITE_ENV`. Deploy that directory as Workers static assets to get HTTP redirects. An empty CSV emits an empty file; a missing CSV emits none. No redirect HTML is generated. A committed `public/_redirects` fails the build: the CSV is the single source of truth.

The headerless CSV layout stays:

```text
source,target[,status,preserve_query_string,include_subdomains,subpath_matching,preserve_path_suffix]
```

```csv
example.com/old-about,https://example.com/about/
example.com/archive/,https://example.com/news/,301,,FALSE,TRUE,TRUE
```

For `site: "https://example.com"` these become:

```text
/old-about /about/ 301
/archive/* /news/:splat 301
```

Sources on the configured site's apex or `www` host become path rules; same-site targets become relative, and external targets stay absolute. Status is explicit (301 default; CSV accepts 301/302/307/308). Static rules precede dynamic rules; the most specific subpath wins. Duplicate sources after host removal fail. Builds enforce Workers' 2,000 static/100 dynamic/1,000-character limits after expansion. Rules override existing assets, so a redirect shadowing a page, endpoint or asset fails, including wildcard matches and trailing-slash variants. See [Cloudflare's format and precedence](https://developers.cloudflare.com/workers/static-assets/redirects/).

**Query preservation is the default.** Empty/omitted `preserve_query_string` means `TRUE`, so ordinary two-column rows work without flags. This changes the former Bulk Redirects default of `FALSE`: Workers is now the applier and preserves incoming queries unless the target supplies a nonempty replacement query ([Cloudflare asset handler](https://github.com/cloudflare/workers-sdk/blob/main/packages/workers-shared/asset-worker/src/handler.ts)). Other omitted flags remain false. Explicit `FALSE` without a nonempty target query still fails. `TRUE` (including empty/omitted) plus a target query also fails; use explicit `FALSE` for a fixed target query. Other unsupported cases, including `include_subdomains=TRUE`, foreign source hosts, literal Workers pattern syntax, ambiguous suffix slash joining and limits, fail with record attribution instead of changing behavior. Suffix preservation requires matching trailing-slash styles on source and target; bare paths produce an exact rule plus a splat. The [full mapping contract](redirects/FORMAT.md) documents defaults, supported combinations, ordering and failure cases.

```ts
import {
  parseRedirects,
  validateRedirects,
  type RedirectRecord,
} from "@cottontail/astro-kit/redirects";

const records: RedirectRecord[] = validateRedirects("redirects.csv");
const parsed = parseRedirects("example.com/old,https://example.com/new");
```

These synchronous validators retain the CSV flags and validate syntax/values; they do not establish Workers representability or check destination files. Invalid/missing files throw, empty files are valid, and file URLs are accepted. Shared CI checks same-site destination files; its separate Workers update must also verify `_redirects` and absence of meta-refresh pages.

`loadRedirects()` is deprecated: it warns and returns `{}` so existing default calls no longer create Astro meta-refresh pages. The integration performs loading and validation. Remove its import and `redirects: loadRedirects()` from Astro config. Custom loader paths throw with migration guidance; move those CSVs to the Astro project root. Ordinary static servers and Astro dev/preview do not apply `_redirects`; test HTTP behavior through Workers tooling. This kit generates files and does not deploy or change Cloudflare settings.

## Mirror builds without Astro

A mirror site's complete minimal `package.json`:

```json
{
  "private": true,
  "type": "module",
  "packageManager": "pnpm@12.30.1",
  "scripts": { "build": "mirror-build --site https://example.com" },
  "dependencies": {
    "@cottontail/astro-kit": "github:Cottontail-Creative/astro-kit#semver:^1.0.0"
  }
}
```

Put `24` in `.nvmrc`, commit the captured files under `mirror/`, install, and run `pnpm build`. Replace the example `--site` URL with the canonical production origin; it is required for nonempty `redirects.csv`. The bin reads the current directory's `mirror/` and replaces `dist/`; it does not fetch a site. Missing/empty input, symlinks, and special files fail with a nonzero exit. Validation and staging precede replacement of the previous output.

The root `redirects.csv` produces `dist/_redirects` under the same mapping and failure rules as Astro. `public/_redirects` and `mirror/_redirects` are forbidden. Redirect collisions and CSV failures leave the previous output intact.

With `SITE_ENV=production`, captured file bytes are copied unchanged, including any existing robots file and sitemaps; no robots file is invented if absent. With `SITE_ENV` unset or any other value, all `.html`/`.htm` files (including uppercase extensions and nested files) receive `noindex, nofollow`, and `dist/robots.txt` disallows all crawling. Extensionless files also receive the directive when they begin with `<!doctype html` or `<html`, case-insensitively, after optional whitespace and a UTF-8 BOM. HTML is read and written with a byte-preserving Latin-1 mapping, so the ASCII directive can be inserted without corrupting Latin-1 or UTF-8 content.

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

### Directory slash redirects

An exact `/contact` → `/contact/` CSV rule may emit a 301 even though the directory page exists.
The exception requires a slashless source with no splat or placeholder, destination path exactly source + `/`, status 301, subpath matching off, no destination query or fragment, and the same host or apex/www alias.
The built `dist/<decoded source>/index.html` must exist as a file inside the output directory (using the configured output directory when different).
Only that index file is exempt: another page, endpoint, or asset sharing the source still fails.
Missing indexes, other statuses, reverse slash redirects, self-matches, and all other shadow protections remain rejected.
This rule matches CI's `slash_redirect_page` exception in commit `68a3cb7`.
