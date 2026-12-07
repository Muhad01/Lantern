"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { toast } from "@/lib/client/toast";
import { LEVELS, type Level, type MemoryItem, type MemoryView, type Persona } from "@/lib/shared/memory";
import { Card, Row, SectionHead, Segmented, Toggle } from "./ui";

/** Editable list of short phrases (goals, topics, notes). */
function ListEditor({ label, items, onChange, placeholder }: { label: string; items: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim();
    if (v && !items.some((i) => i.toLowerCase() === v.toLowerCase())) onChange([...items, v]);
    setDraft("");
  };
  return (
    <div className="mem-list">
      <span className="mem-list__label">{label}</span>
      <div className="mem-chips">
        {items.map((it) => (
          <span key={it} className="ln-chip ln-chip--muted mem-chip">
            {it}
            <button type="button" aria-label={`Remove ${it}`} onClick={() => onChange(items.filter((x) => x !== it))}>
              ×
            </button>
          </span>
        ))}
        <input
          className="ln-input ln-input--sm"
          placeholder={placeholder}
          aria-label={`Add to ${label}`}
          value={draft}
          maxLength={160}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          onBlur={add}
        />
      </div>
    </div>
  );
}

function MemoryRow({ item, onSaved, onDeleted }: { item: MemoryItem; onSaved: (m: MemoryItem) => void; onDeleted: () => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(item.content);
  const save = async () => {
    const r = await api<{ item: MemoryItem }>(`/api/memory/${item.id}`, { method: "PATCH", body: { content: text } });
    if (!r.ok) return toast(r.error, "error");
    setEditing(false);
    onSaved(r.data.item);
  };
  const remove = async () => {
    const r = await api(`/api/memory/${item.id}`, { method: "DELETE" });
    if (!r.ok) return toast(r.error, "error");
    onDeleted();
  };
  return (
    <li className="mem-item">
      {editing ? (
        <input className="ln-input" value={text} maxLength={300} autoFocus aria-label="Memory" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => {
            if (e.key === "Enter" && text.trim()) void save();
            if (e.key === "Escape") {
              setEditing(false);
              setText(item.content);
            }
          }}
        />
      ) : (
        <span className="mem-item__text">
          {item.content}
          <span className="ln-muted">
            {" "}
            · {new Date(item.createdAt).toLocaleDateString()}
            {item.sourceConversationId && (
              <>
                {" · "}
                <Link className="ln-link" href={`/c/${item.sourceConversationId}`}>
                  source
                </Link>
              </>
            )}
          </span>
        </span>
      )}
      <span className="mem-item__acts">
        {editing ? (
          <>
            <button type="button" className="ln-btn ln-btn--primary ln-btn--sm" disabled={!text.trim()} onClick={() => void save()}>
              Save
            </button>
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => (setEditing(false), setText(item.content))}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => setEditing(true)}>
              Edit
            </button>
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => void remove()}>
              Delete
            </button>
          </>
        )}
      </span>
    </li>
  );
}

/** Settings › Memory (spec 13): the learner persona (editable), remembered facts, pause and clear. */
export default function MemorySection() {
  const [data, setData] = useState<MemoryView | null>(null);
  const [persona, setPersona] = useState<Persona | null>(null);
  const [dirty, setDirty] = useState(false);
  const [newSubject, setNewSubject] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async () => {
    const r = await api<MemoryView>("/api/memory");
    if (!r.ok) return toast(r.error, "error");
    setData(r.data);
    setPersona(r.data.persona);
    setDirty(false);
  }, []);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  if (!data || !persona) return <SectionHead title="Memory" />;

  const edit = (p: Partial<Persona>) => {
    setPersona({ ...persona, ...p });
    setDirty(true);
  };
  const savePersona = async () => {
    const r = await api<{ persona: Persona }>("/api/memory", { method: "PATCH", body: { persona } });
    if (!r.ok) return toast(r.error, "error");
    setPersona(r.data.persona);
    setDirty(false);
    toast("Profile saved");
  };
  const setPaused = async (paused: boolean) => {
    const r = await api("/api/memory", { method: "PATCH", body: { paused } });
    if (!r.ok) return toast(r.error, "error");
    setData({ ...data, paused });
  };
  const clearAll = async () => {
    const r = await api<{ deleted: number }>("/api/memory", { method: "DELETE" });
    setConfirmClear(false);
    if (!r.ok) return toast(r.error, "error");
    toast("Memory cleared");
    void load();
  };
  const addSubject = () => {
    const s = newSubject.trim();
    if (!s) return;
    edit({ level_by_subject: { ...persona.level_by_subject, [s]: "beginner" } });
    setNewSubject("");
  };

  return (
    <>
      <SectionHead title="Memory">
        What Lumi knows about you, used to personalise lessons. It updates after quizzes and lessons, and you can change
        anything here. Memory is private to your account.
      </SectionHead>

      <Card>
        <Row label="Pause memory" hint="While paused, Lumi doesn't save new facts, update your profile or use what it remembers.">
          <Toggle label="Pause memory" checked={data.paused} onChange={(v) => void setPaused(v)} />
        </Row>
        <Row label="Clear all" hint="Deletes every remembered fact and resets your learner profile.">
          {confirmClear ? (
            <span className="ln-row" style={{ gap: 6 }}>
              <button type="button" className="ln-btn ln-btn--danger ln-btn--sm" onClick={() => void clearAll()}>
                Yes, clear all
              </button>
              <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => setConfirmClear(false)}>
                Cancel
              </button>
            </span>
          ) : (
            <button type="button" className="ln-btn ln-btn--secondary ln-btn--sm" onClick={() => setConfirmClear(true)}>
              Clear all
            </button>
          )}
        </Row>
      </Card>

      <h3 className="set-subhead">Learner profile</h3>
      <Card className="mem-persona">
        <div className="mem-list">
          <span className="mem-list__label">Level by subject</span>
          {Object.entries(persona.level_by_subject).map(([subject, level]) => (
            <div key={subject} className="mem-level">
              <span>{subject}</span>
              <Segmented<Level>
                label={`Level in ${subject}`}
                value={level}
                options={LEVELS.map((l) => ({ id: l, label: l[0].toUpperCase() + l.slice(1) }))}
                onChange={(v) => edit({ level_by_subject: { ...persona.level_by_subject, [subject]: v } })}
              />
              <button
                type="button"
                className="ln-btn ln-btn--ghost ln-btn--sm"
                aria-label={`Remove ${subject}`}
                onClick={() => {
                  const next = { ...persona.level_by_subject };
                  delete next[subject];
                  edit({ level_by_subject: next });
                }}
              >
                ×
              </button>
            </div>
          ))}
          <span className="ln-row" style={{ gap: 6 }}>
            <input
              className="ln-input ln-input--sm"
              placeholder="Add a subject…"
              aria-label="New subject"
              value={newSubject}
              maxLength={60}
              onChange={(e) => setNewSubject(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addSubject()}
            />
            <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" disabled={!newSubject.trim()} onClick={addSubject}>
              Add
            </button>
          </span>
        </div>
        <div className="mem-list">
          <span className="mem-list__label">Pace</span>
          <Segmented<"none" | "slow" | "normal" | "fast">
            label="Pace"
            value={persona.preferences.pace ?? "none"}
            options={[
              { id: "none", label: "Not set" },
              { id: "slow", label: "Slow" },
              { id: "normal", label: "Normal" },
              { id: "fast", label: "Fast" },
            ]}
            onChange={(v) => edit({ preferences: { ...persona.preferences, pace: v === "none" ? null : v } })}
          />
        </div>
        <ListEditor label="Learning style" placeholder="e.g. examples" items={persona.preferences.style} onChange={(style) => edit({ preferences: { ...persona.preferences, style } })} />
        <ListEditor label="Goals" placeholder="e.g. Pass HCI midterm on Nov 12" items={persona.goals} onChange={(goals) => edit({ goals })} />
        <ListEditor label="Weak topics" placeholder="Add a topic" items={persona.weak_topics} onChange={(weak_topics) => edit({ weak_topics })} />
        <ListEditor label="Strong topics" placeholder="Add a topic" items={persona.strong_topics} onChange={(strong_topics) => edit({ strong_topics })} />
        <ListEditor label="Notes" placeholder="e.g. Prefers exam tips at the end" items={persona.notes} onChange={(notes) => edit({ notes })} />
        <div className="ln-row" style={{ justifyContent: "space-between" }}>
          <span className="ln-muted" style={{ fontSize: 13 }}>
            {data.personaUpdatedAt ? `Last updated ${new Date(data.personaUpdatedAt).toLocaleString()}` : "Not updated yet: it fills in after your first quiz or lesson."}
          </span>
          <span className="ln-row" style={{ gap: 6 }}>
            {dirty && (
              <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={() => (setPersona(data.persona), setDirty(false))}>
                Discard
              </button>
            )}
            <button type="button" className="ln-btn ln-btn--primary ln-btn--sm" disabled={!dirty} onClick={() => void savePersona()}>
              Save profile
            </button>
          </span>
        </div>
      </Card>

      <h3 className="set-subhead">Remembered facts</h3>
      <Card>
        {data.items.length ? (
          <ul className="mem-items">
            {data.items.map((m) => (
              <MemoryRow
                key={m.id}
                item={m}
                onSaved={(n) => setData({ ...data, items: data.items.map((x) => (x.id === n.id ? n : x)) })}
                onDeleted={() => setData({ ...data, items: data.items.filter((x) => x.id !== m.id), count: data.count - 1 })}
              />
            ))}
          </ul>
        ) : (
          <p className="ln-muted" style={{ margin: 0 }}>
            Nothing remembered yet. I&apos;ll keep useful facts here as we study. You can edit or delete them anytime.
          </p>
        )}
      </Card>
    </>
  );
}
