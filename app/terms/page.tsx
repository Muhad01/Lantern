import type { Metadata } from "next";
import Link from "next/link";
import AuthShell from "@/components/AuthShell";

export const metadata: Metadata = { title: "Terms" };

export default function Page() {
  return (
    <AuthShell>
      <h1 className="h-sec">Terms</h1>
      <p className="ln-muted">
        Lantern is free, open-source software. The full terms for this instance haven&apos;t been written yet.
      </p>
      <Link className="ln-link" href="/signin">
        Back to sign in
      </Link>
    </AuthShell>
  );
}
