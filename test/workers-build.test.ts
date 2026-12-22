import { spawnSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test } from "vitest";

const root = fileURLToPath(new URL("../", import.meta.url));
const bin = `${root}/bin/mirror-build.js`;
const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

async function put(dir: string, path: string, value: string) {
  const file = `${dir}/${path}`;
  await mkdir(file.slice(0, file.lastIndexOf("/")), { recursive: true });
  await writeFile(file, value);
}

async function fixture(mirror = false, config = "") {
  await mkdir(`${root}/.scratch`, { recursive: true });
  const dir = await mkdtemp(`${root}/.scratch/workers-`);
  dirs.push(dir);
  await put(
    dir,
    mirror ? "mirror/index.html" : "src/pages/index.astro",
    "<!doctype html><html><head><title>Home</title></head><body>Home</body></html>",
  );
  if (!mirror)
    await put(
      dir,
      "astro.config.mjs",
      `import kit from '../../index.ts';
    import { loadRedirects } from '../../redirects/index.ts';
    export default { site: 'https://example.com', integrations: [kit()], ${config} };`,
    );
  return dir;
}

function run(
  dir: string,
  mirror: boolean,
  siteEnv?: string,
  args = ["--site", "https://example.com"],
) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ASTRO_TELEMETRY_DISABLED: "1",
  };
  delete env.SITE_ENV;
  if (siteEnv !== undefined) env.SITE_ENV = siteEnv;
  const result = spawnSync(
    mirror ? process.execPath : "pnpm",
    mirror ? [bin, ...args] : ["exec", "astro", "build", "--root", dir],
    {
      cwd: mirror ? dir : root,
      env,
      encoding: "utf8",
    },
  );
  expect(result.error).toBeUndefined();
  return { status: result.status, output: result.stdout + result.stderr };
}

test.each(["production", undefined, "preview"])(
  "legacy default caller writes Workers redirects without HTML for SITE_ENV=%s",
  async (siteEnv) => {
    const dir = await fixture(
      false,
      "redirects: loadRedirects(), outDir: './output/'",
    );
    await put(dir, "redirects.csv", "www.example.com/old,https://example.com/");
    const result = run(dir, false, siteEnv);
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain("deprecated");
    expect(await readFile(`${dir}/output/_redirects`, "utf8")).toBe(
      "/old / 301\n",
    );
    await expect(readFile(`${dir}/output/old/index.html`)).rejects.toThrow();
  },
);

test.each(["production", undefined])(
  "Astro public guard applies without a CSV and respects publicDir, SITE_ENV=%s",
  async (siteEnv) => {
    const dir = await fixture(false, "publicDir: './static/'");
    await put(dir, "static/_redirects", "/old / 301\n");
    const result = run(dir, false, siteEnv);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("static/_redirects");
    expect(result.output).toContain("single source of truth");
  },
);

test("public guard rejects a dangling symlink", async () => {
  const dir = await fixture();
  await mkdir(`${dir}/public`);
  await symlink(`${dir}/missing`, `${dir}/public/_redirects`);
  const result = run(dir, false);
  expect(result.status).not.toBe(0);
  expect(result.output).toContain("single source of truth");
});

test.each([false, true])(
  "empty CSV emits an empty file (mirror=%s)",
  async (mirror) => {
    const dir = await fixture(mirror);
    await put(dir, "redirects.csv", "");
    const result = run(dir, mirror);
    expect(result.status, result.output).toBe(0);
    expect(await readFile(`${dir}/dist/_redirects`, "utf8")).toBe("");
  },
);

test.each([
  [
    "src/pages/old/nested.astro",
    "example.com/old/,https://example.com/new/,,TRUE,FALSE,TRUE,TRUE",
    "<html><head></head><body>Page</body></html>",
  ],
  [
    "public/old/index.html",
    "example.com/old,https://example.com/new,,TRUE",
    "<html><head></head><body>Page</body></html>",
  ],
  [
    "public/old.css",
    "example.com/old.css,https://example.com/new.css,,TRUE",
    "body {}",
  ],
  [
    "src/pages/[slug].astro",
    "example.com/old,https://example.com/new,,TRUE",
    "---\nexport function getStaticPaths() { return [{params: {slug: 'old'}}]; }\n---\n<html><head></head><body>Dynamic</body></html>",
  ],
])("CSV redirect cannot shadow %s", async (path, csv, content) => {
  const dir = await fixture();
  await put(dir, path, content);
  await put(dir, "redirects.csv", csv);
  const result = run(dir, false);
  expect(result.status).not.toBe(0);
  expect(result.output).toMatch(/redirects.csv record 1.*Redirect collision/);
});

test("CSV redirect cannot shadow an injected endpoint", async () => {
  const dir = await fixture();
  await put(
    dir,
    "redirects.csv",
    "example.com/robots.txt/,https://example.com/new,,TRUE",
  );
  const result = run(dir, false, "production");
  expect(result.status).not.toBe(0);
  expect(result.output).toMatch(/Redirect collision.*robots.txt/);
  expect(result.output).toContain("routes/robots.txt.ts");
});

test.each([false, true])(
  "unrepresentable CSV fails the build (mirror=%s)",
  async (mirror) => {
    const dir = await fixture(mirror);
    await put(
      dir,
      "redirects.csv",
      "example.com/old,https://example.com/new,301,FALSE",
    );
    await put(dir, "dist/keep.txt", "previous");
    const result = run(dir, mirror);
    expect(result.status).not.toBe(0);
    expect(result.output).toMatch(/record 1.*preserve_query_string=FALSE/);
    if (mirror)
      expect(await readFile(`${dir}/dist/keep.txt`, "utf8")).toBe("previous");
  },
);

test.each(["production", undefined, "preview"])(
  "mirror emits the same rules and preserves source bytes for SITE_ENV=%s",
  async (siteEnv) => {
    const dir = await fixture(true);
    const original = await readFile(`${dir}/mirror/index.html`);
    const csv =
      "www.example.com/old/,https://example.com/new/,,,FALSE,TRUE,TRUE\nexample.com/external,https://other.example/new?fixed=1,308,FALSE\nexample.com/ordinary,https://example.com/";
    await put(dir, "redirects.csv", csv);
    const result = run(dir, true, siteEnv);
    expect(result.status, result.output).toBe(0);
    expect(await readFile(`${dir}/dist/_redirects`, "utf8")).toBe(
      "/external https://other.example/new?fixed=1 308\n/ordinary / 301\n/old/* /new/:splat 301\n",
    );
    expect(await readFile(`${dir}/mirror/index.html`)).toEqual(original);
    expect(await readFile(`${dir}/redirects.csv`, "utf8")).toBe(csv);
    await expect(readFile(`${dir}/dist/old/index.html`)).rejects.toThrow();
    const html = await readFile(`${dir}/dist/index.html`, "utf8");
    expect(html.includes("noindex, nofollow")).toBe(siteEnv !== "production");
  },
);

test.each(["public/_redirects", "mirror/_redirects"])(
  "mirror rejects %s before replacing previous output",
  async (path) => {
    const dir = await fixture(true);
    await put(dir, path, "/old / 301");
    await put(dir, "dist/keep.txt", "previous");
    const result = run(dir, true, "production");
    expect(result.status).toBe(1);
    expect(result.output).toContain("single source of truth");
    expect(await readFile(`${dir}/dist/keep.txt`, "utf8")).toBe("previous");
  },
);

test("mirror collision fails before replacing previous output", async () => {
  const dir = await fixture(true);
  await put(
    dir,
    "mirror/old/index.html",
    "<html><head></head><body>Old</body></html>",
  );
  await put(
    dir,
    "redirects.csv",
    "example.com/old,https://example.com/new,,TRUE",
  );
  await put(dir, "dist/keep.txt", "previous");
  const result = run(dir, true);
  expect(result.status).toBe(1);
  expect(result.output).toContain("Redirect collision");
  expect(await readFile(`${dir}/dist/keep.txt`, "utf8")).toBe("previous");
});

test("mirror requires a site for nonempty CSV and rejects unknown/missing CLI arguments", async () => {
  const dir = await fixture(true);
  await put(
    dir,
    "redirects.csv",
    "example.com/old,https://example.com/new,,TRUE",
  );
  expect(run(dir, true, undefined, []).output).toContain(
    "requires an absolute site URL",
  );
  expect(run(dir, true, undefined, ["--site"]).output).toContain("Usage:");
  expect(
    run(dir, true, undefined, ["--wrong", "https://example.com"]).output,
  ).toContain("Usage:");
});

test.each([false, true])(
  "directory slash 301 works in production and preview (mirror=%s)",
  async (mirror) => {
    const dir = await fixture(mirror);
    await put(
      dir,
      mirror ? "mirror/contact/index.html" : "src/pages/contact.astro",
      "<html><head><title>Contact</title></head><body>Contact</body></html>",
    );
    await put(
      dir,
      "redirects.csv",
      "www.example.com/contact,https://example.com/contact/,301",
    );
    for (const env of ["production", undefined]) {
      const result = run(dir, mirror, env);
      expect(result.status, result.output).toBe(0);
      expect(await readFile(dir + "/dist/_redirects", "utf8")).toBe(
        "/contact /contact/ 301\n",
      );
    }
  },
);

test.each([
  ["wrong status", "example.com/contact,https://example.com/contact/,302"],
  ["fragment", "example.com/contact,https://example.com/contact/#part,301"],
  [
    "query",
    "example.com/contact,https://example.com/contact/?fixed=1,301,FALSE",
  ],
  ["external", "example.com/contact,https://other.example/contact/,301"],
  [
    "subpath",
    "example.com/contact,https://example.com/contact/,301,TRUE,FALSE,TRUE,FALSE",
  ],
  ["self", "example.com/contact,https://example.com/contact,301"],
  ["reverse", "example.com/contact/,https://example.com/contact,301"],
  ["different target", "example.com/contact,https://example.com/other/,301"],
])("slash exception rejects %s", async (_name, csv) => {
  const dir = await fixture(true);
  await put(dir, "mirror/contact/index.html", "<html>Contact</html>");
  await put(dir, "redirects.csv", csv);
  const result = run(dir, true);
  expect(result.status, result.output).not.toBe(0);
});

test.each(["missing", "flat", "asset", "shared"])(
  "slash exception requires only its directory page: %s",
  async (kind) => {
    const dir = await fixture(true);
    if (kind === "flat" || kind === "shared")
      await put(dir, "mirror/contact.html", "<html>Contact</html>");
    if (kind === "asset") await put(dir, "mirror/contact", "asset");
    if (kind === "shared")
      await put(dir, "mirror/contact/index.html", "<html>Contact</html>");
    await put(
      dir,
      "redirects.csv",
      "example.com/contact,https://example.com/contact/,301",
    );
    const result = run(dir, true);
    expect(result.status, result.output).not.toBe(0);
  },
);

test("encoded directory source is checked against its decoded index", async () => {
  const dir = await fixture(true);
  await put(dir, "mirror/contact us/index.html", "<html>Contact</html>");
  await put(
    dir,
    "redirects.csv",
    "example.com/contact%20us,https://www.example.com/contact%20us/,301",
  );
  const result = run(dir, true);
  expect(result.status, result.output).toBe(0);
  expect(await readFile(dir + "/dist/_redirects", "utf8")).toBe(
    "/contact%20us /contact%20us/ 301\n",
  );
});
