"use client";

import { useSyncExternalStore } from "react";

export type Toast = { id: number; kind: "success" | "error" | "info"; text: string };

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Shows a toast (design's ln-toast) for a few seconds. */
export function toast(text: string, kind: Toast["kind"] = "success", ms = 4000) {
  const t = { id: nextId++, kind, text };
  toasts = [...toasts, t];
  emit();
  setTimeout(() => dismissToast(t.id), ms);
}

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function useToasts() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => toasts,
    () => toasts,
  );
}
