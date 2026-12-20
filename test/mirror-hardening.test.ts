import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const bin = fileURLToPath(new URL("../bin/mirror-build.js", import.meta.url));
const directive = '<meta name="robots" content="noindex, nofollow">';
const namespace = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';

async function checkSnapshot(
  files: Record<string, Buffer>,
  check: (output: string) => Promise<void>,
) {
  const root = await mkdtemp(join(tmpdir(), "astro-kit-mirror-hardening-"));
  try {
    for (const [file, bytes] of Object.entries(files)) {
      await mkdir(dirname(join(root, "mirror", file)), { recursive: true });
      await writeFile(join(root, "mirror", file), bytes);
    }
    for (const siteEnv of [undefined, "preview", "production"]) {
      const env = { ...process.env };
      delete env.SITE_ENV;
      if (siteEnv) env.SITE_ENV = siteEnv;
      const result = spawnSync(process.execPath, [bin], {
        cwd: root,
        env,
        encoding: "utf8",
      });
      expect(result.status, result.stderr).toBe(0);
      if (siteEnv === "production") {
        for (const [file, bytes] of Object.entries(files)) {
          expect(await readFile(join(root, "dist", file))).toEqual(bytes);
        }
      } else {
        await check(join(root, "dist"));
      }
      for (const [file, bytes] of Object.entries(files)) {
        expect(await readFile(join(root, "mirror", file))).toEqual(bytes);
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("preview empties sitemap URL sets and indexes at every depth", async () => {
  const roots = {
    "sitemap.xml": "urlset",
    "nested/sitemap-0.xml": "urlset",
    "nested/wp-sitemap-posts-page-1.xml": "urlset",
    "sitemap-index.xml": "sitemapindex",
    "deep/nested/wp-sitemap.xml": "sitemapindex",
    "nested/SITEMAP-INDEX.XML": "sitemapindex",
  };
  const files = Object.fromEntries(
    Object.entries(roots).map(([file, root]) => [
      file,
      Buffer.from(
        `<?xml version="1.0"?><${root} ${namespace}><${root === "urlset" ? "url" : "sitemap"}><loc>https://example.com/leaked/</loc></${root === "urlset" ? "url" : "sitemap"}></${root}>`,
      ),
    ]),
  );
  await checkSnapshot(files, async (output) => {
    for (const [file, root] of Object.entries(roots)) {
      expect(await readFile(join(output, file), "utf8")).toBe(
        `<${root} ${namespace}/>`,
      );
    }
  });
});

test("preview inserts only ASCII bytes into Latin-1 and UTF-8 HTML", async () => {
  const files = {
    "latin1.html": Buffer.from(
      "<!doctype html><html><head><title>Café £</title></head><body>àéö</body></html>",
      "latin1",
    ),
    "utf8.htm": Buffer.from(
      "<html><head><title>Café ☀</title></head><body>Résumé</body></html>",
    ),
  };
  await checkSnapshot(files, async (output) => {
    for (const [file, bytes] of Object.entries(files)) {
      const text = (await readFile(join(output, file))).toString("latin1");
      expect(text).toContain(directive);
      expect(Buffer.from(text.replace(directive, ""), "latin1")).toEqual(bytes);
    }
  });
});

test("preview protects extensionless HTML with whitespace or BOM and preserves other extensionless assets", async () => {
  const files = {
    "nested/doctype": Buffer.from(
      " \n<!DoCtYpE hTmL><html><head><title>Page</title></head><body>Page</body></html>",
    ),
    html: Buffer.from(
      "\uFEFF \n<HTML><HEAD><title>Page</title></HEAD><body>Page</body></HTML>",
    ),
    binary: Buffer.from([0, 255, 128, 60, 104, 116, 109, 108, 62]),
    text: Buffer.from("This is not an HTML document."),
  };
  await checkSnapshot(files, async (output) => {
    for (const file of ["nested/doctype", "html"] as const) {
      const text = (await readFile(join(output, file))).toString("latin1");
      expect(text).toContain(directive);
      expect(Buffer.from(text.replace(directive, ""), "latin1")).toEqual(
        files[file],
      );
    }
    for (const file of ["binary", "text"] as const) {
      expect(await readFile(join(output, file))).toEqual(files[file]);
    }
  });
});
