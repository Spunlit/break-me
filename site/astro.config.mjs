import { defineConfig } from "astro/config";

// Static build only (GitHub Pages in replay mode).
export default defineConfig({ output: "static" });
