import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const serverOnlyStub = fileURLToPath(new URL("./test/server-only-stub.ts", import.meta.url));

const shared = {
  resolve: {
    tsconfigPaths: true,
    alias: { "server-only": serverOnlyStub },
  },
};

// next-auth imports `next/server` without a file extension, which Node's ESM
// resolver rejects; inlining lets Vite resolve it the way Next.js does.
const inlineDeps = { deps: { inline: ["next-auth"] } };

export default defineConfig({
  test: {
    projects: [
      {
        ...shared,
        test: {
          name: "unit",
          environment: "node",
          server: inlineDeps,
          include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
          exclude: ["src/**/*.int.test.ts"],
        },
      },
      {
        ...shared,
        test: {
          name: "ui",
          environment: "jsdom",
          server: inlineDeps,
          include: ["src/**/*.test.tsx"],
          setupFiles: ["test/ui-setup.ts"],
        },
      },
      {
        ...shared,
        test: {
          name: "int",
          environment: "node",
          server: inlineDeps,
          include: ["src/**/*.int.test.ts"],
          globalSetup: ["test/int-global-setup.ts"],
          setupFiles: ["test/int-setup.ts"],
          // Tests share one database; run files one at a time.
          fileParallelism: false,
        },
      },
      {
        // Claude Code sub-agents and their hook scripts, the git hooks, and the
        // CI review workflow.
        test: {
          name: "tooling",
          environment: "node",
          include: [".claude/**/*.test.ts", ".githooks/**/*.test.ts", ".github/**/*.test.ts"],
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
