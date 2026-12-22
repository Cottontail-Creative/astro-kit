import { execFileSync } from "node:child_process";
import { readFile, readdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const root = fileURLToPath(new URL("../", import.meta.url));
const fixture = new URL("./fixtures/basic/", import.meta.url);
const dist = new URL("dist/", fixture);

async function build(siteEnv?: string, options = {}, seoRobots?: string) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ASTRO_TELEMETRY_DISABLED: "1",
    FIXTURE_KIT_OPTIONS: JSON.stringify(options),
  };
  delete env.FIXTURE_SEO_ROBOTS;
  if (seoRobots !== undefined) env.FIXTURE_SEO_ROBOTS = seoRobots;
  delete env.SITE_ENV;
  if (siteEnv !== undefined) env.SITE_ENV = siteEnv;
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
  const files = await readdir(dist);
  const xml = (
    await Promise.all(
      files
        .filter((file) => /^sitemap.*\.xml$/.test(file))
        .map((file) => readFile(new URL(file, dist), "utf8")),
    )
  ).join("\n");
  const html = await Promise.all(
    ["index.html", "about/index.html", "404.html", "static.html"].map((file) =>
      readFile(new URL(file, dist), "utf8"),
    ),
  );
  const robots = files.includes("robots.txt")
    ? await readFile(new URL("robots.txt", dist), "utf8")
    : undefined;
  const seo = await readFile(new URL("seo/index.html", dist), "utf8");
  const privatePage = await readFile(
    new URL("noindex/index.html", dist),
    "utf8",
  );
  const forms = await readFile(new URL("forms/index.html", dist), "utf8");
  const anotherForm = await readFile(
    new URL("another-form/index.html", dist),
    "utf8",
  );
  const redirect = await readFile(new URL("_redirects", dist), "utf8");
  expect(redirect).toBe("/old-about /about/ 301\n/old-home / 301\n");
  for (const path of ["old-about/index.html", "old-home/index.html"]) {
    await expect(readFile(new URL(path, dist))).rejects.toThrow();
  }
  return { xml, html, robots, seo, privatePage, forms, anotherForm, redirect };
}

function expectForms(forms: string, anotherForm: string) {
  expect(forms.match(/<form\b/g)).toHaveLength(2);
  expect(forms).toContain(
    'method="post" action="https://forms.example.com/submit/example-site/contact"',
  );
  expect(forms).toContain(
    'action="https://forms.example.com/submit/example-site/signup"',
  );
  expect(forms).toContain('id="contact-form"');
  expect(forms).toContain('class="site-owned-class"');
  expect(forms.match(/name="_honeypot"/g)).toHaveLength(2);
  expect(forms.match(/<div hidden aria-hidden="true">/g)).toHaveLength(2);
  expect(forms).toContain('tabindex="-1" autocomplete="off"');
  expect(forms).toContain('name="_redirect" value="/thanks"');
  expect(forms).toContain('name="_error_redirect" value="/forms/?form=error"');
  expect(forms).toContain('name="_redirect" value="/subscribed"');
  expect(forms).toContain('name="_error_redirect" value="/signup?form=error"');
  expect(forms).toContain('name="name" required');
  expect(forms).toContain('name="email" type="email" required');
  expect(
    forms.match(
      /class="cf-turnstile" data-sitekey="1x00000000000000000000AA"/g,
    ),
  ).toHaveLength(2);
  for (const html of [forms, anotherForm]) {
    expect(html.match(/<script\b/g)).toHaveLength(1);
    expect(html).toContain(
      'src="https://challenges.cloudflare.com/turnstile/v0/api.js" defer',
    );
    expect(html).not.toContain("<style");
  }
}

test("production emits canonical URLs and crawlable HTML", async () => {
  const result = await build("production");
  expectForms(result.forms, result.anotherForm);
  for (const html of result.html)
    expect(html).not.toContain("challenges.cloudflare.com");
  expect(result.robots).toBe(
    "User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap-index.xml\n",
  );
  expect(result.xml).toContain("<loc>https://example.com/</loc>");
  expect(result.xml).toContain("<loc>https://example.com/about/</loc>");
  expect(result.xml).not.toContain("/404");
  for (const html of result.html) expect(html).not.toContain("noindex");
  expect(result.seo).toContain(
    'rel="canonical" href="https://example.com/seo/"',
  );
  expect(result.seo).toContain(
    'property="og:image" content="https://example.com/images/default.png"',
  );
  expect(result.seo).toContain('name="twitter:site" content="@example"');
  expect(result.seo).toContain('property="og:type" content="article"');
  expect(result.seo).toContain('property="og:locale" content="en_US"');
  expect(result.seo).toContain(
    'property="article:published_time" content="2026-01-01T12:00:00.000Z"',
  );
  expect(result.seo).toContain(
    'property="article:modified_time" content="2026-02-02T12:00:00.000Z"',
  );
  expect(result.seo).toContain(
    'name="twitter:card" content="summary_large_image"',
  );
  expect(result.seo).toContain("· Example Site</title>");
  expect(result.seo).toContain(
    "<title>A &lt;story&gt; &amp; &quot;quotes&quot; · Example Site</title>",
  );
  expect(result.seo).toContain(
    'name="description" content="Description <text> &amp; &quot;quotes&quot;"',
  );
  expect(result.seo).not.toContain('name="robots"');
  const scripts = [
    ...result.seo.matchAll(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
    ),
  ];
  expect(scripts).toHaveLength(2);
  expect(JSON.parse(scripts[0][1])["@type"]).toBe("Organization");
  expect(JSON.parse(scripts[1][1]).headline).toBe(
    "A </script><script>alert(1)</script> story",
  );
  expect(result.seo).not.toContain("<script>alert");
  expect(result.seo.match(/<script\b/g)).toHaveLength(2);
  expect(result.privatePage).toContain("<title>Private | Custom</title>");
  expect(result.privatePage).toContain('content="noindex, nofollow"');
  expect(result.privatePage).toContain(
    'href="https://other.example/canonical"',
  );
  expect(result.privatePage).toContain(
    'content="https://example.com/images/override.png"',
  );
  expect(result.privatePage).toContain('name="twitter:card" content="summary"');
  expect(result.privatePage).toContain(
    'name="twitter:site" content="@override"',
  );
  expect(result.privatePage).toContain('property="og:locale" content="en_GB"');
});

test.each([undefined, "preview", "Production"])(
  "SITE_ENV=%s blocks indexing without Seo",
  async (siteEnv) => {
    const result = await build(siteEnv, {
      sitemap: {
        customPages: ["https://example.com/leaked-page/"],
        customSitemaps: ["https://example.com/external.xml"],
      },
    });
    expect(result.robots).toBe("User-agent: *\nDisallow: /\n");
    expectForms(result.forms, result.anotherForm);
    expect(result.xml).not.toContain("<loc>");
    expect(result.seo).toContain('content="noindex, nofollow"');
    expect(result.seo).toContain('href="https://example.com/seo/"');
    for (const html of result.html) {
      expect(html).toMatch(
        /<head>\s*<meta name="robots" content="noindex, nofollow">/,
      );
      expect(html.match(/content="noindex, nofollow"/g)).toHaveLength(1);
      expect(html).not.toContain("<script");
    }
  },
);

test("explicit siteEnv and site override process environment and Astro config", async () => {
  const result = await build(undefined, {
    siteEnv: "production",
    site: "https://www.example.com/",
    sitemap: { filenameBase: "pages" },
  });
  expect(result.robots).toContain(
    "Sitemap: https://www.example.com/pages-index.xml",
  );
  expect(result.html[0]).not.toContain("noindex");
  expect(result.seo).toContain('href="https://www.example.com/seo/"');
  expect(result.seo).not.toContain('name="robots"');
});

test("sitemap and robots opt-outs do not disable preview HTML protection", async () => {
  const result = await build("production", {
    siteEnv: "preview",
    sitemap: false,
    robots: false,
  });
  expect(result.robots).toBeUndefined();
  expect(result.xml).toBe("");
  for (const html of result.html)
    expect(html).toContain('content="noindex, nofollow"');
});

test("disabled sitemap has no advertised sitemap", async () => {
  const result = await build("production", { sitemap: false });
  expect(result.robots).toBe("User-agent: *\nAllow: /\n");
  expect(result.xml).toBe("");
});

test("rendered social tags preserve defaults and support independent overrides", async () => {
  await build("production");
  const html = await readFile(new URL("social/index.html", dist), "utf8");
  const sections = [
    ...html.matchAll(/<section[^>]*>([\s\S]*?)<\/section>/g),
  ].map((match) => match[1]);
  expect(sections).toHaveLength(7);
  for (const tag of [
    'name="description"',
    'property="og:description"',
    'name="twitter:description"',
  ])
    expect(sections[0]).toContain(tag + ' content="Description"');
  for (const tag of ['property="og:title"', 'name="twitter:title"'])
    expect(sections[0]).toContain(tag + ' content="Legacy · Example Site"');
  for (const section of sections.slice(1, 4))
    expect(section).not.toMatch(
      /(?:name|property)="(?:description|og:description|twitter:description)"/,
    );
  for (const [tag, value] of [
    ["og:title", "OG title"],
    ["twitter:title", "Twitter title"],
    ["description", "Standard"],
    ["og:description", "OG description"],
    ["twitter:description", "Twitter description"],
    ["twitter:creator", "@creator"],
    ["og:image:width", "1200"],
    ["og:image:height", "630"],
  ])
    expect(sections[4]).toContain('="' + tag + '" content="' + value + '"');
  expect(sections[5]).toContain('name="description" content="Standard"');
  expect(sections[5]).not.toMatch(/(?:og|twitter):description/);
  expect(sections[6]).not.toContain('name="description"');
  expect(sections[6]).toContain('property="og:description" content="OG only"');
  expect(sections[6]).toContain(
    'name="twitter:description" content="Twitter only"',
  );
  expect(sections[0]).not.toMatch(
    /twitter:creator|og:image:width|og:image:height/,
  );
});

test.each(["production", undefined, "preview", "Production"])(
  "robots defaults and overrides render safely for SITE_ENV=%s",
  async (siteEnv) => {
    const directives =
      "max-snippet:-1, max-image-preview:standard, max-video-preview:-1";
    const result = await build(siteEnv, {}, directives);
    const override = await readFile(
      new URL("robots-directives/index.html", dist),
      "utf8",
    );
    const empty = await readFile(
      new URL("robots-empty/index.html", dist),
      "utf8",
    );
    const tags = (html: string) =>
      html.match(/<meta name="robots"[^>]*>/g) ?? [];
    if (siteEnv === "production") {
      expect(tags(result.seo)).toEqual([
        '<meta name="robots" content="' + directives + '">',
      ]);
      expect(tags(override)).toEqual([
        '<meta name="robots" content="max-snippet:25">',
      ]);
      expect(tags(empty)).toEqual([]);
    } else {
      for (const html of [result.seo, override, empty]) {
        expect(tags(html)).toEqual([
          '<meta name="robots" content="noindex, nofollow">',
        ]);
        expect(html).not.toContain("max-snippet");
        expect(html).not.toContain("max-image-preview");
      }
    }
    expect(tags(result.privatePage)).toEqual([
      '<meta name="robots" content="noindex, nofollow">',
    ]);
  },
);
