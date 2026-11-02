import Link from "next/link";
import AuthShell from "@/components/AuthShell";
import LumiEmptyLantern from "@/components/LumiEmptyLantern";

/** 404 (spec 02). */
export default function NotFound() {
  return (
    <AuthShell>
      <LumiEmptyLantern />
      <h1 className="h-sec">This page wandered off.</h1>
      <p className="ln-muted">The link may be old, or the page was moved or deleted.</p>
      <Link className="ln-btn ln-btn--primary ln-btn--block" href="/home">
        Go home
      </Link>
    </AuthShell>
  );
}
