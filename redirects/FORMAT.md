# Redirect CSV for Workers static assets

Commit `redirects.csv` at the site root, with no header:

```text
source,target[,status,preserve_query_string,include_subdomains,subpath_matching,preserve_path_suffix]
```

This keeps the [Bulk Redirects CSV layout](https://developers.cloudflare.com/rules/url-forwarding/bulk-redirects/reference/csv-file-format/). The kit accepts uppercase `TRUE`/`FALSE` or empty flags. Since v0.2.0, empty/omitted `preserve_query_string` means `TRUE`; other empty/omitted flags remain false, including `preserve_path_suffix`. This intentionally changes the previous Bulk CSV default of `FALSE` for query preservation, because Workers is now the applier and preserves incoming queries unless replaced by a fixed target query. The column layout is retained, but its defaults are no longer identical to Bulk imports; materialize `TRUE` when exporting a default-preserving row to Bulk Redirects. Status defaults to 301; accepted CSV statuses remain 301, 302, 307 and 308. Sources are `host/path` without scheme, query, fragment, credentials or port. Targets must be absolute HTTP(S) URLs without credentials. Quoted commas, BOM, CRLF, empty files and blank lines are supported. Unquoted fields are trimmed. Raw whitespace/control characters in URLs, malformed CSV, duplicate normalized sources and direct self redirects fail validation. Literal brackets in source paths must be percent encoded.

`parseRedirects(csv)` and `validateRedirects(path = "redirects.csv")` return `RedirectRecord[]` with all four flags. They validate CSV syntax and values, not Workers representability or destination existence. The file validator accepts paths and file URLs and throws for missing files. Build integration additionally applies the rules below. Record numbers in conversion errors count parsed records, excluding blank lines; parser errors identify physical CSV lines.

## Mapping and restrictions

The [Workers format](https://developers.cloudflare.com/workers/static-assets/redirects/) is `source destination status`, one rule per line, in `_redirects` at the root of the deployed assets directory. It supports redirect codes 301/302/303/307/308 (default 302); the kit writes every CSV status explicitly, preserving its default 301. Workers also supports local 200 proxy rules, which this redirect CSV does not expose.

Workers documents path sources, not domain-level redirects. The configured site's host (removing one leading `www.`) and its `www` alias are treated as the site's own hosts. Either source host becomes a path applying on every deployment hostname, including previews. Same-site destinations become relative paths; external destinations stay absolute. A same-site target with a nondefault port fails instead of losing that port. Host-only canonicalization belongs outside this file. Source hosts outside this pair and `include_subdomains=TRUE` fail.

Workers supports one greedy `*` splat and `:splat` replacement, plus named `:name` placeholders matching a path segment. CSV paths are literal; the kit rejects raw `*` and `:name` syntax rather than silently interpreting it as a pattern. Source query matching is unsupported. Destination query strings and fragments are allowed.

| CSV behavior                                 | Generated rule(s)                     |
| -------------------------------------------- | ------------------------------------- |
| Exact `/old`, target `/new`                  | `/old /new 301`                       |
| Subpath `/old`, suffix false                 | `/old /new 301` and `/old/* /new 301` |
| Subpath `/old/`, suffix false                | `/old/* /new 301`                     |
| Subpath `/old/`, suffix true, target `/new/` | `/old/* /new/:splat 301`              |

Each example preserves queries by default; explicit `TRUE` is optional. A nonempty fixed target query instead requires explicit `FALSE`. Suffix true has no effect without subpath matching. For suffix preservation, both paths must use the same trailing-slash style. Bare `/old` to `/new` produces `/old /new 301` plus `/old/* /new/:splat 301`. Mixed styles are rejected rather than guessing how to join them. Queries/fragments are appended after `:splat`. The source directory itself matches with an empty splat. A bare source also receives its exact companion rule, avoiding a broad `/old*` match against `/older`.

**Query behavior is a compatibility constraint.** The Workers page documents no query matching, but does not fully specify forwarding. Cloudflare's [asset handler, `handleRedirects`](https://github.com/cloudflare/workers-sdk/blob/main/packages/workers-shared/asset-worker/src/handler.ts) uses the destination query when nonempty, otherwise the incoming query, including for external targets. Consequently:

- `preserve_query_string=TRUE`, empty, or omitted with no target query maps faithfully. Ordinary `example.com/old,https://example.com/new` rows therefore work without flags.
- Explicit `FALSE` with a nonempty target query maps faithfully: the fixed query replaces the incoming query.
- Explicit `FALSE` without a nonempty target query fails. Appending `?` cannot force query removal.
- `TRUE` with a target query still fails validation. Empty/omitted now also means preservation, so it has the same conflict; use explicit `FALSE` for a fixed target query.

Query preservation is now the ordinary-row default. Keep explicit `FALSE` when query removal is intended; without a fixed replacement query, that behavior requires a different redirect mechanism.

Static rules are sorted lexically before dynamic rules. Dynamic rules use longest source first, then lexical order, preserving [Bulk's most-specific-subpath precedence](https://developers.cloudflare.com/rules/url-forwarding/bulk-redirects/how-it-works/#determining-the-url-redirect-to-apply). Duplicate emitted sources fail, even identical apex/www records. Limits apply after expansion: 2,000 static rules, 100 dynamic rules, 2,100 total, and 1,000 characters per emitted line. An overflowing record fails the build instead of letting Workers ignore it.

Workers redirects take precedence over existing assets and `_headers`. The kit therefore rejects redirects shadowing pages, endpoints or assets (trailing-slash variants count as the same path), and same-site targets matching their own rule. This is not a general redirect-chain/cycle audit. Requests handled by Worker code bypass static-assets redirect rules; deploy these sites with `dist/` as assets and no application Worker. Astro dev/preview servers and ordinary static servers do not execute `_redirects`.

## Ownership and migration

`cottontailKit()` reads `<Astro root>/redirects.csv`, independently of the shell working directory, and writes `<outDir>/_redirects` in `astro:build:done` for every `SITE_ENV`. Missing CSV means no generated file; an empty CSV produces an empty file. `public/_redirects` (including a configured alternative `publicDir`) fails even with no CSV.

`loadRedirects()` and `loadRedirects("redirects.csv")` are deprecated empty-map shims with a warning. They do not read or validate a CSV and never generate Astro redirect pages. Remove the import and `redirects: loadRedirects()` from Astro config. Custom path arguments throw: move the file to the Astro project root and remove the call. Keep `cottontailKit()` enabled; callers without it must adopt the integration. Use `validateRedirects()` when standalone validation is needed.

For mirrors, use `mirror-build --site https://example.com` in the build script when the root CSV has records. The URL is required because a mirror has no Astro config; it must not be inferred from arbitrary source hosts. Empty/missing CSV needs no URL. The bin shares the same converter and collision checks, writes `dist/_redirects`, rejects both `public/_redirects` and `mirror/_redirects`, and validates/stages before replacing prior output. Captured assets remain byte-identical in production; `_redirects` is additional generated output.
