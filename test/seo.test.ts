import { expect, test } from "vitest";
import { resolveSeo, serializeJsonLd } from "../seo/index.ts";
import {
  article,
  breadcrumbs,
  localBusiness,
  organization,
} from "../schema/index.ts";

const context = {
  site: "https://example.com",
  url: new URL("https://preview.example/path/?tracking=1#fragment"),
  production: true,
};
const props = { title: "Page", description: "Description" };

test("default canonical uses the production origin and drops tracking query and fragment", () => {
  const seo = resolveSeo(props, {}, context);
  expect(seo.canonical).toBe("https://example.com/path/");
  expect(seo.title).toBe("Page");
  expect(seo.ogType).toBe("website");
  expect(seo.locale).toBe("en_US");
  expect(seo.twitterCard).toBe("summary_large_image");
  expect(seo.jsonLd).toEqual([]);
});

test("site defaults and explicit props use the expected precedence", () => {
  const defaults = {
    siteName: "Example",
    titleTemplate: "%s | Default",
    ogImage: "/default.png",
    twitterSite: "@default",
  };
  const seo = resolveSeo(
    {
      ...props,
      titleTemplate: "%s | Override",
      canonical: "/canonical",
      ogImage: new URL("https://images.example/image.png"),
      twitterSite: "@override",
      locale: "en_GB",
      twitterCard: "summary",
    },
    defaults,
    context,
  );
  expect(seo).toMatchObject({
    title: "Page | Override",
    canonical: "https://example.com/canonical",
    ogImage: "https://images.example/image.png",
    twitterSite: "@override",
    locale: "en_GB",
    twitterCard: "summary",
  });
  expect(resolveSeo(props, defaults, context).title).toBe("Page | Default");
  expect(resolveSeo(props, { siteName: "Example" }, context).title).toBe(
    "Page · Example",
  );
  expect(resolveSeo(props, defaults, context).ogImage).toBe(
    "https://example.com/default.png",
  );
});

test("preview cannot be made indexable by noindex=false", () => {
  expect(
    resolveSeo(
      { ...props, noindex: false },
      {},
      { ...context, production: false },
    ).noindex,
  ).toBe(true);
  expect(resolveSeo({ ...props, noindex: true }, {}, context).noindex).toBe(
    true,
  );
  expect(resolveSeo(props, {}, context).noindex).toBe(false);
});

test("required text, site URL and HTTP URLs are validated", () => {
  expect(() => resolveSeo({ ...props, title: " " }, {}, context)).toThrow(
    "title and description",
  );
  expect(() => resolveSeo({ ...props, description: "" }, {}, context)).toThrow(
    "title and description",
  );
  expect(() => resolveSeo(props, {}, { ...context, site: undefined })).toThrow(
    "site URL",
  );
  expect(() =>
    resolveSeo({ ...props, canonical: "javascript:alert(1)" }, {}, context),
  ).toThrow("http or https");
});

test("JSON-LD is valid JSON and cannot end the script element", () => {
  const value = article({
    headline: "</script><script>alert(1)</script>\u2028\u2029",
  });
  const serialized = serializeJsonLd(value);
  expect(serialized).not.toContain("<");
  expect(JSON.parse(serialized)).toEqual(value);
  expect(resolveSeo({ ...props, jsonLd: value }, {}, context).jsonLd).toEqual([
    value,
  ]);
});

test("organization and local business preserve typed schema fields without mutating input", () => {
  const input = {
    name: "Example",
    url: "https://example.com",
    sameAs: ["https://example.org"],
  };
  expect(organization(input)).toEqual({
    ...input,
    "@context": "https://schema.org",
    "@type": "Organization",
  });
  expect(
    localBusiness({
      ...input,
      address: { "@type": "PostalAddress", addressLocality: "Boise" },
    }),
  ).toMatchObject({
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    address: { addressLocality: "Boise" },
  });
  expect(input).not.toHaveProperty("@type");
});

test("breadcrumbs use ordered, one-based ListItems", () => {
  expect(
    breadcrumbs({
      items: [
        { name: "Home", url: "https://example.com/" },
        { name: "Page", url: "https://example.com/page/" },
      ],
    }),
  ).toEqual({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: "https://example.com/",
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Page",
        item: "https://example.com/page/",
      },
    ],
  });
});

test("article preserves author and ISO dates", () => {
  expect(
    article({
      headline: "News",
      datePublished: "2026-01-01",
      author: { "@type": "Person", name: "Example Author" },
    }),
  ).toEqual({
    "@context": "https://schema.org",
    "@type": "Article",
    headline: "News",
    datePublished: "2026-01-01",
    author: { "@type": "Person", name: "Example Author" },
  });
});
