"use client";

import Link from "next/link";
import { Icon } from "@/components/icons";

/**
 * Spec 03 missing-key behaviour: an inline card when a provider rejects or rate-limits a call,
 * with Switch model and Retry.
 */
export default function ProviderErrorCard({
  kind,
  message,
  onRetry,
}: {
  kind: "auth" | "rate" | "unavailable" | "other" | "missing";
  message: string;
  onRetry?: () => void;
}) {
  const title =
    kind === "missing"
      ? "No AI provider connected"
      : kind === "auth"
        ? "Key rejected"
        : kind === "rate"
          ? "Rate-limited"
          : "Provider error";
  return (
    <div className="provider-error" role="alert">
      <span className="provider-error__icon">
        <Icon name={kind === "rate" ? "history" : "key"} size={16} />
      </span>
      <div className="provider-error__body">
        <b>{title}</b>
        <span>{message}</span>
        <div className="ln-row" style={{ gap: 8 }}>
          {kind === "missing" ? (
            <Link className="ln-btn ln-btn--primary ln-btn--sm" href="/settings/providers">
              Add key
            </Link>
          ) : (
            <Link className="ln-btn ln-btn--secondary ln-btn--sm" href="/settings/models">
              Switch model
            </Link>
          )}
          {onRetry && kind !== "missing" && (
            <button type="button" className="ln-btn ln-btn--primary ln-btn--sm" onClick={onRetry}>
              Retry
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
