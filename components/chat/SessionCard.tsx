import Link from "next/link";
import { Icon } from "@/components/icons";
import type { SessionCardPart } from "@/lib/shared/chat";

/** Result of create_*_session (spec 05): card with Enter Session, plus the floating outline mini-card. */
export default function SessionCard({
  card,
  readOnly = false,
}: {
  card: SessionCardPart;
  readOnly?: boolean;
}) {
  const href = card.kind === "pdf" ? `/pdf-session/${card.activityId}` : `/whiteboard/${card.activityId}`;
  return (
    <div className="ln-session sess-card">
      <div className="ln-session__card">
        <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
          <span className="ln-tile">
            <Icon name={card.kind === "pdf" ? "pdf" : "whiteboard"} size={22} />
          </span>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
            <b className="sess-card__title">{card.title}</b>
            <span className="ln-badge ln-badge--accent" style={{ alignSelf: "flex-start" }}>
              {card.kind === "pdf" ? "PDF session" : "Whiteboard session"}
            </span>
          </div>
        </div>
        <p className="sess-card__desc">{card.description}</p>
        <div className="sess-card__foot">
          <div className="ln-row" style={{ gap: 6 }}>
            {card.tags.map((t) => (
              <span key={t} className="ln-badge ln-badge--neutral">
                {t}
              </span>
            ))}
          </div>
          {!readOnly && (
            <Link className="ln-btn ln-btn--primary ln-btn--sm" href={href}>
              ▶ Enter Session
            </Link>
          )}
        </div>
      </div>
      {card.keypoints.length > 0 && (
        <aside className="ln-outline-mini sess-card__outline" aria-label="Lesson outline">
          <b>Outline</b>
          <ol>
            {card.keypoints.map((k) => (
              <li key={k}>{k}</li>
            ))}
          </ol>
        </aside>
      )}
    </div>
  );
}
