"use client";

import { ProgressRing } from "@/components/ui/ProgressRing";
import type { FileSummary } from "@/lib/shared/me";

/** Status chip for a file (spec 06): ready / processing (ring + stage text) / failed (reason). */
export default function FileStatus({ f, onRetry }: { f: FileSummary; onRetry?: () => void }) {
  if (f.status === "ready") return <span className="ln-badge ln-badge--success">Ready</span>;
  if (f.status === "failed") {
    return (
      <span className="kb-status kb-status--failed">
        <span className="ln-badge ln-badge--danger" title={f.error ?? undefined}>
          Failed
        </span>
        <span className="kb-status__text">{f.error ?? "Processing failed."}</span>
        {onRetry && (
          <button type="button" className="link-button ln-link" onClick={onRetry}>
            Retry
          </button>
        )}
      </span>
    );
  }
  const value = f.progress?.total ? f.progress.done / f.progress.total : 0.05;
  return (
    <span className="kb-status" aria-live="polite">
      <ProgressRing value={value} />
      <span className="kb-status__text">
        {f.stage ?? (f.status === "uploaded" ? "Queued" : "Processing")}
      </span>
    </span>
  );
}
