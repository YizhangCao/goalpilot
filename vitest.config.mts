import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const serverOnlyStub = fileURLToPath(new URL("./test/server-only-stub.ts", import.meta.url));

const shared = {
  resolve: {
    tsconfigPaths: true,
    alias: { "server-only": serverOnlyStub },
  },
};

export default defineConfig({
  test: {
    projects: [
      {
        ...shared,
        test: {
          name: "unit",
          environment: "node",
          include: ["src/**/*.test.ts"],
          exclude: ["src/**/*.int.test.ts"],
        },
      },
      {
        ...shared,
        test: {
          name: "ui",
          environment: "jsdom",
          include: ["src/**/*.test.tsx"],
          setupFiles: ["test/ui-setup.ts"],
        },
      },
      {
        ...shared,
        test: {
          name: "int",
          environment: "node",
          include: ["src/**/*.int.test.ts"],
          globalSetup: ["test/int-global-setup.ts"],
          setupFiles: ["test/int-setup.ts"],
          // Tests share one database; run files one at a time.
          fileParallelism: false,
        },
      },
      {
        // Claude Code sub-agents and hook scripts, and the CI review workflow.
        test: {
          name: "tooling",
          environment: "node",
          include: [".claude/**/*.test.ts", ".github/**/*.test.ts"],
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/generated/**", "src/**/*.test.{ts,tsx}", "src/app/layout.tsx"],
      thresholds: { lines: 70, branches: 70 },
    },
  },
});
