import type { Thing } from "schema-dts";

/** Default export of the site's root seo.config.ts. */
export interface SeoDefaults {
  robots?: string;
  locale?: string;
  siteName?: string;
  titleTemplate?: string;
  ogImage?: string | URL;
  twitterSite?: string;
}

export interface SeoProps {
  robots?: string;
  title: string;
  description: string;
  ogDescription?: string;
  twitterDescription?: string;
  ogTitle?: string;
  twitterTitle?: string;
  twitterCreator?: string;
  ogImageWidth?: number;
  ogImageHeight?: number;
  titleTemplate?: string;
  canonical?: string | URL;
  noindex?: boolean;
  ogImage?: string | URL;
  ogType?: "website" | "article";
  publishedAt?: Date;
  updatedAt?: Date;
  twitterCard?: "summary" | "summary_large_image";
  twitterSite?: string;
  jsonLd?: Thing | Thing[];
  locale?: string;
}

function absoluteUrl(value: string | URL, site: string | URL): string {
  const url = new URL(value, site);
  if (!/^https?:$/.test(url.protocol))
    throw new Error("SEO URLs must use http or https.");
  return url.href;
}

export function resolveSeo(
  props: SeoProps,
  defaults: SeoDefaults,
  context: { site?: string; url: URL; production: boolean },
) {
  if (!props.title?.trim()) {
    throw new Error("Seo requires a non-empty title.");
  }
  if (typeof props.description !== "string")
    throw new Error(
      "Seo requires a description string; use an explicit empty string to omit description tags.",
    );
  if (!context.site)
    throw new Error(
      "Seo requires a site URL in cottontailKit or Astro config.",
    );
  const template =
    props.titleTemplate ??
    defaults.titleTemplate ??
    (defaults.siteName ? `%s · ${defaults.siteName}` : "%s");
  const title = template.replaceAll("%s", props.title);
  const canonical = absoluteUrl(
    props.canonical ?? context.url.pathname,
    context.site,
  );
  const ogImage = props.ogImage ?? defaults.ogImage;
  return {
    title,
    description: props.description?.trim() ? props.description : undefined,
    ogDescription: props.ogDescription ?? props.description,
    twitterDescription: props.twitterDescription ?? props.description,
    ogTitle: props.ogTitle ?? title,
    twitterTitle: props.twitterTitle ?? title,
    twitterCreator: props.twitterCreator,
    ogImageWidth: props.ogImageWidth,
    ogImageHeight: props.ogImageHeight,
    canonical,
    noindex: !context.production || props.noindex === true,
    robots:
      !context.production || props.noindex === true
        ? "noindex, nofollow"
        : (props.robots ?? defaults.robots)?.trim() || undefined,
    ogImage: ogImage ? absoluteUrl(ogImage, context.site) : undefined,
    ogType: props.ogType ?? "website",
    siteName: defaults.siteName,
    publishedAt: props.publishedAt?.toISOString(),
    updatedAt: props.updatedAt?.toISOString(),
    twitterCard: props.twitterCard ?? "summary_large_image",
    twitterSite: props.twitterSite ?? defaults.twitterSite,
    locale: props.locale ?? defaults.locale ?? "en_US",
    jsonLd: props.jsonLd
      ? Array.isArray(props.jsonLd)
        ? props.jsonLd
        : [props.jsonLd]
      : [],
  };
}

/** Prevent HTML's script parser from interpreting JSON string content as markup. */
export function serializeJsonLd(value: Thing): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
