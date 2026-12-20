import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { baseSchema } from "@cottontail/astro-kit/content";

export const collections = {
  pages: defineCollection({
    loader: glob({
      pattern: "**/*.md",
      base:
        process.env.FIXTURE_CONTENT_INVALID === "1"
          ? "./src/content/invalid"
          : "./src/content/valid",
    }),
    schema: baseSchema.extend({ heroImage: z.string() }),
  }),
};
