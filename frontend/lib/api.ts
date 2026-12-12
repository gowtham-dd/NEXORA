// Thin client for the FastAPI backend. The token is stored by the sign-in strip on dashboard pages.

export const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

/** Seconds until the stored token expires (from its `exp` claim), or null if unknown. */
export function tokenSecondsLeft(token = getToken()): number | null {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload.exp === "number" ? payload.exp - Date.now() / 1000 : null;
  } catch {
    return null;
  }
}

export function getToken(): string {
  return typeof window === "undefined" ? "" : localStorage.getItem("nexora_token") || "";
}

export const OFFLINE_MESSAGE =
  "Can't reach the NEXORA server. If it was idle it may be waking up (about a minute on free hosting): try again shortly. " +
  "If this keeps happening, the server isn't allowing this website's address (check CORS_ORIGINS on the backend).";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...rest,
      method: rest.method || (json !== undefined ? "POST" : "GET"),
      headers: {
        ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
        ...headers,
      },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    // fetch() only throws when the request never got an HTTP answer
    throw new ApiError(0, OFFLINE_MESSAGE);
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && typeof window !== "undefined" && getToken()) {
    // token expired or revoked: AuthGuard signs out and sends the user to /login
    window.dispatchEvent(new Event("nexora-unauthorized"));
  }
  if (!res.ok) {
    const detail = (data as { detail?: unknown }).detail;
    throw new ApiError(res.status, typeof detail === "string" ? detail : `Request failed (${res.status})`);
  }
  return data as T;
}
