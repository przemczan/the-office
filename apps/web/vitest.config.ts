import { defaultServerConditions, mergeConfig } from "vite";
import { defineProject } from "vitest/config";
import viteConfig from "./vite.config.ts";

export default mergeConfig(
  viteConfig,
  // Isolated, unlike the service's tests: files swap shared modules with vi.mock, which a module
  // another file already loaded in the same worker wouldn't see (apps/service/docs/testing.md).
  defineProject({
    test: {
      name: "web",
      setupFiles: ["./vitest.setup.ts"],
      // As the service's: a busy workstation slows tests past vitest's defaults.
      testTimeout: 30_000,
      hookTimeout: 60_000,
      // Building a jsdom for every file was half the web's test time, so only components get one:
      // a .test.tsx renders, a .test.ts runs in node unless it declares
      // `// @vitest-environment jsdom` for the window, storage or events it uses.
      // Named "web (jsdom)" and "web (node)": a container prefixes its projects with its own name.
      projects: [
        {
          test: {
            name: "jsdom",
            include: ["src/**/*.test.tsx"],
            environment: "jsdom",
            // A worker builds one jsdom and gives each file a fresh VM context over it, so files
            // stay isolated for vi.mock at a third of forks' time. Its threads hold more memory
            // than a fork: the root config's vmMemoryLimit recycles them.
            pool: "vmThreads",
          },
        },
        {
          // A node environment resolves imports as the server does: read workspace packages
          // from their src/ there too (vite.config.ts).
          ssr: { resolve: { conditions: ["the-office-source", ...defaultServerConditions] } },
          test: { name: "node", include: ["src/**/*.test.ts"], environment: "node" },
        },
      ],
    },
  }),
);
