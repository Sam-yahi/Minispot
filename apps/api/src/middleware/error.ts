import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError, z } from "zod";
import type { ApiErrorBody } from "@minispot/shared";
import { AppError } from "../lib/app-error";
import { isRecordNotFound } from "../lib/prisma-errors";

function send(
  res: Parameters<ErrorRequestHandler>[2],
  status: number,
  error: ApiErrorBody["error"],
) {
  res.status(status).json({ error } satisfies ApiErrorBody);
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  send(res, 404, { code: "NOT_FOUND", message: "Route not found." });
};

/**
 * The single place that turns errors into HTTP responses. Express 5 sends
 * errors thrown in async handlers here automatically.
 * Unknown errors are logged with their stack, but the client only ever gets a
 * generic message (no stack traces, no SQL, no internals).
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    return send(res, err.status, {
      code: err.code,
      message: err.message,
      ...(err.fields && { fields: err.fields }),
    });
  }

  if (err instanceof ZodError) {
    const { fieldErrors } = z.flattenError(err);
    return send(res, 400, {
      code: "VALIDATION_ERROR",
      message: "Some fields are invalid.",
      fields: fieldErrors as Record<string, string[]>,
    });
  }

  // A tenant-scoped update/delete that matched nothing: either it doesn't
  // exist or it belongs to another daycare. Same answer for both.
  if (isRecordNotFound(err)) {
    return send(res, 404, { code: "NOT_FOUND", message: "Resource not found." });
  }

  // Errors raised by express.json() for bad request bodies.
  const type = (err as { type?: string }).type;
  if (type === "entity.parse.failed") {
    return send(res, 400, { code: "INVALID_JSON", message: "The request body is not valid JSON." });
  }
  if (type === "entity.too.large") {
    return send(res, 413, { code: "PAYLOAD_TOO_LARGE", message: "The request body is too large." });
  }

  req.log.error({ err }, "Unhandled error");
  send(res, 500, { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." });
};
