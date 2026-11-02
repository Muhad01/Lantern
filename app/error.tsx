"use client";

import Link from "next/link";
import { useEffect } from "react";
import AuthShell from "@/components/AuthShell";
import { Lumi } from "@/components/Brand";

/** 500 (spec 02): friendly message, Retry, and a link to the system check. */
export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <AuthShell>
      <Lumi width={56} />
      <h1 className="h-sec">Something broke on our side.</h1>
      <p className="ln-muted">
        Try again in a moment. If it keeps happening, the system check can tell you what&apos;s wrong.
        {error.digest && (
          <>
            <br />
            <span className="ln-mono" style={{ fontSize: 12 }}>
              Ref: {error.digest}
            </span>
          </>
        )}
      </p>
      <button type="button" className="ln-btn ln-btn--primary ln-btn--block" onClick={() => retry()}>
        Retry
      </button>
      <Link className="ln-link" href="/toolbox/diagnostics">
        Run system check
      </Link>
    </AuthShell>
  );
}
