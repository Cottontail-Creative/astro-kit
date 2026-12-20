// Plain data: importing this preset does not load the scanner or browser tools.
/** @type {{ ci: { budget: number; reporter: "jsonExpanded" }; scanner: { maxRoutes: number } }} */
const config = {
  ci: { budget: 90, reporter: "jsonExpanded" },
  scanner: { maxRoutes: 200 },
};

export default config;
