"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import type { MaterialView } from "@/lib/shared/study";

/** Today in the learner's time zone (plans and the feed are by local day). */
export function localToday(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Loads one material for its editor/player (spec 10). */
export function useMaterial<K extends MaterialView["kind"]>(id: string, kind: K | K[]) {
  type V = Extract<MaterialView, { kind: K }>;
  const [data, setData] = useState<V | null>(null);
  const [error, setError] = useState<string | null>(null);
  const kinds = (Array.isArray(kind) ? kind : [kind]).join();
  const load = useCallback(async () => {
    const r = await api<{ material: MaterialView }>(`/api/materials/${id}?today=${localToday()}`);
    if (!r.ok) return setError(r.error);
    if (!kinds.split(",").includes(r.data.material.kind)) return setError("This link opens a different kind of material.");
    setData(r.data.material as V);
  }, [id, kinds]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  return { data, error, reload: load, setData };
}

/** Starts a file download from an API URL. */
export function download(href: string) {
  const a = document.createElement("a");
  a.href = href;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
}
