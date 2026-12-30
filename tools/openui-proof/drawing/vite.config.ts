import { designSystem } from "@the-office/ui/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react(), designSystem()],
  test: { environment: "jsdom", setupFiles: ["../../../packages/ui/vitest.setup.ts"] },
});
