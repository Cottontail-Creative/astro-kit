import { execFileSync } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { expect, test } from "vitest";

const root = fileURLToPath(new URL("../", import.meta.url));
const fixture = new URL("./fixtures/analytics/", import.meta.url);
const dist = new URL("dist/", fixture);

async function build(
  siteEnv?: string,
  measurementId?: string,
  nodeEnv = "production",
) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: nodeEnv,
    ASTRO_TELEMETRY_DISABLED: "1",
  };
  delete env.SITE_ENV;
  delete env.FIXTURE_MEASUREMENT_ID;
  // Vitest sets Vite environment flags; do not leak them into the Astro CLI.
  delete env.PROD;
  delete env.DEV;
  delete env.MODE;
  delete env.VITE_USER_NODE_ENV;
  if (siteEnv !== undefined) env.SITE_ENV = siteEnv;
  if (measurementId !== undefined) env.FIXTURE_MEASUREMENT_ID = measurementId;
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
  return readFile(new URL("index.html", dist), "utf8");
}

test("production emits the GA4 reference scripts and initializes the expected ID", async () => {
  const html = await build("production", "G-ABC123");
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  expect(scripts).toHaveLength(2);
  expect(scripts[0][1]).toBe(
    ' async src="https://www.googletagmanager.com/gtag/js?id=G-ABC123"',
  );
  expect(scripts[0][2]).toBe("");
  expect(scripts[1][1]).toBe("");
  expect(scripts[1][2]).toBe(
    'window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag("js", new Date()); gtag("config", "G-ABC123");',
  );
  const context = { dataLayer: [] as unknown[][] };
  runInNewContext(scripts[1][2], { ...context, window: context });
  expect(Array.from(context.dataLayer[0])[0]).toBe("js");
  expect(Array.from(context.dataLayer[1])).toEqual(["config", "G-ABC123"]);
});

test("development emits nothing even with a production site environment", async () => {
  expect(await build("production", "G-ABC123", "development")).not.toMatch(
    /<script|gtag|dataLayer/,
  );
});

test.each([undefined, "preview", "Production"])(
  "SITE_ENV=%s emits no analytics",
  async (siteEnv) => {
    expect(await build(siteEnv, "G-ABC123")).not.toMatch(
      /<script|gtag|dataLayer/,
    );
  },
);

test.each([undefined, ""])(
  "missing or empty ID (%s) emits nothing",
  async (id) => {
    expect(await build("production", id)).not.toMatch(/<script|gtag|dataLayer/);
  },
);

test.each([
  ["production", "UA-123"],
  ["preview", "G-X</script><script>alert(1)</script>"],
  ["production", "G-lowercase"],
  ["production", " "],
])("malformed ID fails the build in %s: %s", async (siteEnv, id) => {
  await expect(build(siteEnv, id)).rejects.toThrow(
    "Analytics measurementId must be a GA4 ID matching G-[A-Z0-9]+.",
  );
});
