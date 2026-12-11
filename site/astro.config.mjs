import { defineConfig } from "astro/config";

// Static build only (GitHub Pages in replay mode).
// SITE_URL / BASE_PATH are set by the Pages workflow (e.g. https://spunlit.github.io + /break-me);
// locally both are unset and the site lives at /.
export default defineConfig({
  output: "static",
  site: process.env.SITE_URL || undefined,
  base: process.env.BASE_PATH || "/",
});
