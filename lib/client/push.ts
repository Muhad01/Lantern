"use client";

import { api } from "./api";

export type PushState = "unsupported" | "denied" | "default" | "granted";

export function pushState(): PushState {
  if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window))
    return "unsupported";
  return Notification.permission;
}

function keyBytes(base64url: string) {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

async function registration() {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (!existing) await navigator.serviceWorker.register(process.env.NODE_ENV === "production" ? "/sw.js" : "/sw.js?dev=1", { scope: "/" });
  return navigator.serviceWorker.ready;
}

/** Asks the browser for permission, subscribes this browser and saves it (spec 12 web push). */
export async function enablePush(): Promise<{ ok: true } | { ok: false; error: string }> {
  if (pushState() === "unsupported") return { ok: false, error: "This browser doesn't support push notifications." };
  const cfg = await api<{ publicKey: string | null }>("/api/push");
  if (!cfg.ok) return cfg;
  if (!cfg.data.publicKey) return { ok: false, error: "Push isn't set up on this server yet (VAPID keys missing)." };
  const permission = await Notification.requestPermission();
  if (permission !== "granted")
    return { ok: false, error: "Notifications are blocked. Allow them for this site in your browser settings." };
  try {
    const reg = await registration();
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(cfg.data.publicKey) }));
    const r = await api("/api/push", { method: "POST", body: sub.toJSON() });
    return r.ok ? { ok: true } : r;
  } catch (err) {
    return { ok: false, error: `Couldn't subscribe this browser: ${err instanceof Error ? err.message : "unknown error"}` };
  }
}

export async function disablePush() {
  if (pushState() === "unsupported") return;
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await api("/api/push", { method: "DELETE", body: { endpoint: sub.endpoint } });
  await sub.unsubscribe().catch(() => {});
}
