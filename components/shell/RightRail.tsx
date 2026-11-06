"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import { api } from "@/lib/client/api";
import { updateMe, useMe } from "@/lib/client/me";
import { openShell } from "./events";

const TIPS: { text: string; href?: string; cta?: string }[] = [
  {
    text: "Drop a lecture PDF and ask for a page-by-page walkthrough.",
    href: "/home?compose=1",
    cta: "Try it",
  },
  {
    text: "Try the whiteboard session on a lecture PDF: Lumi draws while it explains.",
    href: "/whiteboard/tutorial",
    cta: "Open the tutorial",
  },
  { text: "Press ? anywhere to see keyboard shortcuts." },
  { text: "Pin a conversation in the sidebar to keep it at the top of Recent." },
  { text: "Switch to Deep mode in the model chip when you want slower, more careful answers." },
  {
    text: "Add your exam dates and Lantern will plan reviews before them.",
    href: "/feed",
    cta: "Open the feed",
  },
  {
    text: "Bring your own key from any provider, or run fully local with Ollama.",
    href: "/settings/providers",
    cta: "Manage providers",
  },
];

type Update = { version: string; title: string; url: string | null; source: "github" | "changelog" };

/** Local date as YYYY-MM-DD, so "tip of the day" turns over at the user's midnight. */
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Home's right rail (spec 02): dismissible cards; each dismissal is remembered on the profile. */
export default function RightRail() {
  const me = useMe();
  const [update, setUpdate] = useState<Update | null>(null);
  const [day] = useState(today);

  useEffect(() => {
    let alive = true;
    void api<{ update: Update | null }>("/api/updates").then((r) => {
      if (alive && r.ok) setUpdate(r.data.update);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!me) return <aside className="shell-rail" aria-label="Updates" />;
  const dismissed = me.dismissedCards;
  const dayIndex = Math.floor(new Date(day).getTime() / 86_400_000);
  const tip = TIPS[((dayIndex % TIPS.length) + TIPS.length) % TIPS.length];

  const cards: ReactNode[] = [];
  // "Upcoming" joins once the Learning Feed tracks deadlines (spec 12).
  if (dismissed.tip !== day) {
    cards.push(
      <Card
        key="tip"
        label="Tip of the day"
        onDismiss={() => updateMe({ dismissCard: { id: "tip", token: day } })}
      >
        <span>{tip.text}</span>
        {tip.href && (
          <Link href={tip.href} className="ln-link" style={{ alignSelf: "flex-start" }}>
            {tip.cta}
          </Link>
        )}
      </Card>,
    );
  }
  if (update && dismissed.updates !== update.version) {
    cards.push(
      <Card
        key="updates"
        label="Project updates"
        onDismiss={() => updateMe({ dismissCard: { id: "updates", token: update.version } })}
      >
        <b>Lantern {update.version.startsWith("v") ? update.version : `v${update.version}`}</b>
        {update.title && (
          <span className="ln-muted" style={{ fontSize: 13 }}>
            {update.title}
          </span>
        )}
        {update.url ? (
          <a href={update.url} target="_blank" rel="noreferrer">
            Read the release notes →
          </a>
        ) : (
          <button type="button" className="link-button shell-railbtn" onClick={() => openShell("changelog")}>
            Read the changelog →
          </button>
        )}
      </Card>,
    );
  }

  return (
    <aside className="shell-rail" aria-label="Updates">
      {cards}
    </aside>
  );
}

function Card({ label, onDismiss, children }: { label: string; onDismiss: () => void; children: ReactNode }) {
  return (
    <section className="rail-card" aria-label={label}>
      <button
        type="button"
        className="ln-btn ln-btn--ghost ln-btn--sm x"
        aria-label={`Dismiss ${label}`}
        onClick={onDismiss}
      >
        <Icon name="close" size={14} />
      </button>
      <span className="ln-label">{label}</span>
      {children}
    </section>
  );
}
