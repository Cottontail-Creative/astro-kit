export function robotsText(production: boolean, sitemapUrl?: string): string {
  if (!production) return "User-agent: *\nDisallow: /\n";
  return `User-agent: *\nAllow: /\n${sitemapUrl ? `Sitemap: ${sitemapUrl}\n` : ""}`;
}
