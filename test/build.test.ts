import { execFileSync } from "node:child_process";
import { readFile, readdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const root = fileURLToPath(new URL("../", import.meta.url));
const fixture = new URL("./fixtures/basic/", import.meta.url);
const dist = new URL("dist/", fixture);

async function build(siteEnv?: string, options = {}) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ASTRO_TELEMETRY_DISABLED: "1",
    FIXTURE_KIT_OPTIONS: JSON.stringify(options),
  };
  delete env.SITE_ENV;
  if (siteEnv !== undefined) env.SITE_ENV = siteEnv;
  await rm(dist, { recursive: true, force: true });
  execFileSync(
    "pnpm",
    ["exec", "astro", "build", "--root", fileURLToPath(fixture)],
    {
      cwd: root,
      env,
      encoding: "utf8",
      stdio: "pipe",
    },
  );
  const files = await readdir(dist);
  const xml = (
    await Promise.all(
      files
        .filter((file) => /^sitemap.*\.xml$/.test(file))
        .map((file) => readFile(new URL(file, dist), "utf8")),
    )
  ).join("\n");
  const html = await Promise.all(
    ["index.html", "about/index.html", "404.html", "static.html"].map((file) =>
      readFile(new URL(file, dist), "utf8"),
    ),
  );
  const robots = files.includes("robots.txt")
    ? await readFile(new URL("robots.txt", dist), "utf8")
    : undefined;
  return { xml, html, robots };
}

test("production emits canonical URLs and crawlable HTML", async () => {
  const result = await build("production");
  expect(result.robots).toBe(
    "User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap-index.xml\n",
  );
  expect(result.xml).toContain("<loc>https://example.com/</loc>");
  expect(result.xml).toContain("<loc>https://example.com/about/</loc>");
  expect(result.xml).not.toContain("/404");
  for (const html of result.html) expect(html).not.toContain("noindex");
});

test.each([undefined, "preview", "Production"])(
  "SITE_ENV=%s blocks indexing without Seo",
  async (siteEnv) => {
    const result = await build(siteEnv, {
      sitemap: {
        customPages: ["https://example.com/leaked-page/"],
        customSitemaps: ["https://example.com/external.xml"],
      },
    });
    expect(result.robots).toBe("User-agent: *\nDisallow: /\n");
    expect(result.xml).not.toContain("<loc>");
    for (const html of result.html) {
      expect(html).toMatch(
        /<head>\s*<meta name="robots" content="noindex, nofollow">/,
      );
      expect(html.match(/content="noindex, nofollow"/g)).toHaveLength(1);
      expect(html).not.toContain("<script");
    }
  },
);

test("explicit siteEnv and site override process environment and Astro config", async () => {
  const result = await build(undefined, {
    siteEnv: "production",
    site: "https://canonical.example/",
    sitemap: { filenameBase: "pages" },
  });
  expect(result.robots).toContain(
    "Sitemap: https://canonical.example/pages-index.xml",
  );
  expect(result.html[0]).not.toContain("noindex");
});

test("sitemap and robots opt-outs do not disable preview HTML protection", async () => {
  const result = await build("production", {
    siteEnv: "preview",
    sitemap: false,
    robots: false,
  });
  expect(result.robots).toBeUndefined();
  expect(result.xml).toBe("");
  for (const html of result.html)
    expect(html).toContain('content="noindex, nofollow"');
});

test("disabled sitemap has no advertised sitemap", async () => {
  const result = await build("production", { sitemap: false });
  expect(result.robots).toBe("User-agent: *\nAllow: /\n");
  expect(result.xml).toBe("");
});
