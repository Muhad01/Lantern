import Link from "next/link";
import type { ReactNode } from "react";
import ThemeToggle from "@/components/ThemeToggle";
import { LanternMark } from "@/components/Brand";

/** Centered single-card layout used by callback, verify and reset screens. */
export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="ln-root auth-shell ln-dots">
      <header className="auth-shell__top">
        <Link className="plain lp-brand" href="/">
          <LanternMark size={24} />
          <b>Lantern</b>
        </Link>
        <ThemeToggle />
      </header>
      <main className="auth-shell__main">
        <div className="ln-card auth-card">{children}</div>
      </main>
    </div>
  );
}
