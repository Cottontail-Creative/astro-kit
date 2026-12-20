import { z } from "astro/zod";

/** Extend this object with site-specific fields; each site supplies its own loader. */
export const baseSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  seoTitle: z.string().optional(),
  ogImage: z.string().optional(),
  canonical: z.string().optional(),
  noindex: z.boolean().optional(),
});
