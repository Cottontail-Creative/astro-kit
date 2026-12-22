import sitemap, { type SitemapOptions } from "@astrojs/sitemap";
import type { AstroIntegration } from "astro";
import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { protectOutputHtml } from "./internal/preview-output.ts";
import {
  assertNoRedirectsFile,
  assertRedirectAssets,
  assertRedirectPath,
  readWorkersRedirects,
  writeWorkersRedirects,
} from "./internal/workers-redirects.js";
import {
  assertFileRedirects,
  assertResolvedRedirects,
} from "./internal/redirect-collisions.ts";

export type { SeoDefaults, SeoProps } from "./seo/index.ts";
export type { FormsConfig, FormProps } from "./forms/index.ts";

export interface AnalyticsProps {
  measurementId?: string;
}

export interface CottontailKitOptions {
  site?: string;
  siteEnv?: string;
  sitemap?: SitemapOptions | false;
  robots?: false;
}

/** Preview protection is decided at build time, including explicit option overrides. */
export default function cottontailKit(
  options: CottontailKitOptions = {},
): AstroIntegration {
  let production = false;
  let redirects: ReturnType<typeof readWorkersRedirects> = [];
  let hasRedirectsCsv = false;
  return {
    name: "@cottontail/astro-kit",
    hooks: {
      "astro:config:setup": ({
        config,
        updateConfig,
        injectRoute,
        addMiddleware,
      }) => {
        // This runs before the kit adds its own sitemap integration.
        if (
          config.integrations.some(({ name }) => name === "@astrojs/sitemap")
        ) {
          throw new Error(
            "Remove the separate @astrojs/sitemap integration; configure sitemap options through cottontailKit({ sitemap: { ... } }) so previews stay protected.",
          );
        }
        if (existsSync(config.publicDir)) {
          const sitemapFile = readdirSync(config.publicDir).find((file) =>
            /^sitemap.*\.xml$/i.test(file),
          );
          if (sitemapFile) {
            throw new Error(
              `Remove public/${sitemapFile} (${fileURLToPath(new URL(sitemapFile, config.publicDir))}); cottontailKit owns sitemap output in every environment, including when sitemap is disabled.`,
            );
          }
        }
        production = (options.siteEnv ?? process.env.SITE_ENV) === "production";
        const site = options.site ?? config.site;
        if (!site && (production || options.sitemap !== false)) {
          throw new Error(
            "cottontailKit requires an absolute site URL in Astro config or options.site.",
          );
        }
        if (site && !/^https?:$/.test(new URL(site).protocol)) {
          throw new Error("cottontailKit site must use http or https.");
        }
        const sitemapOptions = options.sitemap || {};
        const base = config.base.replace(/^\/+|\/+$/g, "");
        const sitemapUrl =
          site && options.sitemap !== false
            ? new URL(
                `${base ? `${base}/` : ""}${sitemapOptions.filenameBase ?? "sitemap"}-index.xml`,
                `${site.replace(/\/+$/, "")}/`,
              ).href
            : undefined;
        const settings = { production, site, sitemapUrl };
        const seoConfig = new URL("seo.config.ts", config.root);
        const formsConfig = new URL("forms.config.ts", config.root);
        updateConfig({
          ...(site ? { site } : {}),
          integrations:
            options.sitemap === false
              ? []
              : [
                  sitemap({
                    ...sitemapOptions,
                    // A custom filter or external sitemap must never expose preview URLs.
                    ...(!production
                      ? { customPages: [], customSitemaps: [] }
                      : {}),
                    filter: (page) =>
                      production && (sitemapOptions.filter?.(page) ?? true),
                  }),
                ],
          vite: {
            plugins: [
              {
                name: "cottontail-kit-settings",
                resolveId(id) {
                  if (
                    id === "virtual:cottontail-kit/settings" ||
                    id === "virtual:cottontail-kit/seo" ||
                    id === "virtual:cottontail-kit/forms"
                  )
                    return `\0${id}`;
                },
                load(id) {
                  if (id === "\0virtual:cottontail-kit/settings") {
                    return `export default ${JSON.stringify(settings)};`;
                  }
                  if (id === "\0virtual:cottontail-kit/seo") {
                    this.addWatchFile(fileURLToPath(seoConfig));
                    return existsSync(seoConfig)
                      ? `export { default } from ${JSON.stringify(fileURLToPath(seoConfig))};`
                      : "export default {};";
                  }
                  if (id === "\0virtual:cottontail-kit/forms") {
                    this.addWatchFile(fileURLToPath(formsConfig));
                    return existsSync(formsConfig)
                      ? `export { default } from ${JSON.stringify(fileURLToPath(formsConfig))};`
                      : "export default undefined;";
                  }
                },
              },
            ],
          },
        });
        if (options.robots !== false) {
          if (existsSync(new URL("robots.txt", config.publicDir))) {
            throw new Error(
              "Remove public/robots.txt or set cottontailKit({ robots: false }) to own that file.",
            );
          }
          injectRoute({
            pattern: "/robots.txt",
            entrypoint: new URL("./routes/robots.txt.ts", import.meta.url),
            prerender: true,
          });
        }
        if (!production) {
          addMiddleware({
            entrypoint: new URL(
              "./internal/preview-middleware.ts",
              import.meta.url,
            ),
            order: "pre",
          });
        }
      },
      "astro:config:done": ({ config }) => {
        assertNoRedirectsFile(new URL("_redirects", config.publicDir));
        const csv = new URL("redirects.csv", config.root);
        hasRedirectsCsv = existsSync(csv);
        redirects = readWorkersRedirects(csv, options.site ?? config.site);
        assertFileRedirects(config, redirects);
      },
      "astro:routes:resolved": ({ routes }) => {
        assertResolvedRedirects(routes);
        for (const route of routes) {
          assertRedirectPath(redirects, route.pattern, route.entrypoint);
        }
      },
      "astro:build:done": async ({ dir }) => {
        assertRedirectAssets(redirects, fileURLToPath(dir));
        if (hasRedirectsCsv) writeWorkersRedirects(redirects, dir);
        // Public HTML and static redirect pages do not pass through middleware.
        if (!production) await protectOutputHtml(dir);
      },
    },
  };
}
