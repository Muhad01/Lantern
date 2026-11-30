"use client";

import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";
import type { ProviderModels, SlotOption } from "@/lib/shared/me";
import type { SlotChoice, SlotId } from "@/lib/shared/settings";
import type { ProviderId } from "@/lib/shared/providers";

export type ModelsState = {
  loaded: boolean;
  providers: ProviderModels[];
  selected: { provider: ProviderId; model: string } | null;
  selectedOk: boolean;
  /** What each task slot resolves to right now (spec 03). */
  slots: Partial<Record<SlotId, (SlotChoice & { isDefault: boolean }) | null>>;
  options: Partial<Record<SlotId, SlotOption[]>>;
};

let state: ModelsState = {
  loaded: false,
  providers: [],
  selected: null,
  selectedOk: false,
  slots: {},
  options: {},
};
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function refreshModels() {
  inflight ??= api<Omit<ModelsState, "loaded">>("/api/models")
    .then((r) => {
      state = r.ok ? { loaded: true, ...r.data } : { ...state, loaded: true };
      listeners.forEach((l) => l());
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Live provider/model state behind the header model chip (spec 02). */
export function useModels(): ModelsState {
  const value = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
  useEffect(() => {
    if (!state.loaded) void refreshModels();
  }, []);
  return value;
}
