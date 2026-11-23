"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { Lumi } from "@/components/Brand";
import CourseCover from "@/components/courses/CourseCover";
import { api } from "@/lib/client/api";
import { CATEGORIES, LEVEL_LABEL, type TemplateCard } from "@/lib/shared/courses";

const COURSES_REPO = (process.env.NEXT_PUBLIC_COURSES_REPO_URL || "").replace(/\/+$/, "");

/** `/marketplace` (spec 11): course templates shipped with Lantern, plus community ones. */
export default function MarketplaceScreen() {
  const [items, setItems] = useState<TemplateCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"official" | "community">("official");
  const [cat, setCat] = useState<string>("All");
  const [q, setQ] = useState("");

  useEffect(() => {
    let alive = true;
    void api<{ templates: TemplateCard[] }>("/api/marketplace").then((r) => {
      if (!alive) return;
      if (r.ok) setItems(r.data.templates);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, []);

  const inTab = (items ?? []).filter((t) => (tab === "official" ? t.official : !t.official));
  const s = q.trim().toLowerCase();
  const shown = inTab.filter(
    (t) =>
      (cat === "All" || t.category === cat) &&
      (!s || [t.title, t.description, t.category, t.publisher].some((x) => x.toLowerCase().includes(s))),
  );
  const featured = inTab.filter((t) => t.featured).slice(0, 7);
  const showPick = tab === "official" && !s && cat === "All" && featured.length > 0;

  return (
    <div className="page mk">
      <section className="mk__hero">
        <h1 className="h-display mk__title">Find a course that fits how you learn.</h1>
        <p className="ln-muted">Free course templates. Add one and Lumi prepares each lesson with your own AI provider.</p>
        <div className="mk__controls">
          <div className="ln-seg" role="tablist" aria-label="Source">
            <button role="tab" aria-selected={tab === "official"} onClick={() => setTab("official")}>
              Official
            </button>
            <button role="tab" aria-selected={tab === "community"} onClick={() => setTab("community")}>
              Community
            </button>
          </div>
          <label className="search mk__search">
            <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <span className="sr-only">Search courses</span>
            <input placeholder="Search courses" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>
      </section>

      {error && <div className="ln-banner ln-banner--danger">{error}</div>}
      {!items && !error && (
        <div className="mk__grid" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="ln-skel" style={{ height: 300, borderRadius: 14 }} />
          ))}
        </div>
      )}

      {showPick && (
        <section className="mk__pick" aria-label="Editor's Pick">
          <h2 className="h-sec">Editor&apos;s Pick</h2>
          <div className="mk__bento">
            {featured.map((t, i) => (
              <Link key={t.id} href={`/marketplace/${t.id}`} className={`mk-bento${i === 0 ? " mk-bento--big" : ""}`}>
                <CourseCover cover={t.cover} className="mk-bento__cover" />
                <span className="mk-bento__body">
                  <span className="ln-row" style={{ gap: 6 }}>
                    <span className="ln-badge ln-badge--neutral">{LEVEL_LABEL[t.level]}</span>
                    <span className="ln-badge ln-badge--neutral">{t.lessonCount} lessons</span>
                  </span>
                  <b className="mk-bento__title">{t.title}</b>
                  <span className="mk-bento__desc">{t.description}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {items && (
        <>
          <div className="mk__chips" role="toolbar" aria-label="Categories">
            {["All", ...CATEGORIES].map((c) => (
              <button key={c} type="button" className={`ln-chip${cat === c ? " ln-chip--selected" : ""}`} aria-pressed={cat === c} onClick={() => setCat(c)}>
                {c}
              </button>
            ))}
          </div>
          {shown.length ? (
            <div className="mk__grid">
              {shown.map((t) => (
                <TemplateTile key={t.id} t={t} />
              ))}
            </div>
          ) : tab === "community" && !inTab.length ? (
            <div className="ln-empty">
              <Lumi width={64} float />
              <h4>No community courses yet</h4>
              <p>
                Share yours: open any course and pick <b>Publish to Community</b> from its ⋯ menu. Templates are reviewed as pull
                requests{COURSES_REPO ? " to the community course repo" : ""}.
              </p>
              {COURSES_REPO && (
                <a className="ln-btn ln-btn--secondary" href={COURSES_REPO} target="_blank" rel="noreferrer">
                  Community course repo
                </a>
              )}
            </div>
          ) : (
            <p className="ln-muted">No courses match. Try another category or search.</p>
          )}
        </>
      )}
    </div>
  );
}

export function TemplateTile({ t }: { t: TemplateCard }) {
  return (
    <article className="ln-course mk-tile">
      <Link className="crs-card__link" href={`/marketplace/${t.id}`} aria-label={`Preview ${t.title}`} />
      <CourseCover cover={t.cover} />
      <div className="ln-course__body">
        <div className="ln-course__pub">
          <span className="ln-avatar">{t.publisher[0]}</span> {t.publisher}
          {t.verified && (
            <span style={{ color: "var(--success)" }} aria-label="Verified" title="Verified publisher">
              <Icon name="check" size={12} />
            </span>
          )}
        </div>
        <h3 className="ln-course__title" style={{ margin: 0 }}>
          {t.title}
        </h3>
        <p className="ln-course__desc" style={{ margin: 0 }}>
          {t.description}
        </p>
        <div className="ln-row" style={{ gap: 6, flexWrap: "wrap" }}>
          <span className="ln-badge ln-badge--neutral">{LEVEL_LABEL[t.level]}</span>
          <span className="ln-badge ln-badge--neutral">{t.lessonCount} lessons</span>
        </div>
        <div className="ln-course__meta">
          <span>{t.enrolled ? `${t.enrolled} learner${t.enrolled === 1 ? "" : "s"}` : "Be the first"}</span>
          <span>{t.rating ? `★ ${t.rating} (${t.ratings})` : "Not rated yet"}</span>
        </div>
      </div>
      <div className="ln-course__foot">
        <span className="ln-muted" style={{ fontSize: 12 }}>
          {t.category}
        </span>
        <span className="ln-iconbtn ln-iconbtn--sm" aria-hidden="true">
          <Icon name="arrowRight" size={14} />
        </span>
      </div>
    </article>
  );
}
