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
import { join } from "node:path";
import { noindexHtml } from "../internal/noindex-html.js";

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
  const mirror = join(process.cwd(), "mirror");
  const dist = join(process.cwd(), "dist");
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
        if (/\.html?$/i.test(file)) {
          await writeFile(file, noindexHtml(await readFile(file, "utf8")));
        }
      }
      await writeFile(
        join(staging, "robots.txt"),
        "User-agent: *\nDisallow: /\n",
      );
    }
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
