import type { ApiErrorBody } from "@minispot/shared";

const BASE_URL = import.meta.env.VITE_API_URL ?? "/api";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Every call to the API goes through here.
 * `credentials: "include"` sends the httpOnly session cookie. JavaScript never
 * sees the cookie itself, which is the point.
 */
export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}) {
  const hasBody = options.body !== undefined;
  const response = await fetch(BASE_URL + path, {
    method: options.method ?? "GET",
    credentials: "include",
    headers: hasBody ? { "Content-Type": "application/json" } : undefined,
    body: hasBody ? JSON.stringify(options.body) : undefined,
  });

  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const error = (data as ApiErrorBody | null)?.error;
    throw new ApiError(
      response.status,
      error?.code ?? "NETWORK_ERROR",
      error?.message ?? "Something went wrong. Please try again.",
      error?.fields,
    );
  }
  return data as T;
}
