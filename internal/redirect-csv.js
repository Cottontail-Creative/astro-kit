import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
/** @typedef {import("../redirects/index.ts").RedirectRecord} RedirectRecord */

/** @param {number} line @param {string} message @returns {never} */
function fail(line, message) {
  throw new Error(`redirects.csv line ${line}: ${message}`);
}

/** @param {string} value @param {number} line */
function sourceUrl(value, line) {
  if (
    !/^[^/]+\//.test(value) ||
    value.includes("://") ||
    /[?#\\\s\u0000-\u001f\u007f]/.test(value)
  ) {
    fail(
      line,
      "source must be host/path without a scheme, query string, fragment, or whitespace",
    );
  }
  let url;
  try {
    url = new URL(`https://${value}`);
  } catch {
    return fail(line, "invalid source URL");
  }
  const authority = value.slice(0, value.indexOf("/"));
  const authorityWithoutIpv6 = authority.replace(/^\[[^\]]+\]/, "");
  if (
    !url.hostname ||
    url.username ||
    url.password ||
    authorityWithoutIpv6.includes(":")
  ) {
    fail(line, "source must not contain credentials or a port");
  }
  if (/[\[\]]/.test(url.pathname))
    fail(
      line,
      "encode literal brackets in source paths; they are Astro route syntax",
    );
  return url;
}

/** @param {string} value @param {number} line */
function targetUrl(value, line) {
  if (!/^https?:\/\//i.test(value) || /[\\\s\u0000-\u001f\u007f]/.test(value)) {
    fail(line, "target must be an absolute HTTP(S) URL without whitespace");
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    return fail(line, "invalid target URL");
  }
  if (!url.hostname || url.username || url.password)
    fail(line, "target must have a host and no credentials");
  return url;
}

/** Parse the Bulk CSV column layout with the kit's Workers query default. */
/** @param {string} csv @returns {RedirectRecord[]} */
export function parseRedirects(csv) {
  // csv-parse's non-column overload omits the wrappers produced by info: true.
  const rows =
    /** @type {Array<{ record: string[]; info: { lines: number } }>} */ (
      /** @type {unknown} */ (
        parse(csv, {
          bom: true,
          skip_empty_lines: true,
          trim: true,
          relax_column_count: true,
          info: true,
        })
      )
    );
  const seen = new Set();
  return rows.map(({ record: fields, info }) => {
    const line = info.lines;
    if (fields.length < 2 || fields.length > 7)
      fail(line, "expected 2–7 columns and no header row");
    const [source, target, status = "", ...flags] = fields;
    const from = sourceUrl(source, line);
    const to = targetUrl(target, line);
    const key = from.host + from.pathname;
    if (seen.has(key)) fail(line, `duplicate source ${source}`);
    seen.add(key);
    if (!["", "301", "302", "307", "308"].includes(status))
      fail(line, "status must be 301, 302, 307, 308, or empty");
    if (flags.some((flag) => !["", "TRUE", "FALSE"].includes(flag)))
      fail(line, "boolean fields must be TRUE, FALSE, or empty");
    // Workers preserves incoming queries unless a fixed target query replaces them.
    // Unlike Bulk CSV, empty/omitted query preservation therefore defaults to true.
    const preserveQueryString = flags[0] !== "FALSE";
    const [includeSubdomains, subpathMatching, preservePathSuffix] = Array.from(
      { length: 3 },
      (_, index) => flags[index + 1] === "TRUE",
    );
    if (preserveQueryString && to.search)
      fail(
        line,
        "target query string conflicts with preserve_query_string=TRUE (including empty/omitted); use explicit FALSE for a fixed target query",
      );
    if (
      from.host === to.host &&
      from.pathname === to.pathname &&
      !to.search &&
      !to.hash
    )
      fail(line, "source and target would redirect to the same URL path");
    return {
      source,
      target,
      status: /** @type {RedirectRecord["status"]} */ (
        status ? Number(status) : 301
      ),
      preserveQueryString,
      includeSubdomains,
      subpathMatching,
      preservePathSuffix,
    };
  });
}

/** Validate a CSV file for sites/CI; returns all records, including edge-only flags. */
/** @param {string | URL} [path] */
export function validateRedirects(path = "redirects.csv") {
  return parseRedirects(readFileSync(path, "utf8"));
}
