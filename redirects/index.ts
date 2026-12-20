import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import type { AstroUserConfig } from "astro";

export interface RedirectRecord {
  source: string;
  target: string;
  status: 301 | 302 | 307 | 308;
  preserveQueryString: boolean;
  includeSubdomains: boolean;
  subpathMatching: boolean;
  preservePathSuffix: boolean;
}

function fail(line: number, message: string): never {
  throw new Error(`redirects.csv line ${line}: ${message}`);
}

function sourceUrl(value: string, line: number): URL {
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
  let url: URL;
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

function targetUrl(value: string, line: number): URL {
  if (!/^https?:\/\//i.test(value) || /[\\\s\u0000-\u001f\u007f]/.test(value)) {
    fail(line, "target must be an absolute HTTP(S) URL without whitespace");
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return fail(line, "invalid target URL");
  }
  if (!url.hostname || url.username || url.password)
    fail(line, "target must have a host and no credentials");
  return url;
}

/** Parse and validate the workspace's headerless Cloudflare Bulk Redirects CSV. */
export function parseRedirects(csv: string): RedirectRecord[] {
  // csv-parse's non-column overload omits the wrappers produced by info: true.
  const rows = parse(csv, {
    bom: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
    info: true,
  }) as unknown as Array<{ record: string[]; info: { lines: number } }>;
  const seen = new Set<string>();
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
    const [
      preserveQueryString,
      includeSubdomains,
      subpathMatching,
      preservePathSuffix,
    ] = Array.from({ length: 4 }, (_, index) => flags[index] === "TRUE");
    if (preserveQueryString && to.search)
      fail(
        line,
        "target query string conflicts with preserve_query_string=TRUE",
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
      status: (status ? Number(status) : 301) as RedirectRecord["status"],
      preserveQueryString,
      includeSubdomains,
      subpathMatching,
      preservePathSuffix,
    };
  });
}

/** Validate a CSV file for sites/CI; returns all records, including edge-only flags. */
export function validateRedirects(
  path: string | URL = "redirects.csv",
): RedirectRecord[] {
  return parseRedirects(readFileSync(path, "utf8"));
}

/** Exact-path static fallback only. Does not deploy or emulate Cloudflare rules. */
export function loadRedirects(
  path: string | URL = "redirects.csv",
): NonNullable<AstroUserConfig["redirects"]> {
  const redirects: NonNullable<AstroUserConfig["redirects"]> = {};
  for (const record of validateRedirects(path)) {
    const pathname = new URL(`https://${record.source}`).pathname;
    const value = { destination: record.target, status: record.status };
    const existing = redirects[pathname];
    if (existing && JSON.stringify(existing) !== JSON.stringify(value)) {
      throw new Error(
        `redirects.csv: conflicting redirects for ${pathname} after stripping source hosts`,
      );
    }
    redirects[pathname] = value;
  }
  return redirects;
}
