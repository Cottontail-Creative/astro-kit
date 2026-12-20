import { defineMiddleware } from "astro:middleware";
import { protectPreviewResponse } from "./preview-html.ts";

export const onRequest = defineMiddleware(async (_context, next) =>
  protectPreviewResponse(await next()),
);
