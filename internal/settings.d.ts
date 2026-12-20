declare module "virtual:cottontail-kit/settings" {
  const settings: {
    production: boolean;
    site?: string;
    sitemapUrl?: string;
  };
  export default settings;
}

declare module "virtual:cottontail-kit/seo" {
  const defaults: import("../seo/index.ts").SeoDefaults;
  export default defaults;
}

declare module "virtual:cottontail-kit/forms" {
  const config: import("../forms/index.ts").FormsConfig | undefined;
  export default config;
}
