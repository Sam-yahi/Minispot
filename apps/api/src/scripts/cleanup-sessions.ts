// Deletes expired sessions: `npm run sessions:cleanup`.
// In Step 8 this becomes a nightly BullMQ job.
import { logger } from "../lib/logger";
import { identityDb } from "../modules/identity/db";
import { cleanupExpiredSessions } from "../modules/identity/services/session.service";

try {
  const count = await cleanupExpiredSessions();
  logger.info({ count }, "Expired sessions deleted");
} finally {
  await identityDb.$disconnect();
}
