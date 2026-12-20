import { readdir, readFile, writeFile } from "node:fs/promises";
import { noindexHtml } from "./preview-html.ts";

export async function protectOutputHtml(dir: URL): Promise<void> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = new URL(
      encodeURIComponent(entry.name) + (entry.isDirectory() ? "/" : ""),
      dir,
    );
    if (entry.isDirectory()) await protectOutputHtml(path);
    else if (entry.isFile() && /\.html?$/i.test(entry.name)) {
      const original = await readFile(path, "utf8");
      const protectedHtml = noindexHtml(original);
      if (protectedHtml !== original) await writeFile(path, protectedHtml);
    }
  }
}
