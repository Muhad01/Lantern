import type { Metadata } from "next";
import Link from "next/link";
import AuthShell from "@/components/AuthShell";

export const metadata: Metadata = { title: "Privacy policy" };

export default function Page() {
  return (
    <AuthShell>
      <h1 className="h-sec">Privacy policy</h1>
      <p className="ln-muted">
        Your account, files and keys are stored in this instance&apos;s database. API keys are encrypted and
        never sent back to your browser. The full policy hasn&apos;t been written yet.
      </p>
      <Link className="ln-link" href="/signin">
        Back to sign in
      </Link>
    </AuthShell>
  );
}
