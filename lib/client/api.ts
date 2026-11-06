"use client";

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string; retryAfter?: number };

/** fetch wrapper for our JSON API. Never throws; network failures become a friendly error. */
export async function api<T = unknown>(
  path: string,
  init?: { method?: string; body?: unknown },
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      method: init?.method ?? (init?.body ? "POST" : "GET"),
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
      body: init?.body ? JSON.stringify(init.body) : undefined,
      credentials: "same-origin",
      cache: "no-store",
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: data?.error || "Something went wrong. Please try again.",
        retryAfter: data?.retryAfter,
      };
    }
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, status: 0, error: "Can't reach Lantern. Check your connection and try again." };
  }
}
