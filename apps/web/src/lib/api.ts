import { useSessionStore } from "../store/sessionStore";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Same-origin API access, with a bounded wait and explicit failure states. */
export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const changesData =
    !!init.method &&
    ["POST", "PUT", "PATCH", "DELETE"].includes(init.method.toUpperCase()) &&
    path !== "/access/v1/evaluation";
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (init.signal?.aborted) controller.abort();
  else init.signal?.addEventListener("abort", abort, { once: true });
  const timeout = window.setTimeout(abort, 20_000);
  const headers = new Headers(init.headers);
  const token = useSessionStore.getState().token;
  if (token && !headers.has("authorization")) headers.set("authorization", `Bearer ${token}`);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  try {
    const response = await fetch(`/api${path}`, { ...init, headers, signal: controller.signal });
    const text = await response.text();
    let data: unknown;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      if (response.ok)
        throw new ApiError(
          "The API returned an unreadable response. Check the API connection and proxy configuration.",
          response.status,
        );
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new ApiError(
          "Access denied. Set a valid token in Connection settings; administration requires an admin token.",
          response.status,
        );
      }
      const body = data as { error?: unknown; message?: unknown } | undefined;
      const detail =
        typeof body?.message === "string"
          ? body.message
          : typeof body?.error === "string"
            ? body.error
            : undefined;
      throw new ApiError(
        detail ??
          `The request failed (HTTP ${response.status}). Check the API connection and try again.`,
        response.status,
      );
    }
    if (changesData) {
      useSessionStore.getState().invalidateData(path);
    }
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (init.signal?.aborted) throw new DOMException("Request cancelled", "AbortError");
    if (controller.signal.aborted)
      throw new ApiError(
        changesData
          ? "The request timed out and its outcome is unknown. Refresh the server state before retrying this change."
          : "The API took too long to respond. Check the connection before trying again.",
        0,
      );
    throw new ApiError(
      "Could not reach the API. Check that the server is running and the /api proxy is configured.",
      0,
    );
  } finally {
    window.clearTimeout(timeout);
    init.signal?.removeEventListener("abort", abort);
  }
}

export const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : "Something went wrong. Please try again.";
