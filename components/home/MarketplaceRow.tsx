"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { TemplateTile } from "@/components/screens/Marketplace";
import { api } from "@/lib/client/api";
import type { TemplateCard } from "@/lib/shared/courses";

/** "From the marketplace" in Craft Courses mode (spec 04/11): three Editor's Pick templates. */
export default function MarketplaceRow() {
  const [items, setItems] = useState<TemplateCard[] | null>(null);
  useEffect(() => {
    let alive = true;
    void api<{ templates: TemplateCard[] }>("/api/marketplace").then((r) => alive && setItems(r.ok ? r.data.templates : []));
    return () => {
      alive = false;
    };
  }, []);
  const pick = (items ?? []).filter((t) => t.featured).slice(0, 3);
  if (items && !pick.length) return null;
  return (
    <section style={{ width: "100%", display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 className="h-sec">From the marketplace</h2>
        <Link href="/marketplace">View all →</Link>
      </div>
      <div className="grid3">
        {items
          ? pick.map((t) => <TemplateTile key={t.id} t={t} />)
          : [0, 1, 2].map((i) => <div key={i} className="ln-skel" style={{ height: 280, borderRadius: 14 }} />)}
      </div>
    </section>
  );
}
