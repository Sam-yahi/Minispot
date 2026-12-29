import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { defineConfig } from "vitest/config";

// Tests read .env.test. A variable already set in the shell (for example by CI)
// wins over the file.
const fileEnv = parseEnv(readFileSync(new URL("./.env.test", import.meta.url), "utf8"));
const testEnv = Object.fromEntries(
  Object.entries(fileEnv).map(([key, value]) => [key, process.env[key] ?? value]),
);
// Global setup runs in this main process, so it needs the values too.
Object.assign(process.env, testEnv);

export default defineConfig({
  test: {
    // One file at a time: the API tests share one test database.
    fileParallelism: false,
    projects: [
      {
        // Pure functions: no database, no HTTP. Runs in about a second, even
        // without Docker: npx vitest --project unit
        test: { name: "unit", include: ["tests/unit/**/*.test.ts"] },
      },
      {
        test: {
          name: "api",
          env: { ...testEnv, NODE_ENV: "test" },
          include: ["tests/*.test.ts"],
          globalSetup: ["tests/global-setup.ts"],
          setupFiles: ["tests/setup.ts"],
          testTimeout: 20_000,
        },
      },
    ],
  },
});
