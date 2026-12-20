import type { AstroConfig, IntegrationResolvedRoute } from "astro";
import { existsSync, readdirSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertRedirectPath,
  type WorkersRedirect,
} from "./workers-redirects.js";

const normalize = (path: string) => path.replace(/\/+$/, "") || "/";

function collision(path: string, source: string, entrypoint: string): never {
  throw new Error(
    `Redirect collision at "${normalize(path)}": Astro config redirects[${JSON.stringify(source)}] shadows "${entrypoint}". Remove the redirect or move the page/endpoint.`,
  );
}

/** Astro removes shadowed filesystem routes before its resolved-routes hook. */
export function assertFileRedirects(
  config: AstroConfig,
  csvRules: WorkersRedirect[] = [],
): void {
  const redirects = new Map(
    Object.keys(config.redirects).map((path) => [normalize(path), path]),
  );
  const pages = fileURLToPath(new URL("pages/", config.srcDir));
  if ((!redirects.size && !csvRules.length) || !existsSync(pages)) return;
  const extensions = new Set([
    ".astro",
    ".md",
    ".markdown",
    ".mdown",
    ".mkdn",
    ".mkd",
    ".mdwn",
    ".js",
    ".ts",
  ]);
  if (config.integrations.some(({ name }) => name === "@astrojs/mdx")) {
    extensions.add(".mdx");
  }
  function walk(dir: string): void {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (
        entry.name.startsWith("_") ||
        (entry.name.startsWith(".") && entry.name !== ".well-known")
      )
        continue;
      const file = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(file);
      } else if (extensions.has(extname(entry.name))) {
        const stem = relative(pages, file)
          .replaceAll("\\", "/")
          .slice(0, -extname(entry.name).length);
        const path = normalize(`/${stem.replace(/(^|\/)index$/, "")}`);
        assertRedirectPath(
          csvRules,
          path,
          relative(fileURLToPath(config.root), file).replaceAll("\\", "/"),
        );
        const source = redirects.get(path);
        if (source !== undefined)
          collision(
            path,
            source,
            relative(fileURLToPath(config.root), file).replaceAll("\\", "/"),
          );
      }
    }
  }
  walk(pages);
}

/** Also cover injected routes, which remain present in the resolved manifest. */
export function assertResolvedRedirects(
  routes: IntegrationResolvedRoute[],
): void {
  const pages = new Map(
    routes
      .filter(({ type }) => type === "page" || type === "endpoint")
      .map((route) => [normalize(route.pattern), route]),
  );
  for (const route of routes) {
    if (route.type !== "redirect") continue;
    const page = pages.get(normalize(route.pattern));
    if (page) collision(route.pattern, route.entrypoint, page.entrypoint);
  }
}
