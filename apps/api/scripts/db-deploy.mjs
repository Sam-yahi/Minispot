// Applies every service's migrations: `node scripts/db-deploy.mjs <env-file>`.
// Works the same on macOS, Linux and Windows (no shell-specific env syntax).
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const envFile = process.argv[2] ?? ".env";
const fileEnv = existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {};
// Variables already set (for example in CI) win over the file.
const env = { ...fileEnv, ...process.env };

for (const service of ["identity", "scheduling", "notifications"]) {
  console.log(`\n▶ ${service}: prisma migrate deploy (${envFile})`);
  const result = spawnSync(
    "npx",
    ["prisma", "migrate", "deploy", "--config", `prisma.${service}.config.ts`],
    { stdio: "inherit", env, shell: process.platform === "win32" },
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
}
