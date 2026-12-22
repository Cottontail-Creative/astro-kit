import type { SeoDefaults } from "@cottontail/astro-kit";

export default {
  robots: process.env.FIXTURE_SEO_ROBOTS,
  siteName: "Example Site",
  ogImage: "/images/default.png",
  twitterSite: "@example",
} satisfies SeoDefaults;
