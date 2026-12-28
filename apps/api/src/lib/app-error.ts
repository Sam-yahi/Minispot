/**
 * An error we expect and want to show to the client, with an HTTP status and a
 * stable machine-readable code. Anything else that is thrown becomes a 500.
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const unauthenticated = () =>
  new AppError(401, "UNAUTHENTICATED", "You need to be logged in.");

export const forbidden = (message = "You are not allowed to do this.") =>
  new AppError(403, "FORBIDDEN", message);

/**
 * Also used for records that exist but belong to another daycare: answering
 * 403 would confirm they exist. 404 reveals nothing.
 */
export const notFound = (what = "Resource") => new AppError(404, "NOT_FOUND", `${what} not found.`);
