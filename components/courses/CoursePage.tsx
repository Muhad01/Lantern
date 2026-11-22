"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Lumi } from "@/components/Brand";
import { api } from "@/lib/client/api";
import { toast } from "@/lib/client/toast";
import type { CourseView } from "@/lib/shared/courses";
import CoursePlayer from "./CoursePlayer";
import SyllabusEditor from "./SyllabusEditor";

/** `/courses/[id]`: building → syllabus preview (draft) → course player (spec 11). */
export default function CoursePage() {
  const id = String(useParams().id ?? "");
  const [course, setCourse] = useState<CourseView | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ course: CourseView }>(`/api/courses/${id}`);
    if (r.ok) setCourse(r.data.course);
    else setError(r.error);
  }, [id]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  useEffect(() => {
    if (course?.status !== "generating") return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [course?.status, load]);

  if (error)
    return (
      <div className="page">
        <div className="ln-empty">
          <h4>Couldn&apos;t open this course</h4>
          <p>{error}</p>
          <Link className="ln-btn ln-btn--secondary" href="/courses">
            Your courses
          </Link>
        </div>
      </div>
    );
  if (!course)
    return (
      <div className="page" aria-busy="true">
        <div className="ln-skel" style={{ height: 40, width: 320, marginTop: 24 }} />
        <div className="ln-skel" style={{ height: 420, marginTop: 24, borderRadius: 14 }} />
      </div>
    );

  if (course.status === "generating" || course.status === "failed")
    return (
      <div className="page">
        <div className="ln-empty crs-gen" role="status">
          <Lumi width={72} float={course.status === "generating"} />
          <h4>{course.status === "generating" ? `Designing “${course.title}”…` : "The syllabus couldn't be built"}</h4>
          <p>
            {course.status === "generating"
              ? "Lumi is planning the units and lessons around your level, goal and time. This usually takes under a minute. You can leave this page; it keeps going."
              : (course.error ?? "Something went wrong.")}
          </p>
          {course.status === "generating" ? (
            <span className="ln-spin" />
          ) : (
            <button
              type="button"
              className="ln-btn ln-btn--primary"
              onClick={async () => {
                const r = await api(`/api/courses/${id}/regenerate`, { body: {} });
                if (!r.ok) return toast(r.error, "error");
                void load();
              }}
            >
              Try again
            </button>
          )}
          <Link className="ln-link" href="/courses">
            Back to your courses
          </Link>
        </div>
      </div>
    );

  if (course.status === "draft") return <SyllabusEditor course={course} onReload={load} />;
  return <CoursePlayer key={course.id} course={course} onReload={load} />;
}
