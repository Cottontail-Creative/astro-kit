import {
  existsSync,
  lstatSync,
  readdirSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { validateRedirects } from "./redirect-csv.js";

/** @typedef {import("../redirects/index.ts").RedirectRecord} RedirectRecord */
/** @typedef {{source: string, target: string, status: number, record: number, original: string, slashRedirect?: boolean}} WorkersRedirect */

/** @param {number} record @param {string} source @param {string} message @returns {never} */
function fail(record, source, message) {
  throw new Error(`redirects.csv record ${record} (${source}): ${message}`);
}

/** @param {string | undefined} site */
function siteHosts(site) {
  let url;
  try {
    url = new URL(site ?? "");
  } catch {
    throw new Error(
      "redirects.csv requires an absolute site URL (Astro site/options.site or mirror-build --site https://example.com).",
    );
  }
  if (
    !/^https?:$/.test(url.protocol) ||
    url.username ||
    url.password ||
    url.port
  ) {
    throw new Error(
      "redirects.csv site must be HTTP(S) without credentials or a nondefault port.",
    );
  }
  const apex = url.hostname.replace(/^www\./, "");
  return new Set([apex, `www.${apex}`]);
}

/**
 * Workers syntax/precedence/limits:
 * https://developers.cloudflare.com/workers/static-assets/redirects/
 * Column layout follows Bulk CSV, but query preservation defaults to TRUE for
 * Workers. Other flags still default to FALSE (including suffix):
 * https://developers.cloudflare.com/rules/url-forwarding/bulk-redirects/reference/csv-file-format/
 * Query matching is unsupported. The asset handler uses destination.search ||
 * request.search, so an empty '?' CANNOT discard a request query:
 * https://github.com/cloudflare/workers-sdk/blob/main/packages/workers-shared/asset-worker/src/handler.ts
 * @param {RedirectRecord[]} records @param {string | undefined} site
 * @returns {WorkersRedirect[]}
 */
export function workersRedirects(records, site) {
  if (!records.length) return [];
  const hosts = siteHosts(site);
  /** @type {Map<string, WorkersRedirect>} */
  const rules = new Map();
  let staticCount = 0;
  let dynamicCount = 0;
  records.forEach((record, index) => {
    const number = index + 1;
    const reject = (/** @type {string} */ message) =>
      fail(number, record.source, message);
    const from = new URL(`https://${record.source}`);
    const to = new URL(record.target);
    if (!hosts.has(from.hostname))
      reject(
        "source host is not the site's apex or www host; Workers _redirects cannot express domain-level rules.",
      );
    if (record.includeSubdomains)
      reject(
        "include_subdomains=TRUE cannot be expressed by Workers _redirects.",
      );
    if (
      /\*|:[A-Za-z]/.test(from.pathname + to.pathname + to.search + to.hash)
    ) {
      reject(
        "literal * or :placeholder syntax cannot be translated faithfully; use CSV subpath flags, not Workers patterns.",
      );
    }
    if (from.pathname.startsWith("//") || to.pathname.startsWith("//"))
      reject(
        "paths starting with // cannot be represented safely as relative Workers rules.",
      );
    if (!record.preserveQueryString && !to.search) {
      reject(
        "explicit preserve_query_string=FALSE would discard request queries, but Workers preserves them without a nonempty target query. Omit the flag or choose TRUE only if preserving queries is intended, or use another redirect mechanism.",
      );
    }
    if (record.preserveQueryString && to.search)
      reject("target query conflicts with preserve_query_string=TRUE.");
    const ownTarget = hosts.has(to.hostname);
    if (ownTarget && to.port)
      reject("same-site target port would be lost by a relative redirect.");
    const source = from.pathname;
    // Directory-to-directory suffix mappings are the documented Bulk example.
    // Refuse ambiguous slash joining instead of guessing at a different Location.
    if (
      record.subpathMatching &&
      record.preservePathSuffix &&
      source.endsWith("/") !== to.pathname.endsWith("/")
    ) {
      reject(
        "subpath_matching with preserve_path_suffix requires source and target paths with matching trailing-slash styles for an exact suffix mapping.",
      );
    }
    if (
      ownTarget &&
      (source === to.pathname ||
        (record.subpathMatching &&
          to.pathname.startsWith(source.endsWith("/") ? source : `${source}/`)))
    ) {
      reject(
        "relative target would match its own source and create a redirect loop (including apex/www aliases).",
      );
    }
    const target = (/** @type {boolean} */ suffix) =>
      `${ownTarget ? "" : to.origin}${to.pathname}${suffix && !to.pathname.endsWith("/") ? "/" : ""}${suffix ? ":splat" : ""}${to.search}${to.hash}`;
    const add = (
      /** @type {string} */ path,
      /** @type {string} */ destination,
    ) => {
      const previous = rules.get(path);
      if (previous)
        reject(
          `duplicate Workers source ${path}; already emitted by record ${previous.record} (${previous.original}).`,
        );
      const rule = {
        source: path,
        target: destination,
        status: record.status,
        record: number,
        original: record.source,
        ...(ownTarget &&
        !record.subpathMatching &&
        !source.endsWith("/") &&
        !/[*:]/.test(source) &&
        to.pathname === source + "/" &&
        !to.search &&
        !to.hash &&
        record.status === 301
          ? { slashRedirect: true }
          : {}),
      };
      if (`${path} ${destination} ${record.status}`.length > 1000)
        reject("Workers _redirects line exceeds the 1,000-character limit.");
      if (path.includes("*")) {
        if (++dynamicCount > 100)
          reject("Workers _redirects exceeds 100 dynamic rules.");
      } else if (++staticCount > 2000)
        reject("Workers _redirects exceeds 2,000 static rules.");
      rules.set(path, rule);
    };
    // A bare /old is still an exact match when subpath matching is enabled;
    // /old/* also covers /old/ without accidentally matching /older.
    if (!record.subpathMatching || !source.endsWith("/"))
      add(source, target(false));
    if (record.subpathMatching)
      add(
        `${source.endsWith("/") ? source : `${source}/`}*`,
        target(record.preservePathSuffix),
      );
  });
  return [...rules.values()].sort((a, b) => {
    const dynamic =
      Number(a.source.includes("*")) - Number(b.source.includes("*"));
    // Bulk matching chooses the most specific subpath; Workers chooses first.
    return (
      dynamic ||
      (a.source.includes("*") ? b.source.length - a.source.length : 0) ||
      (a.source < b.source ? -1 : a.source > b.source ? 1 : 0)
    );
  });
}

/** @param {string | URL} csv @param {string | undefined} site */
export function readWorkersRedirects(csv, site) {
  return existsSync(csv) ? workersRedirects(validateRedirects(csv), site) : [];
}

/** @param {string | URL} path */
export function assertNoRedirectsFile(path) {
  // lstat also detects a dangling symlink: ownership does not depend on its target.
  if (lstatSync(path, { throwIfNoEntry: false })) {
    throw new Error(
      `Remove ${path}; redirects.csv is the single source of truth for Workers _redirects.`,
    );
  }
}

/** @param {WorkersRedirect[]} rules @param {string | URL} directory */
export function writeWorkersRedirects(rules, directory) {
  const path =
    directory instanceof URL
      ? new URL("_redirects", directory)
      : join(directory, "_redirects");
  writeFileSync(
    path,
    rules
      .map(({ source, target, status }) => `${source} ${target} ${status}\n`)
      .join(""),
  );
}

/** @param {WorkersRedirect} rule @param {string} path */
export function redirectMatches(rule, path) {
  const normalize = (/** @type {string} */ value) =>
    value.replace(/\/+$/, "") || "/";
  return rule.source.endsWith("*")
    ? normalize(path) === normalize(rule.source.slice(0, -1)) ||
        path.startsWith(rule.source.slice(0, -1))
    : normalize(rule.source) === normalize(path);
}

/** @param {WorkersRedirect[]} rules @param {string} path @param {string} entrypoint @param {boolean} deferSlashRedirect */
export function assertRedirectPath(
  rules,
  path,
  entrypoint,
  deferSlashRedirect = true,
) {
  // Build-time candidates are checked against the actual directory index below.
  const rule = rules.find(
    (rule) =>
      !(deferSlashRedirect && rule.slashRedirect) &&
      redirectMatches(rule, path),
  );
  if (rule)
    fail(
      rule.record,
      rule.original,
      `Redirect collision at "${path}": shadows "${entrypoint}". Remove the redirect or move the page/endpoint/asset.`,
    );
}

/** Also covers public files, prerendered dynamic routes, and mirror snapshots.
 * @param {WorkersRedirect[]} rules @param {string} directory
 */
export function assertRedirectAssets(rules, directory) {
  if (!rules.length) return;
  const root = realpathSync(directory);
  const indexes = new Map();
  for (const rule of rules.filter((rule) => rule.slashRedirect)) {
    const index = resolve(
      directory,
      "." + decodeURIComponent(rule.source),
      "index.html",
    );
    const inside = (/** @type {string} */ path) => path.startsWith(root + sep);
    if (
      !inside(index) ||
      !existsSync(index) ||
      !statSync(index).isFile() ||
      !inside(realpathSync(index))
    )
      fail(
        rule.record,
        rule.original,
        "Slash redirect requires a built directory page inside the output directory.",
      );
    indexes.set(rule, index);
  }
  const walk = (/** @type {string} */ dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile()) {
        const path = `/${relative(directory, file).replaceAll("\\", "/")}`;
        // URL-encode literal file names without interpreting #, ? or % as syntax.
        const encoded = path.split("/").map(encodeURIComponent).join("/");
        for (const candidate of new Set([
          encoded,
          encoded.replace(/\.html$/i, ""),
          encoded.replace(/\/index\.html$/i, "/"),
        ])) {
          assertRedirectPath(
            rules.filter((rule) => indexes.get(rule) !== resolve(file)),
            candidate,
            file,
            false,
          );
        }
      }
    }
  };
  walk(directory);
}
