import { defineConfig } from "astro/config";
import cottontailKit from "../../../index.ts";

export default defineConfig({
  site: "https://example.com",
  integrations: [
    cottontailKit({
      // Exercise option precedence and sitemap opt-outs in real builds.
      ...(process.env.FIXTURE_KIT_OPTIONS
        ? JSON.parse(process.env.FIXTURE_KIT_OPTIONS)
        : {}),
    }),
  ],
});
