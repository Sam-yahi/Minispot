import { pino } from "pino";
import { env } from "../config/env";

// Structured JSON logs (one object per line), ready for any log tool.
// `redact` makes sure secrets and personal data never reach the logs (NFR-13).
export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      "req.headers.cookie",
      'res.headers["set-cookie"]',
      "req.headers.authorization",
      "*.password",
      "*.passwordHash",
      "*.token",
    ],
    censor: "[redacted]",
  },
});
