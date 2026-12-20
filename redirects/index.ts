import type { AstroUserConfig } from "astro";
export { parseRedirects, validateRedirects } from "../internal/redirect-csv.js";

export interface RedirectRecord {
  source: string;
  target: string;
  status: 301 | 302 | 307 | 308;
  preserveQueryString: boolean;
  includeSubdomains: boolean;
  subpathMatching: boolean;
  preservePathSuffix: boolean;
}

/**
 * @deprecated cottontailKit reads root redirects.csv and writes Workers _redirects.
 * Kept as an empty-map shim so default callers do not generate meta-refresh HTML.
 */
export function loadRedirects(
  path?: string | URL,
): NonNullable<AstroUserConfig["redirects"]> {
  if (path !== undefined && path !== "redirects.csv") {
    throw new Error(
      "loadRedirects(path) is deprecated: move the CSV to the Astro project root as redirects.csv and remove the call; cottontailKit now writes Workers _redirects.",
    );
  }
  console.warn(
    "loadRedirects() is deprecated and returns an empty map. cottontailKit reads root redirects.csv and writes Workers _redirects; remove the import and redirects: loadRedirects().",
  );
  return {};
}
