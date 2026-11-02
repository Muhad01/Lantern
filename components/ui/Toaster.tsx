"use client";

import { Icon } from "@/components/icons";
import { dismissToast, useToasts } from "@/lib/client/toast";

/** Renders toasts bottom-right using the design's ln-toast component. */
export default function Toaster() {
  const toasts = useToasts();
  return (
    <div className="toaster" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`ln-toast ln-toast--${t.kind}`}
          role={t.kind === "error" ? "alert" : "status"}
        >
          <span className="ln-toast__icon">
            <Icon
              name={t.kind === "success" ? "check" : t.kind === "error" ? "close" : "sparkle"}
              size={14}
            />
          </span>
          <span style={{ flex: 1 }}>{t.text}</span>
          <button
            type="button"
            className="ln-btn ln-btn--ghost ln-btn--sm"
            aria-label="Dismiss"
            onClick={() => dismissToast(t.id)}
          >
            <Icon name="close" size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}
