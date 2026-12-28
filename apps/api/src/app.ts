import { randomUUID } from "node:crypto";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { env, isProduction } from "./config/env";
import { logger } from "./lib/logger";
import { errorHandler, notFoundHandler } from "./middleware/error";
import { originCheck } from "./middleware/origin-check";
import { loadSession } from "./middleware/session";
import { identityDb } from "./modules/identity/db";
import { identityRouter } from "./modules/identity/routes";
import { schedulingDb } from "./modules/scheduling/db";
import { schedulingRouter } from "./modules/scheduling/routes";

/**
 * Builds the Express app without starting it. Tests import this and send
 * requests to it directly with Supertest; server.ts adds `listen()`.
 * Middleware order matters: each request goes through them top to bottom.
 */
export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  // Behind Render/Fly's load balancer: trust its X-Forwarded-* headers, so
  // req.ip and HTTPS detection are correct.
  if (isProduction) app.set("trust proxy", 1);

  // 1. Logging, with one id per request (also sent back as X-Request-Id).
  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming = req.headers["x-request-id"];
        const id = typeof incoming === "string" && incoming.length <= 64 ? incoming : randomUUID();
        res.setHeader("X-Request-Id", id);
        return id;
      },
    }),
  );

  // 2. Security headers, CORS for the web app, body and cookie parsing.
  app.use(helmet());
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  // 3. Health checks, before sessions (load balancers have no cookie).
  app.get("/health/live", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.get("/health/ready", async (_req, res) => {
    try {
      await Promise.all([identityDb.$queryRaw`SELECT 1`, schedulingDb.$queryRaw`SELECT 1`]);
      res.json({ status: "ok" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });

  // 4. CSRF origin check, then the session from the cookie (sets req.auth).
  app.use(originCheck);
  app.use(loadSession);

  // 5. Feature modules.
  app.use(identityRouter);
  app.use("/scheduling", schedulingRouter);

  // 6. Nothing matched, or something threw.
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
