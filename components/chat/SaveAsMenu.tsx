"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useDismiss } from "@/components/ui/overlay";
import { api } from "@/lib/client/api";
import { toast } from "@/lib/client/toast";

const KINDS = [
  { kind: "summary", label: "Summary" },
  { kind: "notes", label: "Study notes" },
  { kind: "practice_questions", label: "Practice questions" },
] as const;

/** "Save as… Summary / Study notes / Practice questions" on an answer (spec 10 §9). */
export default function SaveAsMenu({ messageId }: { messageId: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), root);

  const save = async (kind: (typeof KINDS)[number]["kind"]) => {
    setBusy(true);
    const r = await api<{ id: string }>("/api/materials/from-message", { body: { messageId, kind } });
    setBusy(false);
    setOpen(false);
    if (!r.ok) return toast(r.error, "error");
    setSaved(r.data.id);
    toast("Saved to your materials.");
  };

  if (saved)
    return (
      <Link className="msg__saved" href={`/notes/${saved}`} title="Open the saved note">
        Saved ✓
      </Link>
    );
  return (
    <div className="msg__saveas" ref={root}>
      <button
        type="button"
        aria-label="Save as"
        title="Save as…"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen((o) => !o)}
      >
        <svg className="ln-icon" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
          <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM17 21v-8H7v8M7 3v5h8" />
        </svg>
      </button>
      {open && (
        <div className="ln-menu msg__saveas-menu" role="menu">
          <span className="ln-label" style={{ padding: "4px 10px" }}>
            Save as…
          </span>
          {KINDS.map((k) => (
            <button key={k.kind} type="button" role="menuitem" className="ln-menu__item" onClick={() => void save(k.kind)}>
              {k.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
