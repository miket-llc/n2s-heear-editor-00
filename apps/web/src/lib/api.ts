const BASE_URL = "/api";

/**
 * Thrown by apiFetch when the API returns 401. The 401 interceptor (set
 * via setOnUnauthorized from App.tsx) fires before the throw so callers
 * can rely on the redirect having already started.
 */
export class UnauthorizedError extends Error {
  constructor(message = "Unauthorized") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

/**
 * Thrown when the API returns a non-401 error response. Includes the HTTP
 * status so callers can branch on it (e.g. show an inline 409 conflict
 * notice). Body parsing is best-effort; .body is null if the response
 * was empty or not JSON.
 */
export class ApiError extends Error {
  status: number;
  body: unknown;
  constructor(status: number, statusText: string, body: unknown) {
    super(`API error: ${String(status)} ${statusText}`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

// 401 handler registry. App.tsx calls setOnUnauthorized once at boot with
// a closure that does queryClient.clear() + navigate("/login"). Module-
// level state because apiFetch is called from non-React code paths and
// can't reach React Router or QueryClient via hooks.
type OnUnauthorized = () => void;
let onUnauthorized: OnUnauthorized | null = null;

export function setOnUnauthorized(fn: OnUnauthorized | null): void {
  onUnauthorized = fn;
}

export async function apiFetch<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    // R-02: send the secure-session cookie on every API call. Without this
    // the cookie story breaks the moment the build runs against a separate
    // API host (today's Vite proxy hides the bug because everything is
    // same-origin).
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

  if (res.status === 401) {
    // Fire the registered handler before throwing so the redirect happens
    // even if the caller swallows the error (TanStack Query will retry
    // and the next call will land on /login).
    onUnauthorized?.();
    throw new UnauthorizedError();
  }

  if (!res.ok) {
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      // ignore — non-JSON error response
    }
    throw new ApiError(res.status, res.statusText, body);
  }

  return res.json() as Promise<T>;
}
