# Redirect map format

Commit `redirects.csv` at the site's root, including an empty file if no redirects are needed. There is no header row. The column order is:

```text
source,target[,status,preserve_query_string,include_subdomains,subpath_matching,preserve_path_suffix]
```

```csv
example.com/old-about,https://example.com/about/,301,FALSE,FALSE,FALSE,FALSE
example.com/old-contact,https://example.com/contact/
```

The workspace uses the [Cloudflare Bulk Redirects CSV import layout](https://developers.cloudflare.com/rules/url-forwarding/bulk-redirects/reference/csv-file-format/) with these rules:

- Source: `host/path`, with no scheme, credentials, port, query string, or fragment. Encode literal brackets in paths so Astro does not interpret them as route parameters.
- Target: an absolute HTTP(S) URL, without credentials. Use an absolute URL even for a same-site destination so the file is ready for Bulk Redirects import.
- Status: `301` (default), `302`, `307`, or `308`.
- Four flags: `TRUE`, `FALSE`, or empty. All default to false in the CSV import format. The workspace standard uses uppercase values, even though Cloudflare also accepts lowercase.
- Quote fields containing commas. CSV doubled quotes, CRLF, a UTF-8 BOM, blank lines, and omitted trailing columns are supported. URLs cannot contain raw whitespace or control characters.
- Duplicate source URLs and direct self-redirects are rejected. A target query string cannot be combined with `preserve_query_string=TRUE` because the incoming query replaces it.

## Use from a site or CI

```js
import { defineConfig } from "astro/config";
import { loadRedirects } from "@cottontail/astro-kit/redirects";

export default defineConfig({
  site: "https://example.com",
  redirects: loadRedirects(),
});
```

All functions are synchronous. `loadRedirects(path = "redirects.csv")` returns Astro's redirects object. `validateRedirects(path = "redirects.csv")` validates a file and returns typed records with the four flags. Both accept file URLs. `parseRedirects(csv)` does the same validation for CSV text. Invalid files throw; a missing file is an error. Empty CSV returns an empty list/map. `RedirectRecord` is exported as a type. CI must additionally check that every same-site target exists in the built output; parsing alone does not check files.

## Static fallback limitations

`loadRedirects()` strips the source hostname and emits only the explicit source paths. Identical fallbacks from multiple hosts are merged; conflicting destinations or statuses for one path throw. The parsed records retain all four flags, but static files cannot match incoming hosts/subdomains, preserve request query strings, or generate arbitrary subpath redirects. Those flags belong to the eventual redirect applier; they are not emulated by this fallback. Explicit query strings on target URLs are retained.

On a plain static host, Astro emits meta-refresh pages, not HTTP redirects. The CSV's status is available to adapters but cannot make static hosting return an HTTP 301. Real redirects remain a cutover decision: Cloudflare Bulk Redirects imported by Aidan, or a separate redirects Worker. This kit creates neither, changes no Cloudflare settings, and never puts redirects in `static-forms`.
