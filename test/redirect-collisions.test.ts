import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const root = fileURLToPath(new URL("../", import.meta.url));

test.each([
  ["about.astro", "/about"],
  ["about.astro", "/about/"],
  ["about/index.astro", "/about/"],
  ["about.ts", "/about"],
  ["about.md", "/about/"],
  ["about.markdown", "/about/"],
  ["index.astro", "/"],
])(
  "rejects redirect %s at %s in production and preview",
  async (file, path) => {
    await mkdir(`${root}/.scratch`, { recursive: true });
    const fixture = await mkdtemp(`${root}/.scratch/redirect-collision-`);
    try {
      await mkdir(`${fixture}/src/pages/${file.includes("/") ? "about" : ""}`, {
        recursive: true,
      });

      await writeFile(
        `${fixture}/src/pages/${file}`,
        file.endsWith(".ts")
          ? 'export function GET() { return new Response("endpoint"); }'
          : "<html><head><title>Page</title></head><body>Page</body></html>",
      );
      await writeFile(
        `${fixture}/redirects.csv`,
        `example.com${path},https://example.com/target/\n`,
      );
      await writeFile(
        `${fixture}/astro.config.mjs`,
        `
      import kit from '../../index.ts';
      import { loadRedirects } from '../../redirects/index.ts';
      export default {
        site: 'https://example.com',
        redirects: loadRedirects(new URL('./redirects.csv', import.meta.url)),
        integrations: [kit()],
      };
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
        expect(output).toContain("Redirect collision");
        expect(output).toContain(path.replace(/\/+$/, "") || "/");
        expect(output).toContain(`src/pages/${file}`);
        expect(output).toContain("redirects");
      }
    } finally {
      await rm(fixture, { recursive: true, force: true });
    }
  },
);

test.each(["production", "preview"])(
  "rejects redirects shadowing injected endpoints in %s",
  async (siteEnv) => {
    await mkdir(`${root}/.scratch`, { recursive: true });
    const fixture = await mkdtemp(`${root}/.scratch/redirect-injected-`);
    try {
      await writeFile(
        `${fixture}/astro.config.mjs`,
        `
      import kit from '../../index.ts';
      export default {
        site: 'https://example.com',
        redirects: { '/robots.txt/': 'https://example.com/target/' },
        integrations: [kit()],
      };
    `,
      );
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
      expect(output).toContain("Redirect collision");
      expect(output).toContain("/robots.txt");
      expect(output).toContain("routes/robots.txt.ts");
      expect(output).toContain("redirects");
    } finally {
      await rm(fixture, { recursive: true, force: true });
    }
  },
);
