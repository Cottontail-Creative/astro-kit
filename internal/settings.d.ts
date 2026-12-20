declare module "virtual:cottontail-kit/settings" {
  const settings: {
    production: boolean;
    site?: string;
    sitemapUrl?: string;
  };
  export default settings;
}
