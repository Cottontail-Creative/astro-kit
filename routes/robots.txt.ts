import type { APIRoute } from "astro";
import settings from "virtual:cottontail-kit/settings";
import { robotsText } from "../internal/robots.ts";

export const prerender = true;
export const GET: APIRoute = () =>
  new Response(robotsText(settings.production, settings.sitemapUrl), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
