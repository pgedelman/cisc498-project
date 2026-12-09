/** Error carrying the HTTP status of a failed API call (0 = network failure). */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = "ApiError";
  }
}

export function toApiError(
  error: { message: string; code?: string } | null,
  status: number,
  fallback = "Request failed",
): ApiError {
  const message = error?.message || fallback;
  // supabase-js reports network failures as status 0 / "Failed to fetch".
  const isNetwork = status === 0 || /network request failed|failed to fetch|fetch failed/i.test(message);
  return new ApiError(isNetwork ? "Network unavailable" : message, isNetwork ? 0 : status, error?.code);
}

/** What the app says when the phone has no connection. */
export const OFFLINE_MESSAGE = "You're offline or the server can't be reached.";

/**
 * A first load that cannot start because the phone is offline: the query is
 * neither loaded nor failed, only waiting for a connection. Screens say so
 * instead of showing a skeleton that never ends; the load resumes by itself.
 */
export function waitingForConnection(query: { isPending: boolean; isPaused: boolean }): boolean {
  return query.isPending && query.isPaused;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return OFFLINE_MESSAGE;
    if (error.status === 429) return "Too many requests. Please wait a moment and try again.";
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return "Something went wrong.";
}
