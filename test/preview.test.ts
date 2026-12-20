import { expect, test } from "vitest";
import {
  noindexHtml,
  protectPreviewResponse,
} from "../internal/preview-html.ts";
import { robotsText } from "../internal/robots.ts";

test.each([
  '<!doctype html><html><head data-test="1"><title>Title</title></head><body>Text</body></html>',
  "<HTML><HEAD><title>Title</title></HEAD><BODY>Text</BODY></HTML>",
  "<html><body>Text</body></html>",
  "<p>Text</p>",
])("inserts a static directive into HTML: %s", (html) => {
  expect(noindexHtml(html)).toMatch(
    /<head[^>]*><meta name="robots" content="noindex, nofollow">/i,
  );
  expect(noindexHtml(html)).toContain("Text");
});

test("preserves status and useful headers while removing invalidated metadata", async () => {
  const response = await protectPreviewResponse(
    new Response("<head></head><body>Missing</body>", {
      status: 404,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "content-length": "40",
        etag: "old",
        "cache-control": "no-store",
      },
    }),
  );
  expect(response.status).toBe(404);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.has("content-length")).toBe(false);
  expect(response.headers.has("etag")).toBe(false);
  expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  expect(await response.text()).toContain("noindex");
});

test("non-HTML responses pass through untouched", async () => {
  const response = Response.json({ ok: true });
  expect(await protectPreviewResponse(response)).toBe(response);
  const empty = new Response(null, { status: 204 });
  expect(await protectPreviewResponse(empty)).toBe(empty);
});

test("robots text never exposes a sitemap off production", () => {
  expect(robotsText(false, "https://example.com/sitemap-index.xml")).toBe(
    "User-agent: *\nDisallow: /\n",
  );
  expect(robotsText(true)).toBe("User-agent: *\nAllow: /\n");
});
