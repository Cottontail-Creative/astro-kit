/** @type {import("prettier").Config} */
const config = {
  printWidth: 80,
  tabWidth: 2,
  useTabs: false,
  semi: true,
  singleQuote: false,
  trailingComma: "all",
  // Resolve inside this package, including under pnpm's isolated dependencies.
  plugins: [new URL(import.meta.resolve("prettier-plugin-astro"))],
  overrides: [{ files: "*.astro", options: { parser: "astro" } }],
};

export default config;
