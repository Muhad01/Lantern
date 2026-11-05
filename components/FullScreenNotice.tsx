import Link from "next/link";
import type { ReactNode } from "react";
import AuthShell from "@/components/AuthShell";
import { Lumi } from "@/components/Brand";

/** Centered card for full-screen routes without the app shell (sessions, public links). */
export default function FullScreenNotice({
  title,
  children,
  badge,
  action = { href: "/home", label: "Go home" },
}: {
  title: string;
  children: ReactNode;
  badge?: string;
  action?: { href: string; label: string };
}) {
  return (
    <AuthShell>
      <Lumi width={56} float />
      <h1 className="h-sec">{title}</h1>
      <p className="ln-muted">{children}</p>
      {badge && <span className="ln-badge ln-badge--neutral">{badge}</span>}
      <Link className="ln-btn ln-btn--primary ln-btn--block" href={action.href}>
        {action.label}
      </Link>
    </AuthShell>
  );
}
