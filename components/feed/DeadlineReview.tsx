"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { toast } from "@/lib/client/toast";
import { DEADLINE_KINDS, type Deadline, type DeadlineKind } from "@/lib/shared/feed";
import type { FileSummary } from "@/lib/shared/me";

type Row = Deadline & { selected: boolean; dirty: Partial<Record<"title" | "kind" | "dueAt" | "course", true>> };

const pad = (n: number) => String(n).padStart(2, "0");
/** Value for a date or datetime-local input. */
function inputValue(d: Deadline) {
  if (d.allDay) return d.dueAt.slice(0, 10);
  const t = new Date(d.dueAt);
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}T${pad(t.getHours())}:${pad(t.getMinutes())}`;
}
/** Back to what the API takes: "YYYY-MM-DD" or an ISO instant. */
const fromInput = (v: string, allDay: boolean) => (allDay ? v : new Date(v).toISOString());

function SourceLink({ d }: { d: Deadline }) {
  if (!d.ref) return <span className="ln-muted">{d.source === "manual" ? "Added by you" : "—"}</span>;
  if ("url" in d.ref)
    return (
      <a className="ln-link" href={d.ref.url} target="_blank" rel="noopener noreferrer">
        Canvas ↗
      </a>
    );
  return (
    <Link className="ln-link" href={`/files/${d.ref.fileId}${d.ref.page ? `?page=${d.ref.page}` : ""}`}>
      {d.ref.fileName}
      {d.ref.page ? ` · p.${d.ref.page}` : ""}
    </Link>
  );
}

/** Spec 12 `/feed/deadlines/review`: confirm, edit or reject the dates found in syllabi and Canvas. */
export default function DeadlineReview() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [upcoming, setUpcoming] = useState<Deadline[]>([]);
  const [files, setFiles] = useState<FileSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    const [review, confirmed, fl] = await Promise.all([
      api<{ deadlines: Deadline[] }>("/api/deadlines?scope=review"),
      api<{ deadlines: Deadline[] }>("/api/deadlines?scope=upcoming"),
      api<{ files: FileSummary[] }>("/api/files"),
    ]);
    if (review.ok) setRows(review.data.deadlines.map((d) => ({ ...d, selected: true, dirty: {} })));
    else toast(review.error, "error");
    if (confirmed.ok) setUpcoming(confirmed.data.deadlines);
    if (fl.ok) setFiles(fl.data.files.filter((f) => f.status !== "failed" && ["pdf", "docx", "pptx", "text", "image"].includes(f.kind)));
  }, []);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const edit = (id: string, patch: Partial<Row>, field?: keyof Row["dirty"]) =>
    setRows((rs) => rs && rs.map((r) => (r.id === id ? { ...r, ...patch, dirty: field ? { ...r.dirty, [field]: true } : r.dirty } : r)));

  const submit = async (action: "confirm" | "reject", which: Row[]) => {
    if (!which.length) return toast("Select at least one row.", "info");
    setBusy(true);
    const items = which.map((r) => ({
      id: r.id,
      ...(action === "confirm" && r.dirty.title ? { title: r.title } : {}),
      ...(action === "confirm" && r.dirty.kind ? { kind: r.kind } : {}),
      ...(action === "confirm" && r.dirty.course ? { course: r.course } : {}),
      ...(action === "confirm" && r.dirty.dueAt ? { dueAt: r.dueAt, allDay: r.allDay } : {}),
    }));
    const r = await api<{ changed: number }>("/api/deadlines", { method: "PATCH", body: { action, items } });
    setBusy(false);
    if (!r.ok) return toast(r.error, "error");
    toast(action === "confirm" ? `${which.length} date${which.length === 1 ? "" : "s"} added to your feed` : "Rejected");
    void load();
  };

  const scan = async (fileId: string) => {
    const r = await api<{ queued: boolean; added: number }>("/api/deadlines/scan", { method: "POST", body: { fileId } });
    if (!r.ok) return toast(r.error, "error");
    if (r.data.queued) toast("That file is still processing. Its dates will appear here when it's ready.", "info");
    else toast(r.data.added ? `Found ${r.data.added} new date${r.data.added === 1 ? "" : "s"}` : "No new dates found in that file.", "info");
    void load();
  };

  const add = async (form: HTMLFormElement) => {
    const f = new FormData(form);
    const date = String(f.get("date") ?? "");
    const time = String(f.get("time") ?? "");
    if (!date) return toast("Pick a date.", "error");
    const allDay = !time;
    const r = await api("/api/deadlines", {
      method: "POST",
      body: {
        title: String(f.get("title") ?? ""),
        kind: String(f.get("kind") ?? "assignment"),
        dueAt: allDay ? date : new Date(`${date}T${time}`).toISOString(),
        allDay,
        course: String(f.get("course") ?? "") || null,
      },
    });
    if (!r.ok) return toast(r.error, "error");
    form.reset();
    setAdding(false);
    toast("Added to your feed");
    void load();
  };

  const remove = async (d: Deadline) => {
    const r = await api("/api/deadlines", { method: "PATCH", body: { action: "reject", items: [{ id: d.id }] } });
    if (!r.ok) return toast(r.error, "error");
    setUpcoming((u) => u.filter((x) => x.id !== d.id));
  };

  const selected = rows?.filter((r) => r.selected) ?? [];
  const uncertain = rows?.filter((r) => r.uncertain).length ?? 0;

  return (
    <div className="page feed-review-page">
      <Link className="ln-link" href="/feed" style={{ fontSize: 13 }}>
        ← Learning Feed
      </Link>
      <h1 className="h-title">Review deadlines</h1>
      <p className="ln-muted" style={{ marginTop: 0 }}>
        Dates found in your syllabi and Canvas. Check them, fix anything that&apos;s off, then confirm. Only confirmed dates
        go on your plan.
        {uncertain > 0 && (
          <>
            {" "}
            <span className="dl-amber-key">Amber</span> rows are dates Lumi wasn&apos;t sure about.
          </>
        )}
      </p>

      {!rows ? (
        <div className="ln-skel" style={{ height: 160 }} />
      ) : rows.length === 0 ? (
        <div className="ln-card">
          <p style={{ margin: 0 }}>Nothing waiting for review.</p>
        </div>
      ) : (
        <>
          <div className="dl-actions">
            <button type="button" className="ln-btn ln-btn--primary ln-btn--sm" disabled={busy} onClick={() => void submit("confirm", rows)}>
              Confirm all
            </button>
            <button type="button" className="ln-btn ln-btn--secondary ln-btn--sm" disabled={busy || !selected.length} onClick={() => void submit("confirm", selected)}>
              Confirm selected ({selected.length})
            </button>
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" disabled={busy || !selected.length} onClick={() => void submit("reject", selected)}>
              Reject selected
            </button>
          </div>
          <div className="dl-scroll">
            <table className="tbl dl-table">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      checked={selected.length === rows.length}
                      onChange={(e) => setRows(rows.map((r) => ({ ...r, selected: e.target.checked })))}
                    />
                  </th>
                  <th>Title</th>
                  <th>Type</th>
                  <th>Date / time</th>
                  <th>Course</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={r.uncertain && !r.dirty.dueAt ? "is-uncertain" : undefined}>
                    <td>
                      <input type="checkbox" aria-label={`Select ${r.title}`} checked={r.selected} onChange={(e) => edit(r.id, { selected: e.target.checked })} />
                    </td>
                    <td>
                      <input className="ln-input ln-input--sm" aria-label="Title" value={r.title} maxLength={160} onChange={(e) => edit(r.id, { title: e.target.value }, "title")} />
                    </td>
                    <td>
                      <select className="ln-input ln-input--sm" aria-label="Type" value={r.kind} onChange={(e) => edit(r.id, { kind: e.target.value as DeadlineKind }, "kind")}>
                        {DEADLINE_KINDS.map((k) => (
                          <option key={k.id} value={k.id}>
                            {k.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <span className="dl-when">
                        <input
                          className="ln-input ln-input--sm"
                          aria-label="Date"
                          type={r.allDay ? "date" : "datetime-local"}
                          value={inputValue(r)}
                          onChange={(e) => e.target.value && edit(r.id, { dueAt: r.allDay ? e.target.value : fromInput(e.target.value, false) }, "dueAt")}
                        />
                        {r.uncertain && !r.dirty.dueAt && <span className="ln-badge ln-badge--accent">Check</span>}
                      </span>
                    </td>
                    <td>
                      <input
                        className="ln-input ln-input--sm"
                        aria-label="Course"
                        value={r.course ?? ""}
                        maxLength={80}
                        onChange={(e) => edit(r.id, { course: e.target.value || null }, "course")}
                      />
                    </td>
                    <td>
                      <SourceLink d={r} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="dl-tools">
        {files.length > 0 && (
          <label className="dl-scan">
            <span className="ln-muted">Find dates in a file</span>
            <select
              className="ln-input ln-input--sm"
              value=""
              onChange={(e) => {
                if (e.target.value) void scan(e.target.value);
              }}
            >
              <option value="">Choose a syllabus…</option>
              {files.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="button" className="ln-btn ln-btn--secondary ln-btn--sm" onClick={() => setAdding((a) => !a)}>
          {adding ? "Cancel" : "Add a date"}
        </button>
      </div>
      {adding && (
        <form
          className="ln-card dl-add"
          onSubmit={(e) => {
            e.preventDefault();
            void add(e.currentTarget);
          }}
        >
          <input className="ln-input" name="title" placeholder="e.g. HCI midterm" required maxLength={160} aria-label="Title" />
          <select className="ln-input" name="kind" defaultValue="exam" aria-label="Type">
            {DEADLINE_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
          <input className="ln-input" name="date" type="date" required aria-label="Date" />
          <input className="ln-input" name="time" type="time" aria-label="Time (optional)" />
          <input className="ln-input" name="course" placeholder="Course (optional)" maxLength={80} aria-label="Course" />
          <button type="submit" className="ln-btn ln-btn--primary">
            Add
          </button>
        </form>
      )}

      {upcoming.length > 0 && (
        <section className="dl-upcoming">
          <h2 className="h-sec">On your plan</h2>
          <ul>
            {upcoming.map((d) => (
              <li key={d.id}>
                <span>
                  <b>{d.title}</b>{" "}
                  <span className="ln-muted">
                    · {DEADLINE_KINDS.find((k) => k.id === d.kind)?.label} ·{" "}
                    {new Date(d.dueAt).toLocaleString(undefined, d.allDay ? { dateStyle: "medium", timeZone: "UTC" } : { dateStyle: "medium", timeStyle: "short" })}
                    {d.course ? ` · ${d.course}` : ""}
                  </span>
                </span>
                <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => void remove(d)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
