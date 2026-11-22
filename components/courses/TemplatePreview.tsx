"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { api } from "@/lib/client/api";
import { toast } from "@/lib/client/toast";
import { LESSON_KIND_ICON, LESSON_KIND_LABEL, LEVEL_LABEL, type SyllabusUnit, type TemplateCard } from "@/lib/shared/courses";
import CourseCover from "./CourseCover";

type Data = {
  template: TemplateCard & { units: SyllabusUnit[] };
  reviews: { stars: number; review: string | null; by: string; createdAt: string }[];
  myCourseId: string | null;
};

/** `/marketplace/[id]` (spec 11 course preview): cover, description, syllabus, hours, reviews, Add. */
export default function TemplatePreview() {
  const id = String(useParams().id ?? "");
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openUnits, setOpenUnits] = useState<Set<string>>(new Set());

  useEffect(() => {
    let alive = true;
    void api<Data>(`/api/marketplace/${encodeURIComponent(id)}`).then((r) => {
      if (!alive) return;
      if (r.ok) {
        setData(r.data);
        setOpenUnits(new Set(r.data.template.units.slice(0, 1).map((u) => u.id)));
      } else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [id]);

  if (error)
    return (
      <div className="page">
        <div className="ln-empty">
          <h4>Course not found</h4>
          <p>{error}</p>
          <Link className="ln-btn ln-btn--secondary" href="/marketplace">
            Back to the marketplace
          </Link>
        </div>
      </div>
    );
  if (!data)
    return (
      <div className="page" aria-busy="true">
        <div className="ln-skel" style={{ height: 260, marginTop: 24, borderRadius: 14 }} />
      </div>
    );
  const t = data.template;

  const add = async () => {
    setBusy(true);
    const r = await api<{ id: string; existing: boolean }>(`/api/marketplace/${encodeURIComponent(t.id)}`, { method: "POST" });
    setBusy(false);
    if (!r.ok) return toast(r.error, "error");
    toast(r.data.existing ? "It's already on your shelf." : "Added to your courses.");
    router.push(`/courses/${r.data.id}`);
  };

  return (
    <div className="page mkp">
      <Link className="st-head__back ln-muted" href="/marketplace">
        ← Marketplace
      </Link>
      <header className="mkp__head">
        <CourseCover cover={t.cover} className="mkp__cover" />
        <div className="mkp__meta">
          <div className="ln-course__pub">
            <span className="ln-avatar">{t.publisher[0]}</span> {t.publisher}
            {t.verified && (
              <span style={{ color: "var(--success)" }} title="Verified publisher">
                <Icon name="check" size={12} /> Verified
              </span>
            )}
            {!t.official && <span className="ln-badge ln-badge--neutral">Community</span>}
          </div>
          <h1 className="h-title">{t.title}</h1>
          <p className="mkp__desc">{t.description}</p>
          <div className="ln-row" style={{ gap: 6, flexWrap: "wrap" }}>
            <span className="ln-badge ln-badge--neutral">{LEVEL_LABEL[t.level]}</span>
            <span className="ln-badge ln-badge--neutral">{t.category}</span>
            <span className="ln-badge ln-badge--neutral">{t.units.length} units</span>
            <span className="ln-badge ln-badge--neutral">{t.lessonCount} lessons</span>
            <span className="ln-badge ln-badge--neutral">About {t.hours} hours</span>
          </div>
          <span className="ln-muted mkp__stats">
            {t.rating ? `★ ${t.rating} from ${t.ratings} rating${t.ratings === 1 ? "" : "s"}` : "Not rated yet"} ·{" "}
            {t.enrolled ? `${t.enrolled} learner${t.enrolled === 1 ? "" : "s"} on this server` : "Be the first to take it"}
          </span>
          <div className="ln-row" style={{ gap: 8 }}>
            {data.myCourseId ? (
              <Link className="ln-btn ln-btn--primary" href={`/courses/${data.myCourseId}`}>
                Continue this course
              </Link>
            ) : (
              <button type="button" className="ln-btn ln-btn--primary" disabled={busy} onClick={() => void add()}>
                {busy ? "Adding…" : "Add to my courses"}
              </button>
            )}
          </div>
          <span className="ln-muted mkp__note">Free. Lessons are prepared the first time you open them, with your own AI provider.</span>
        </div>
      </header>

      <section className="mkp__syllabus">
        <h2 className="h-sec">Syllabus</h2>
        {t.units.map((u, i) => {
          const open = openUnits.has(u.id);
          return (
            <div key={u.id} className="mkp__unit">
              <button
                type="button"
                className="mkp__unithead"
                aria-expanded={open}
                onClick={() =>
                  setOpenUnits((s) => {
                    const n = new Set(s);
                    if (n.has(u.id)) n.delete(u.id);
                    else n.add(u.id);
                    return n;
                  })
                }
              >
                <span className="ln-label">Unit {i + 1}</span>
                <b>{u.title}</b>
                <span className="ln-muted">
                  {u.lessons.length} lessons · {u.lessons.reduce((m, l) => m + l.minutes, 0)} min
                </span>
                <span aria-hidden="true">{open ? "▾" : "▸"}</span>
              </button>
              {open && (
                <ol className="mkp__lessons">
                  {u.summary && <p className="ln-muted">{u.summary}</p>}
                  {u.lessons.map((l) => (
                    <li key={l.id}>
                      <span aria-hidden="true">{LESSON_KIND_ICON[l.kind]}</span>
                      <span>
                        <b>{l.title}</b>
                        <span className="ln-muted mkp__lessonmeta">
                          {LESSON_KIND_LABEL[l.kind]} · {l.minutes} min
                          {l.objectives.length ? ` · ${l.objectives.join("; ")}` : ""}
                        </span>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          );
        })}
      </section>

      <section className="mkp__reviews">
        <h2 className="h-sec">Reviews</h2>
        {data.reviews.length ? (
          data.reviews.map((r, i) => (
            <blockquote key={i} className="mkp__review">
              <span className="mkp__stars" aria-label={`${r.stars} of 5 stars`}>
                {"★".repeat(r.stars)}
                <span className="ln-muted">{"★".repeat(5 - r.stars)}</span>
              </span>
              <p>{r.review}</p>
              <cite className="ln-muted">
                {r.by} · {new Date(r.createdAt).toLocaleDateString()}
              </cite>
            </blockquote>
          ))
        ) : (
          <p className="ln-muted">No reviews yet. Learners can rate a course after finishing a unit.</p>
        )}
      </section>
    </div>
  );
}
