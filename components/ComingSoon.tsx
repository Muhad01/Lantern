import Link from "next/link";
import type { ReactNode } from "react";
import { Lumi } from "@/components/Brand";

/**
 * Placeholder for a route that exists in spec 02's routing table but whose feature lands in a
 * later spec. Honest about what's missing; always offers a way back.
 */
export default function ComingSoon({
  title,
  spec,
  children,
  action = { href: "/home", label: "Go home" },
}: {
  title: string;
  spec: string;
  children: ReactNode;
  action?: { href: string; label: string };
}) {
  return (
    <div className="page">
      <div className="ln-empty coming-soon">
        <Lumi width={64} float />
        <h1 className="h-title">{title}</h1>
        <p>{children}</p>
        <span className="ln-badge ln-badge--neutral">Arrives with spec {spec}</span>
        <Link className="ln-btn ln-btn--secondary" href={action.href}>
          {action.label}
        </Link>
      </div>
    </div>
  );
}
