"use client";

import { useState } from "react";

/** "Copy link" + "Download MP4" on a shared video page (spec 14). */
export default function SharedVideoActions({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="ln-row" style={{ gap: 8 }}>
      <button
        type="button"
        className="ln-btn ln-btn--secondary ln-btn--sm"
        onClick={() =>
          void navigator.clipboard?.writeText(window.location.href).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          })
        }
      >
        {copied ? "Copied" : "Copy link"}
      </button>
      <a className="ln-btn ln-btn--primary ln-btn--sm" href={`/api/v/${token}/file?download=1`} download>
        Download MP4
      </a>
    </div>
  );
}
