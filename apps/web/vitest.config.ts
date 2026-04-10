/// <reference types="vitest" />
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

// First frontend test infra in the repo (R-02). jsdom env so React Testing
// Library can render components; setupFiles loads jest-dom matchers and
// resets between tests.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test-setup.ts"],
    css: false,
    // R-04: tsconfig.json sets `composite: true`, so `tsc -b` emits
    // compiled .test.js files into ./dist. Without this exclude, vitest
    // discovers BOTH the source .test.tsx and the stale compiled .test.js
    // counterpart, causing flakes whenever a test was edited after the
    // last typecheck. Default vitest exclude already covers node_modules.
    exclude: ["**/node_modules/**", "**/dist/**"],
  },
});
