import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import * as prettier from "prettier";
import { afterEach, expect, test } from "vitest";
import prettierConfig from "@cottontail/astro-kit/prettier";
import unlighthouseConfig from "@cottontail/astro-kit/unlighthouse";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});
async function consumer() {
  const path = await mkdtemp(join(tmpdir(), "astro-kit-config-"));
  directories.push(path);
  await mkdir(join(path, "node_modules/@cottontail"), { recursive: true });
  await symlink(
    fileURLToPath(new URL("../", import.meta.url)),
    join(path, "node_modules/@cottontail/astro-kit"),
    "dir",
  );
  await writeFile(join(path, "package.json"), '{"type":"module"}');
  return path;
}

test("a consumer extends the public tsconfig and checks its own sources", async () => {
  const path = await consumer();
  const configPath = join(path, "tsconfig.json");
  const sourcePath = join(path, "source.ts");
  await writeFile(
    configPath,
    JSON.stringify({ extends: "@cottontail/astro-kit/tsconfig.json" }),
  );
  await writeFile(sourcePath, 'export const value: number = "wrong";');
  const file = ts.readConfigFile(configPath, ts.sys.readFile);
  expect(file.error).toBeUndefined();
  const parsed = ts.parseJsonConfigFileContent(file.config, ts.sys, path);
  expect(
    parsed.errors.map((error) =>
      ts.flattenDiagnosticMessageText(error.messageText, "\n"),
    ),
  ).toEqual([]);
  expect(parsed.fileNames).toEqual([sourcePath]);
  expect(parsed.options.strict).toBe(true);
  expect(parsed.options.noEmit).toBe(true);
  const program = ts.createProgram(parsed.fileNames, parsed.options);
  expect(
    program
      .getSemanticDiagnostics()
      .some((diagnostic) => diagnostic.code === 2322),
  ).toBe(true);
});

test.each([ts.ModuleResolutionKind.Bundler, ts.ModuleResolutionKind.NodeNext])(
  "consumer preset imports typecheck with module resolution %s",
  async (moduleResolution) => {
    const path = await consumer();
    const sourcePath = join(path, "presets.ts");
    await writeFile(
      sourcePath,
      `import prettier from '@cottontail/astro-kit/prettier';
import unlighthouse from '@cottontail/astro-kit/unlighthouse';

const prettierOverride: typeof prettier = { ...prettier, singleQuote: true };
const unlighthouseOverride: typeof unlighthouse = {
  ...unlighthouse,
  ci: { ...unlighthouse.ci, budget: 95 },
  scanner: { ...unlighthouse.scanner, maxRoutes: 40 },
};
const reporter: 'jsonExpanded' = unlighthouseOverride.ci.reporter;
// @ts-expect-error Config options must remain typed, not any.
const invalidPrettier: typeof prettier = { ...prettier, singleQuote: 'yes' };
// @ts-expect-error Budgets must remain numeric, not any.
const invalidBudget: typeof unlighthouse.ci.budget = '95';
`,
    );
    const program = ts.createProgram([sourcePath], {
      strict: true,
      noEmit: true,
      types: [],
      target: ts.ScriptTarget.ESNext,
      module:
        moduleResolution === ts.ModuleResolutionKind.NodeNext
          ? ts.ModuleKind.NodeNext
          : ts.ModuleKind.ESNext,
      moduleResolution,
    });
    expect(
      ts
        .getPreEmitDiagnostics(program)
        .map((diagnostic) =>
          ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"),
        ),
    ).toEqual([]);
  },
);

test("shared Prettier config formats Astro and supports local option overrides", async () => {
  const source =
    '---\nconst title="Example"\n---\n<html><head><title>{title}</title></head><body><h1>{title}</h1></body></html>';
  const formatted = await prettier.format(source, {
    ...prettierConfig,
    filepath: "page.astro",
    parser: "astro",
  });
  expect(formatted).toContain('const title = "Example";');
  expect(
    await prettier.check(formatted, {
      ...prettierConfig,
      filepath: "page.astro",
      parser: "astro",
    }),
  ).toBe(true);
  const local = await prettier.format('const title = "Example";', {
    ...prettierConfig,
    parser: "typescript",
    singleQuote: true,
  });
  expect(local).toContain("'Example'");
  expect(prettierConfig.singleQuote).toBe(false);
});

test("consumer config imports resolve in plain Node with the packaged Astro plugin", async () => {
  const path = await consumer();
  const script = join(path, "check.mjs");
  await writeFile(
    script,
    `import prettier from '@cottontail/astro-kit/prettier';\nimport unlighthouse from '@cottontail/astro-kit/unlighthouse';\nconst plugin = await import(prettier.plugins[0].href);\nconsole.log(JSON.stringify({ astro: Boolean(plugin.parsers.astro), unlighthouse }));`,
  );
  const result = JSON.parse(
    execFileSync(process.execPath, [script], { cwd: path, encoding: "utf8" }),
  );
  expect(result.astro).toBe(true);
  expect(result.unlighthouse).toEqual({
    ci: { budget: 90, reporter: "jsonExpanded" },
    scanner: { maxRoutes: 200 },
  });
});

test("Unlighthouse nested overrides retain the shared reporter without mutating defaults", () => {
  const site = {
    ...unlighthouseConfig,
    ci: { ...unlighthouseConfig.ci, budget: 95 },
    scanner: { ...unlighthouseConfig.scanner, maxRoutes: 40 },
  };
  expect(site.ci).toEqual({ budget: 95, reporter: "jsonExpanded" });
  expect(site.scanner.maxRoutes).toBe(40);
  expect(unlighthouseConfig.ci.budget).toBe(90);
  expect(unlighthouseConfig.scanner.maxRoutes).toBe(200);
});
