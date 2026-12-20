import { defineConfig } from "astro/config";
import cottontailKit from "../../../index.ts";
import { loadRedirects } from "@cottontail/astro-kit/redirects";

export default defineConfig({
  site: "https://example.com",
  redirects: loadRedirects(new URL("./redirects.csv", import.meta.url)),
  integrations: [
    cottontailKit({
      // Exercise option precedence and sitemap opt-outs in real builds.
      ...(process.env.FIXTURE_KIT_OPTIONS
        ? JSON.parse(process.env.FIXTURE_KIT_OPTIONS)
        : {}),
    }),
  ],
});
