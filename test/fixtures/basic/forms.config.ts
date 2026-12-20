import type { FormsConfig } from "@cottontail/astro-kit";

export default {
  endpoint: "https://forms.example.com/submit",
  site: "example-site",
  // Cloudflare's documented public, always-passing test site key.
  turnstileSiteKey: "1x00000000000000000000AA",
} satisfies FormsConfig;
