import { defineConfig } from "astro/config";
import cottontailKit from "../../../index.ts";

export default defineConfig({
  site: "https://example.com",
  integrations: [cottontailKit()],
});
