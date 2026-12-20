import type {
  Article,
  BreadcrumbList,
  LocalBusiness,
  Organization,
  WithContext,
} from "schema-dts";

export type OrganizationOptions = Omit<
  Extract<Organization, { "@type": "Organization" }>,
  "@type"
> & { name: string; url: string };
export type LocalBusinessOptions = Omit<
  Extract<LocalBusiness, { "@type": "LocalBusiness" }>,
  "@type"
> & { name: string; url: string };
export type ArticleOptions = Omit<
  Extract<Article, { "@type": "Article" }>,
  "@type"
> & { headline: string };
export interface BreadcrumbsOptions {
  items: ReadonlyArray<{ name: string; url: string }>;
}

export function organization(
  options: OrganizationOptions,
): WithContext<Organization> {
  return {
    ...options,
    "@context": "https://schema.org",
    "@type": "Organization",
  };
}

export function localBusiness(
  options: LocalBusinessOptions,
): WithContext<LocalBusiness> {
  return {
    ...options,
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
  };
}

export function breadcrumbs({
  items,
}: BreadcrumbsOptions): WithContext<BreadcrumbList> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map(({ name, url }, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name,
      item: url,
    })),
  };
}

export function article(options: ArticleOptions): WithContext<Article> {
  return { ...options, "@context": "https://schema.org", "@type": "Article" };
}
