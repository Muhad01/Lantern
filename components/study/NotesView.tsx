"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import Markdown from "@/components/chat/Markdown";
import { api } from "@/lib/client/api";
import { download, useMaterial } from "@/lib/client/study";
import { toast } from "@/lib/client/toast";
import StudyHeader, { StudyState } from "./StudyHeader";

/**
 * `/notes/[id]` (spec 10 §9): saved summaries, study notes and practice questions. Read with
 * citations, edit the Markdown, export MD or PDF, and turn practice questions into a quiz.
 */
export default function NotesView({ id }: { id: string }) {
  const router = useRouter();
  const { data, error, setData } = useMaterial(id, "notes");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  if (!data) return <StudyState error={error} />;
  const fileLinks = Object.fromEntries(data.summary.sourceFiles.map((f) => [f.name, f.id]));

  const save = async () => {
    setBusy("save");
    const r = await api(`/api/materials/${id}`, { method: "PATCH", body: { markdown: draft } });
    setBusy(null);
    if (!r.ok) return toast(r.error, "error");
    setData({ ...data, markdown: draft });
    setEditing(false);
    toast("Saved.");
  };
  const toQuiz = async () => {
    setBusy("quiz");
    const r = await api<{ id: string }>(`/api/materials/${id}/to-quiz`, { method: "POST" });
    setBusy(null);
    if (!r.ok) return toast(r.error, "error");
    router.push(`/quiz/${r.data.id}`);
  };

  return (
    <div className="page st-page notes">
      <StudyHeader summary={data.summary}>
        {data.summary.kind === "practice_questions" && (
          <button type="button" className="ln-btn ln-btn--primary ln-btn--sm" disabled={busy === "quiz"} onClick={() => void toQuiz()}>
            {busy === "quiz" ? "Converting…" : "Convert to quiz"}
          </button>
        )}
        {editing ? (
          <>
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => setEditing(false)}>
              Cancel
            </button>
            <button type="button" className="ln-btn ln-btn--primary ln-btn--sm" disabled={busy === "save"} onClick={() => void save()}>
              Save
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="ln-btn ln-btn--secondary ln-btn--sm"
              onClick={() => {
                setDraft(data.markdown);
                setEditing(true);
              }}
            >
              Edit
            </button>
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => download(`/api/materials/${id}/export?format=md`)}>
              Markdown
            </button>
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => window.print()}>
              PDF
            </button>
          </>
        )}
      </StudyHeader>
      {editing ? (
        <div className="notes__edit">
          <textarea className="ln-input notes__area" value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Notes (Markdown)" spellCheck />
          <div className="ln-card notes__preview" aria-label="Preview">
            <Markdown text={draft} fileLinks={fileLinks} />
          </div>
        </div>
      ) : (
        <article className="ln-card notes__doc">
          <h1 className="print-only h-title">{data.summary.title}</h1>
          <Markdown text={data.markdown} fileLinks={fileLinks} />
        </article>
      )}
    </div>
  );
}
