#!/usr/bin/env node
import {
  cp,
  lstat,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { noindexHtml } from "../internal/noindex-html.js";
import {
  assertNoRedirectsFile,
  assertRedirectAssets,
  readWorkersRedirects,
  writeWorkersRedirects,
} from "../internal/workers-redirects.js";

/** @param {string} path */
async function statIfPresent(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "ENOENT"
    )
      return undefined;
    throw error;
  }
}

/** @param {string} directory @returns {Promise<string[]>} */
async function filesIn(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await filesIn(path)));
    else if (entry.isFile()) files.push(path);
    else
      throw new Error(
        `mirror/ must contain only regular files and directories: ${path}`,
      );
  }
  return files;
}

async function buildMirror() {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== "--site")) {
    throw new Error("Usage: mirror-build [--site https://example.com]");
  }
  const mirror = join(process.cwd(), "mirror");
  const dist = join(process.cwd(), "dist");
  assertNoRedirectsFile(join(process.cwd(), "public", "_redirects"));
  assertNoRedirectsFile(join(mirror, "_redirects"));
  const csv = join(process.cwd(), "redirects.csv");
  const hasRedirectsCsv = Boolean(await statIfPresent(csv));
  const redirects = readWorkersRedirects(csv, args[1]);
  const source = await statIfPresent(mirror);
  if (!source?.isDirectory() || source.isSymbolicLink()) {
    throw new Error("mirror/ is missing or is not a regular directory.");
  }
  if ((await filesIn(mirror)).length === 0)
    throw new Error("mirror/ is empty.");
  const destination = await statIfPresent(dist);
  if (
    destination &&
    (!destination.isDirectory() || destination.isSymbolicLink())
  ) {
    throw new Error(
      "dist/ must be a regular directory, not a file or symlink.",
    );
  }

  // Stage a complete build before replacing the previous output.
  const staging = await mkdtemp(join(process.cwd(), ".mirror-build-"));
  try {
    await cp(mirror, staging, { recursive: true });
    if (process.env.SITE_ENV !== "production") {
      for (const file of await filesIn(staging)) {
        if (/^(?:wp-)?sitemap.*\.xml$/i.test(basename(file))) {
          const xml = await readFile(file, "latin1");
          const root = /<(?:[\w.-]+:)?sitemapindex(?:\s|\/?>)/i.test(
            xml.replace(/<!--[\s\S]*?-->/g, ""),
          )
            ? "sitemapindex"
            : "urlset";
          await writeFile(
            file,
            `<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"/>`,
          );
        } else if (/\.html?$/i.test(file) || extname(file) === "") {
          // Latin-1 maps every byte one-to-one; the inserted markup is ASCII.
          const html = await readFile(file, "latin1");
          // Preserve a UTF-8 BOM without presenting its Latin-1 bytes to the parser.
          const bom = html.startsWith("\xEF\xBB\xBF") ? html.slice(0, 3) : "";
          const body = html.slice(bom.length);
          if (
            /\.html?$/i.test(file) ||
            /^\s*(?:<!doctype\s+html\b|<html(?:\s|>))/i.test(body)
          ) {
            await writeFile(file, bom + noindexHtml(body), "latin1");
          }
        }
      }
      await writeFile(
        join(staging, "robots.txt"),
        "User-agent: *\nDisallow: /\n",
      );
    }
    assertRedirectAssets(redirects, staging);
    if (hasRedirectsCsv) writeWorkersRedirects(redirects, staging);
    await rm(dist, { recursive: true, force: true });
    await rename(staging, dist);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

try {
  await buildMirror();
  console.log("mirror-build: copied mirror/ to dist/");
} catch (error) {
  console.error(
    `mirror-build: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
}
