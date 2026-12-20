import type { AstroIntegration } from "astro";
import type { SitemapOptions } from "@astrojs/sitemap";
import { afterEach, expect, test, vi } from "vitest";
import cottontailKit, { type CottontailKitOptions } from "../index.ts";
import sitemap from "@astrojs/sitemap";

vi.mock("@astrojs/sitemap", () => ({
  default: vi.fn(() => ({ name: "sitemap", hooks: {} })),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

type Setup = Parameters<
  NonNullable<AstroIntegration["hooks"]["astro:config:setup"]>
>[0];
async function setup(
  options: CottontailKitOptions = {},
  site: string | undefined = "https://example.com",
) {
  const updateConfig = vi.fn();
  const injectRoute = vi.fn();
  const addMiddleware = vi.fn();
  await cottontailKit(options).hooks["astro:config:setup"]!({
    config: {
      root: new URL("./fixtures/basic/", import.meta.url),
      site,
      base: "/",
      integrations: [],
      publicDir: new URL("./fixtures/basic/public/", import.meta.url),
    },
    updateConfig,
    injectRoute,
    addMiddleware,
  } as unknown as Setup);
  return { updateConfig, injectRoute, addMiddleware };
}

test("production composes the site's sitemap filter", async () => {
  vi.stubEnv("SITE_ENV", "production");
  await setup({
    sitemap: { filter: (url) => !url.endsWith("private/"), priority: 0.7 },
  });
  const options = vi.mocked(sitemap).mock
    .calls[0][0] as NonNullable<SitemapOptions>;
  expect(options.filter!("https://example.com/")).toBe(true);
  expect(options.filter!("https://example.com/private/")).toBe(false);
  expect(options.priority).toBe(0.7);
});

test("preview cannot be unlocked by a supplied sitemap filter", async () => {
  vi.stubEnv("SITE_ENV", "preview");
  const { addMiddleware, injectRoute } = await setup({
    sitemap: {
      filter: () => true,
      customPages: ["https://example.com/extra"],
      customSitemaps: ["https://example.com/custom.xml"],
    },
  });
  const options = vi.mocked(sitemap).mock
    .calls[0][0] as NonNullable<SitemapOptions>;
  expect(options.filter!("https://example.com/")).toBe(false);
  expect(options.customPages).toEqual([]);
  expect(options.customSitemaps).toEqual([]);
  expect(addMiddleware).toHaveBeenCalledOnce();
  expect(injectRoute).toHaveBeenCalledWith(
    expect.objectContaining({ pattern: "/robots.txt", prerender: true }),
  );
});

test("invalid site is rejected early", async () => {
  await expect(setup({ site: "file:///tmp/site" })).rejects.toThrow(
    "http or https",
  );
  await expect(setup({ site: "not a URL" })).rejects.toThrow();
});

test("sitemap false does not install a sitemap integration", async () => {
  await setup({ sitemap: false });
  expect(sitemap).not.toHaveBeenCalled();
});
