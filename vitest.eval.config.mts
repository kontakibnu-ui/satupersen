import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Billed evals against the real model. Kept out of `npm test` on purpose.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.eval.ts"],
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
