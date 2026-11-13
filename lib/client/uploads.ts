"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import {
  formatBytes,
  kindForName,
  MAX_FILES_PER_MESSAGE,
  MAX_UPLOAD_MB,
  type FileKind,
} from "@/lib/shared/composer";
import type { FileSummary } from "@/lib/shared/me";

export type UploadItem = {
  key: string;
  name: string;
  size: number;
  kind: FileKind | null;
  /** Upload progress, 0–1. */
  progress: number;
  status: "uploading" | "done" | "error";
  error?: string;
  /** The stored file, refreshed while it's being processed (spec 06). */
  file?: FileSummary;
  /** Picked from the knowledge base rather than uploaded here. */
  fromKb?: boolean;
};

let seq = 0;
const isProcessing = (f?: FileSummary) => f?.status === "uploaded" || f?.status === "processing";

/**
 * Composer / knowledge-base uploads (specs 04 + 06): XHR uploads with progress, the size and
 * count limits, remove/abort, and polling of each file's processing status after upload.
 */
export function useUploads() {
  const [items, setItems] = useState<UploadItem[]>([]);
  const xhrs = useRef(new Map<string, XMLHttpRequest>());

  const patch = (key: string, p: Partial<UploadItem>) =>
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...p } : i)));

  const add = useCallback((files: FileList | File[], subjectId?: string | null) => {
    for (const f of Array.from(files)) {
      const key = `u${++seq}`;
      const kind = kindForName(f.name);
      const base: UploadItem = { key, name: f.name, size: f.size, kind, progress: 0, status: "uploading" };
      if (!kind) {
        setItems((l) => [...l, { ...base, status: "error", error: "Unsupported type" }]);
        continue;
      }
      if (f.size > MAX_UPLOAD_MB * 1024 * 1024) {
        setItems((l) => [...l, { ...base, status: "error", error: `Over ${MAX_UPLOAD_MB} MB` }]);
        continue;
      }
      setItems((l) => [...l, base]);
      const xhr = new XMLHttpRequest();
      xhrs.current.set(key, xhr);
      xhr.open("POST", `/api/files${subjectId ? `?subject=${subjectId}` : ""}`);
      xhr.responseType = "json";
      xhr.upload.onprogress = (e) => e.lengthComputable && patch(key, { progress: e.loaded / e.total });
      xhr.onload = () => {
        xhrs.current.delete(key);
        const body = xhr.response as { file?: FileSummary; error?: string } | null;
        if (xhr.status >= 200 && xhr.status < 300 && body?.file)
          patch(key, { status: "done", progress: 1, file: body.file });
        else patch(key, { status: "error", error: body?.error ?? "Upload failed" });
      };
      xhr.onerror = () => {
        xhrs.current.delete(key);
        patch(key, { status: "error", error: "Network error" });
      };
      const form = new FormData();
      form.append("file", f);
      xhr.send(form);
    }
  }, []);

  /** Attach files that already exist in the knowledge base (or were just imported). */
  const attachExisting = useCallback((files: FileSummary[]) => {
    setItems((l) => [
      ...l,
      ...files
        .filter((f) => !l.some((i) => i.file?.id === f.id))
        .map((f) => ({
          key: `k${++seq}`,
          name: f.name,
          size: f.sizeBytes,
          kind: f.kind,
          progress: 1,
          status: "done" as const,
          file: f,
          fromKb: true,
        })),
    ]);
  }, []);

  const remove = useCallback((key: string) => {
    setItems((list) => {
      const item = list.find((i) => i.key === key);
      xhrs.current.get(key)?.abort();
      xhrs.current.delete(key);
      // Fresh uploads that were never sent are cleaned up; knowledge-base files stay.
      if (item?.file && !item.fromKb) void fetch(`/api/files/${item.file.id}`, { method: "DELETE" });
      return list.filter((i) => i.key !== key);
    });
  }, []);

  /** Retry processing for a failed file (spec 06 failed state on composer chips). */
  const retry = useCallback(
    async (key: string) => {
      const item = items.find((i) => i.key === key);
      if (!item?.file) return;
      const r = await api(`/api/files/${item.file.id}/retry`, { body: {} });
      if (r.ok) patch(key, { file: { ...item.file, status: "uploaded", stage: "Queued", error: null } });
    },
    [items],
  );

  const clear = useCallback(() => setItems([]), []);

  // Poll the processing status of attached files until they're ready or failed.
  const pendingIds = items
    .filter((i) => isProcessing(i.file))
    .map((i) => i.file!.id)
    .join(",");
  useEffect(() => {
    if (!pendingIds) return;
    const t = setInterval(async () => {
      const r = await api<{ files: FileSummary[] }>(`/api/files?ids=${pendingIds}`);
      if (!r.ok) return;
      const byId = new Map(r.data.files.map((f) => [f.id, f]));
      setItems((list) =>
        list.map((i) => (i.file && byId.has(i.file.id) ? { ...i, file: byId.get(i.file.id) } : i)),
      );
    }, 2000);
    return () => clearInterval(t);
  }, [pendingIds]);

  useEffect(() => {
    const map = xhrs.current;
    return () => map.forEach((x) => x.abort());
  }, []);

  const uploading = items.filter((i) => i.status === "uploading");
  const usable = items.filter((i) => i.status === "done" && i.file && i.file.status !== "failed");
  return {
    items,
    add,
    attachExisting,
    remove,
    retry,
    clear,
    uploading: uploading.length > 0,
    /** Uploaded but still being processed: sending waits for these (spec 04). */
    processing: items.some((i) => isProcessing(i.file)),
    tooMany: usable.length > MAX_FILES_PER_MESSAGE,
    progress: uploading.length ? uploading.reduce((s, i) => s + i.progress, 0) / uploading.length : 1,
    readyIds: usable.map((i) => i.file!.id),
  };
}

export const describeSize = (n: number) => formatBytes(n);
