"use client";

import { api } from "./api";

/** Ends the session and forgets pages cached for offline use (they belong to this user). */
export async function signOut() {
  await api("/api/auth/signout", { body: {} });
  try {
    for (const key of await caches.keys()) if (key.startsWith("lantern-pages-")) await caches.delete(key);
  } catch {}
}
