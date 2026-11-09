"use client";

import { Icon } from "@/components/icons";
import { FILE_KINDS, formatBytes } from "@/lib/shared/composer";
import type { UploadItem } from "@/lib/client/uploads";
import { ProgressRing } from "@/components/ui/ProgressRing";

/**
 * Attached-file chips (spec 04): type tile, truncated name, "PPTX · 1.27 MB", remove ×. While a
 * file is processed (spec 06) the chip shows the stage; a failed file shows the reason + Retry.
 */
export default function FileChips({
  items,
  onRemove,
  onRetry,
}: {
  items: UploadItem[];
  onRemove: (key: string) => void;
  onRetry?: (key: string) => void;
}) {
  if (!items.length) return null;
  return (
    <ul className="cmp-files" aria-label="Attached files">
      {items.map((f) => {
        const kind = f.kind ? FILE_KINDS[f.kind] : null;
        const processing = f.file?.status === "uploaded" || f.file?.status === "processing";
        const failed = f.status === "error" || f.file?.status === "failed";
        const ringValue =
          f.status === "uploading"
            ? f.progress
            : processing
              ? f.file?.progress?.total
                ? f.file.progress.done / f.file.progress.total
                : 0.05
              : null;
        return (
          <li key={f.key} className={`ln-file ${failed ? "ln-file--error" : ""}`}>
            <div className={`ln-file__tile ln-file__tile--${kind?.tile ?? "doc"}`} aria-hidden="true">
              {ringValue !== null ? <ProgressRing value={ringValue} /> : (kind?.label ?? "?").slice(0, 4)}
            </div>
            <div className="ln-file__body">
              <div className="ln-file__name" title={f.name}>
                {f.name}
              </div>
              <div className="ln-file__meta" title={f.file?.error ?? f.error ?? undefined}>
                {f.status === "error"
                  ? f.error
                  : f.status === "uploading"
                    ? `Uploading ${Math.round(f.progress * 100)}%`
                    : f.file?.status === "failed"
                      ? (f.file.error ?? "Processing failed")
                      : processing
                        ? (f.file?.stage ?? "Queued")
                        : `${kind?.label ?? "File"} · ${f.file?.pageCount ? `${f.file.pageCount} pages · ` : ""}${formatBytes(f.size)}${f.fromKb ? " · from your files" : ""}`}
              </div>
            </div>
            {f.file?.status === "failed" && onRetry && (
              <button
                type="button"
                className="ln-btn ln-btn--ghost ln-btn--sm"
                onClick={() => onRetry(f.key)}
              >
                Retry
              </button>
            )}
            <button
              type="button"
              className="ln-btn ln-btn--ghost ln-btn--sm"
              aria-label={`Remove ${f.name}`}
              style={{ padding: "0 6px" }}
              onClick={() => onRemove(f.key)}
            >
              <Icon name="close" size={14} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
