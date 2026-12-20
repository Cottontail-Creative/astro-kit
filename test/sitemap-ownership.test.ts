import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const root = fileURLToPath(new URL("../", import.meta.url));

test.each([
  ["sitemap.xml", false],
  ["sitemap-index.xml", false],
  ["sitemap-0.xml", true],
  ["integration-before", false],
  ["integration-after", false],
  ["integration-after", true],
])(
  "rejects site-owned %s with sitemap disabled=%s",
  async (source, disabled) => {
    await mkdir(`${root}/.scratch`, { recursive: true });
    const fixture = await mkdtemp(`${root}/.scratch/sitemap-ownership-`);
    try {
      await mkdir(`${fixture}/src/pages`, { recursive: true });
      await mkdir(`${fixture}/public`, { recursive: true });
      await writeFile(
        `${fixture}/src/pages/index.astro`,
        "<html><head><title>Fixture</title></head><body>Fixture</body></html>",
      );
      const kit = `kit({ sitemap: ${disabled ? "false" : "{}"} })`;
      const integrations =
        source === "integration-before"
          ? `sitemap(), ${kit}`
          : source === "integration-after"
            ? `${kit}, sitemap()`
            : kit;
      if (source.endsWith(".xml")) {
        await writeFile(
          `${fixture}/public/${source}`,
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://example.com/leaked/</loc></url></urlset>',
        );
      }
      await writeFile(
        `${fixture}/astro.config.mjs`,
        `
      import kit from '../../index.ts';
      import sitemap from '@astrojs/sitemap';
      export default { site: 'https://example.com', integrations: [${integrations}] };
    `,
      );
      for (const siteEnv of ["production", "preview"]) {
        const result = spawnSync(
          "pnpm",
          ["exec", "astro", "build", "--root", fixture],
          {
            cwd: root,
            env: {
              ...process.env,
              SITE_ENV: siteEnv,
              ASTRO_TELEMETRY_DISABLED: "1",
            },
            encoding: "utf8",
          },
        );
        expect(result.error).toBeUndefined();
        expect(result.status).not.toBe(0);
        const output = result.stdout + result.stderr;
        expect(output).toContain(
          source.endsWith(".xml") ? `public/${source}` : "@astrojs/sitemap",
        );
        expect(output).toContain("cottontailKit");
      }
    } finally {
      await rm(fixture, { recursive: true, force: true });
    }
  },
);
