/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Dev and preview share 5673, the API's CORS origin; strictPort fails instead of drifting off it.
// This repository's ports are listed in docs/agents/local-runs.md.
export default defineConfig({
  plugins: [react()],
  server: { port: 5673, strictPort: true },
  preview: { port: 5673, strictPort: true },
  // Vitest blanks every CSS import; styles.test.ts reads the stylesheet's text, so let that through.
  test: { css: { include: [/\/src\/styles\.css\?raw$/] } },
});
