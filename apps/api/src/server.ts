import { createApp } from "./app";
import { env } from "./config/env";
import { logger } from "./lib/logger";
import { identityDb } from "./modules/identity/db";
import { schedulingDb } from "./modules/scheduling/db";

const server = createApp().listen(env.PORT, () => {
  logger.info(`API listening on http://localhost:${env.PORT}`);
});

/**
 * Graceful shutdown. On deploy, the host sends SIGTERM: stop accepting new
 * requests, let the ones in progress finish, close database pools, then exit.
 * If something hangs, force the exit after 10 seconds.
 */
let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "Shutting down");
  setTimeout(() => process.exit(1), 10_000).unref();

  server.close(async () => {
    await Promise.allSettled([identityDb.$disconnect(), schedulingDb.$disconnect()]);
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
