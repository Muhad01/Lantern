import Link from "next/link";
import { Icon } from "@/components/icons";
import { countLabel, KIND_ICON, OPEN_LABEL } from "@/components/study/kinds";
import type { MaterialCardPart } from "@/lib/shared/chat";
import { MATERIAL_LABEL, materialHref } from "@/lib/shared/study";

/** A study material the agent made (spec 10), opening its editor or player. */
export default function MaterialCard({ card, readOnly = false }: { card: MaterialCardPart; readOnly?: boolean }) {
  const count = countLabel(card.kind, card.count);
  return (
    <div className="ln-session__card mat-card">
      <div className="mat-card__head">
        <span className="ln-tile">
          <Icon name={KIND_ICON[card.kind]} size={22} />
        </span>
        <div className="mat-card__titles">
          <b className="sess-card__title">{card.title}</b>
          <span className="ln-row" style={{ gap: 6 }}>
            <span className="ln-badge ln-badge--accent">{MATERIAL_LABEL[card.kind]}</span>
            {count && <span className="ln-badge ln-badge--neutral">{count}</span>}
          </span>
        </div>
      </div>
      {card.description && <p className="sess-card__desc">{card.description}</p>}
      {!readOnly && (
        <div className="mat-card__foot">
          {card.kind === "flashcards" && (
            <Link className="ln-btn ln-btn--ghost ln-btn--sm" href={`/flashcards/${card.materialId}/edit`}>
              Edit deck
            </Link>
          )}
          <Link className="ln-btn ln-btn--primary ln-btn--sm" href={materialHref(card.kind, card.materialId)}>
            {OPEN_LABEL[card.kind]}
          </Link>
        </div>
      )}
    </div>
  );
}
