import { spawnSync } from "node:child_process";
import {
  cp,
  mkdtemp,
  mkdir,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "parse5";
import { afterEach, expect, test } from "vitest";
import { noindexHtml } from "../internal/noindex-html.js";

const fixture = new URL("./fixtures/mirror/mirror/", import.meta.url);
const bin = fileURLToPath(new URL("../bin/mirror-build.js", import.meta.url));
const workspaces: string[] = [];
afterEach(async () => {
  await Promise.all(
    workspaces
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

async function workspace(copy = true) {
  const path = await mkdtemp(join(tmpdir(), "astro-kit-mirror-"));
  workspaces.push(path);
  if (copy) {
    await cp(fixture, join(path, "mirror"), { recursive: true });
    await writeFile(
      join(path, "mirror/assets/binary.bin"),
      Buffer.from([0, 255, 1, 128, 13, 10]),
    );
  }
  return path;
}

function run(path: string, siteEnv?: string) {
  const env = { ...process.env };
  delete env.SITE_ENV;
  if (siteEnv !== undefined) env.SITE_ENV = siteEnv;
  const result = spawnSync(process.execPath, [bin], {
    cwd: path,
    env,
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  return result;
}

function headOf(html: string) {
  const document = parse(html);
  const root = document.childNodes
    .filter((node) => "tagName" in node)
    .find((node) => node.tagName === "html")!;
  return root.childNodes
    .filter((node) => "tagName" in node)
    .find((node) => node.tagName === "head")!;
}

function expectProtected(html: string) {
  const robots = headOf(html)
    .childNodes.filter((node) => "tagName" in node)
    .filter(
      (node) =>
        node.tagName === "meta" &&
        node.attrs.some(
          (attr) => attr.name === "name" && attr.value === "robots",
        ),
    );
  expect(robots).toHaveLength(1);
  const content = robots[0].attrs
    .find((attr) => attr.name === "content")!
    .value.toLowerCase();
  expect(content).toContain("noindex");
  expect(content).toContain("nofollow");
}

test("production copies every snapshot file byte-for-byte and removes stale output", async () => {
  const path = await workspace();
  await mkdir(join(path, "dist"));
  await writeFile(join(path, "dist/stale.html"), "stale");
  const result = run(path, "production");
  expect(result.status, result.stderr).toBe(0);
  for (const file of [
    "index.html",
    "nested/page.html",
    "implicit.html",
    "protected.html",
    "robots.txt",
    "assets/site.css",
    "assets/binary.bin",
  ]) {
    expect(await readFile(join(path, "dist", file))).toEqual(
      await readFile(join(path, "mirror", file)),
    );
  }
  await expect(readFile(join(path, "dist/stale.html"))).rejects.toThrow();
  expect(
    (await readdir(path)).filter((file) => file.startsWith(".mirror-build-")),
  ).toEqual([]);
});

test.each([undefined, "preview", "Production"])(
  "SITE_ENV=%s protects all nested HTML and preserves assets/source",
  async (siteEnv) => {
    const path = await workspace();
    const original = await readFile(join(path, "mirror/index.html"), "utf8");
    const result = run(path, siteEnv);
    expect(result.status, result.stderr).toBe(0);
    for (const file of [
      "index.html",
      "nested/page.html",
      "implicit.html",
      "protected.html",
    ]) {
      expectProtected(await readFile(join(path, "dist", file), "utf8"));
    }
    expect(await readFile(join(path, "dist/robots.txt"), "utf8")).toBe(
      "User-agent: *\nDisallow: /\n",
    );
    expect(await readFile(join(path, "mirror/index.html"), "utf8")).toBe(
      original,
    );
    for (const file of ["assets/site.css", "assets/binary.bin"])
      expect(await readFile(join(path, "dist", file))).toEqual(
        await readFile(join(path, "mirror", file)),
      );
    expect(run(path, "production").status).toBe(0);
    expect(await readFile(join(path, "dist/index.html"), "utf8")).toBe(
      original,
    );
  },
);

test("missing and recursively empty mirrors fail without deleting previous output", async () => {
  const path = await workspace(false);
  await mkdir(join(path, "dist"));
  await writeFile(join(path, "dist/keep.txt"), "keep");
  expect(run(path).status).toBe(1);
  await mkdir(join(path, "mirror/empty/nested"), { recursive: true });
  const result = run(path);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("empty");
  expect(await readFile(join(path, "dist/keep.txt"), "utf8")).toBe("keep");
});

test("production does not invent robots.txt when the snapshot has none", async () => {
  const path = await workspace();
  await rm(join(path, "mirror/robots.txt"));
  expect(run(path, "production").status).toBe(0);
  await expect(readFile(join(path, "dist/robots.txt"))).rejects.toThrow();
  expect(run(path).status).toBe(0);
  expect(await readFile(join(path, "dist/robots.txt"), "utf8")).toContain(
    "Disallow: /",
  );
});

test("symlinks in the mirror fail before replacing output", async () => {
  const path = await workspace();
  await symlink(
    join(path, "mirror/index.html"),
    join(path, "mirror/link.html"),
  );
  expect(run(path).status).toBe(1);
});

test("noindex insertion finds the actual head, keeps title/doctype, and is idempotent", () => {
  const original =
    "<!doctype html><!-- <head> --><html><title>Title</title><body>Body</body></html>";
  const protectedHtml = noindexHtml(original);
  expectProtected(protectedHtml);
  expect(protectedHtml).toContain("<!doctype html>");
  expect(
    headOf(protectedHtml).childNodes.some(
      (node) => "tagName" in node && node.tagName === "title",
    ),
  ).toBe(true);
  expect(noindexHtml(protectedHtml)).toBe(protectedHtml);
});
