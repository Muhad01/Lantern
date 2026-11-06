"use client";

import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";
import type { Me } from "@/lib/shared/me";

// One shared copy of GET /api/me for every component on the page.
let me: Me | null = null;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export function setMe(next: Me | null) {
  me = next;
  emit();
}

export function refreshMe() {
  inflight ??= api<Me>("/api/me")
    .then((r) => setMe(r.ok ? r.data : null))
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** PATCH /api/me and update every subscriber with the result. */
export async function updateMe(patch: Record<string, unknown>) {
  const r = await api<Me>("/api/me", { method: "PATCH", body: patch });
  if (r.ok) setMe(r.data);
  return r;
}

export function useMe(): Me | null {
  const value = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => me,
    () => null,
  );
  useEffect(() => {
    if (!me) void refreshMe();
  }, []);
  return value;
}

export function initials(name: string | undefined) {
  if (!name) return "";
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
