import { spawnSync } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "astro/zod";
import { expect, test } from "vitest";
import { baseSchema } from "@cottontail/astro-kit/content";

const required = { title: "Page", description: "Description" };

test("baseSchema is a Zod object with required title and description key", () => {
  expect(baseSchema).toBeInstanceOf(z.ZodObject);
  expect(baseSchema.parse(required)).toEqual(required);
  expect(baseSchema.safeParse({ title: "Page" }).success).toBe(false);
  expect(baseSchema.safeParse({ description: "Description" }).success).toBe(
    false,
  );
});

test.each(["title"])("%s must be nonempty text", (field) => {
  for (const value of [undefined, null, "", 123, false]) {
    expect(baseSchema.safeParse({ ...required, [field]: value }).success).toBe(
      false,
    );
  }
});

test("optional SEO fields accept strings and a boolean noindex without adding defaults", () => {
  const data = {
    ...required,
    seoTitle: "SEO title",
    ogImage: "/social.png",
    canonical: "https://example.com/page",
    noindex: true,
  };
  expect(baseSchema.parse(data)).toEqual(data);
  expect(baseSchema.safeParse({ ...required, noindex: "false" }).success).toBe(
    false,
  );
  for (const field of ["seoTitle", "ogImage", "canonical"]) {
    expect(baseSchema.safeParse({ ...required, [field]: 123 }).success).toBe(
      false,
    );
  }
});

test("sites can extend the schema using astro/zod without changing the base", () => {
  const extended = baseSchema.extend({ heroImage: z.string() });
  expect(extended.safeParse(required).success).toBe(false);
  expect(extended.parse({ ...required, heroImage: "/hero.png" })).toEqual({
    ...required,
    heroImage: "/hero.png",
  });
  expect(baseSchema.parse(required)).toEqual(required);
});

const root = fileURLToPath(new URL("../", import.meta.url));
const fixture = new URL("./fixtures/content/", import.meta.url);

async function buildContent(invalid: boolean) {
  await rm(new URL("dist/", fixture), { recursive: true, force: true });
  await rm(new URL(".astro/", fixture), { recursive: true, force: true });
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ASTRO_TELEMETRY_DISABLED: "1",
    FIXTURE_CONTENT_INVALID: invalid ? "1" : "0",
  };
  delete env.SITE_ENV;
  const result = spawnSync(
    "pnpm",
    ["exec", "astro", "build", "--root", fileURLToPath(fixture)],
    { cwd: root, env, encoding: "utf8", timeout: 60000 },
  );
  if (result.error) throw result.error;
  return { status: result.status, output: result.stdout + result.stderr };
}

test("a loader-based collection builds with the extended base schema", async () => {
  const result = await buildContent(false);
  expect(result.status, result.output).toBe(0);
  expect(await readFile(new URL("dist/index.html", fixture), "utf8")).toContain(
    "Content fixture",
  );
});

test("a real Astro build rejects a content entry with no description", async () => {
  const result = await buildContent(true);
  expect(result.status).not.toBe(0);
  expect(result.output).toMatch(/description/);
});

test("empty descriptions are accepted but nonstrings are rejected", () => {
  expect(baseSchema.parse({ title: "Page", description: "" }).description).toBe(
    "",
  );
  for (const description of [undefined, null, 123, false])
    expect(baseSchema.safeParse({ title: "Page", description }).success).toBe(
      false,
    );
});
