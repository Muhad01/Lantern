"use client";

import { useRef, useState, type FormEvent } from "react";
import { initials, setMe, updateMe, useMe } from "@/lib/client/me";
import { setPref, usePref } from "@/lib/client/prefs";
import { setThemePref, useThemePref } from "@/lib/client/theme";
import { toast } from "@/lib/client/toast";
import { LANGUAGES } from "@/lib/shared/languages";
import { EXPLANATION_MODES, type Accessibility, type ThemePref } from "@/lib/shared/settings";
import type { Me } from "@/lib/shared/me";
import { Card, Row, SectionHead, Segmented, Toggle } from "./ui";

/** Settings › General (spec 03 §1). */
export default function GeneralSection() {
  const me = useMe();
  const theme = useThemePref();
  const dots = usePref("dots");
  if (!me) return <div className="ln-skel" style={{ height: 320 }} aria-busy="true" />;

  const save = async (patch: Record<string, unknown>, done = "Saved") => {
    const r = await updateMe(patch);
    if (r.ok) toast(done);
    else toast(r.error, "error");
  };
  const setA11y = (patch: Partial<Accessibility>) => save({ accessibility: patch });

  return (
    <>
      <SectionHead title="General">Your profile, language, appearance and accessibility.</SectionHead>

      <Card>
        <ProfileRows me={me} />
      </Card>

      <Card>
        <Row
          label="Interface language"
          htmlFor="ui-lang"
          hint="English is the default. Other languages are optional."
        >
          <select
            id="ui-lang"
            className="ln-input"
            value={me.language}
            onChange={(e) => save({ language: e.target.value })}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </Row>
        <Row label="Lumi replies in" htmlFor="reply-lang">
          <select
            id="reply-lang"
            className="ln-input"
            value={me.replyLanguage}
            onChange={(e) => save({ replyLanguage: e.target.value })}
          >
            <option value="same">Same as interface</option>
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </Row>
        {me.language !== "en" && (
          <p className="ln-banner ln-banner--warn" style={{ margin: 0 }}>
            The tutor&apos;s voice stays in English. Interface text is still English for now; translations are
            on the way.
          </p>
        )}
      </Card>

      <Card>
        <Row label="Theme">
          <Segmented<ThemePref>
            label="Theme"
            value={theme}
            onChange={setThemePref}
            options={[
              { id: "light", label: "Light" },
              { id: "dark", label: "Dark" },
              { id: "system", label: "System" },
            ]}
          />
        </Row>
        <Row label="Background dot grid" hint="The subtle dots behind the main area.">
          <Toggle
            label="Background dot grid"
            checked={dots !== "off"}
            onChange={(v) => setPref("dots", v ? "on" : "off")}
          />
        </Row>
        <Row
          label="Default explanation mode"
          hint="How Lumi teaches by default. You can change it per conversation in the composer."
          stack
        >
          <div className="set-choices" role="radiogroup" aria-label="Default explanation mode">
            {EXPLANATION_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={me.explanationMode === m.id}
                className="ln-option set-choice"
                onClick={() => save({ explanationMode: m.id })}
              >
                <b>{m.label}</b>
                <span>{m.hint}</span>
              </button>
            ))}
          </div>
        </Row>
      </Card>

      <Card>
        <h3 className="set-subhead">Accessibility</h3>
        <Row label="Reduce motion" hint="Handwriting, highlighter sweeps and animations appear instantly.">
          <Toggle
            label="Reduce motion"
            checked={me.accessibility.reducedMotion}
            onChange={(v) => setA11y({ reducedMotion: v })}
          />
        </Row>
        <Row label="Caption size">
          <Segmented
            label="Caption size"
            value={me.accessibility.captionSize}
            onChange={(v) => setA11y({ captionSize: v })}
            options={[
              { id: "s", label: "S" },
              { id: "m", label: "M" },
              { id: "l", label: "L" },
            ]}
          />
        </Row>
        <p className="ln-captions set-caption-preview" aria-hidden="true">
          Every action you take is one half of a <b>dialogue</b>.
        </p>
        <Row label="High-contrast highlights" hint="Stronger highlighter colours on slides and boards.">
          <Toggle
            label="High-contrast highlights"
            checked={me.accessibility.highContrast}
            onChange={(v) => setA11y({ highContrast: v })}
          />
        </Row>
        <Row
          label="Dyslexia-friendly font"
          hint="Uses Lexend for interface text. Board handwriting stays the same."
        >
          <Toggle
            label="Dyslexia-friendly font"
            checked={me.accessibility.dyslexiaFont}
            onChange={(v) => setA11y({ dyslexiaFont: v })}
          />
        </Row>
      </Card>
    </>
  );
}

function ProfileRows({ me }: { me: Me }) {
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  async function saveName(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fullName = String(new FormData(e.currentTarget).get("fullName") || "").trim();
    if (!fullName || fullName === me.fullName) return;
    const r = await updateMe({ fullName });
    toast(r.ok ? "Name saved" : r.error, r.ok ? "success" : "error");
  }

  async function upload(f: File) {
    setBusy(true);
    const body = new FormData();
    body.set("file", f);
    try {
      const res = await fetch("/api/avatar/upload", { method: "POST", body });
      const data = await res.json();
      if (res.ok) {
        setMe(data);
        toast("Avatar updated");
      } else toast(data.error || "Upload failed", "error");
    } catch {
      toast("Upload failed. Check your connection.", "error");
    }
    setBusy(false);
  }

  return (
    <>
      <Row label="Avatar" hint="PNG, JPEG or WebP, up to 1 MB.">
        <div className="set-avatar">
          <span
            className="ln-avatar set-avatar__img"
            style={me.avatarUrl ? { backgroundImage: `url(${JSON.stringify(me.avatarUrl)})` } : undefined}
          >
            {me.avatarUrl ? "" : initials(me.fullName)}
          </span>
          <input
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            className="ln-btn ln-btn--secondary ln-btn--sm"
            disabled={busy}
            onClick={() => file.current?.click()}
          >
            {busy ? "Uploading…" : "Upload"}
          </button>
          {me.avatarUrl && (
            <button
              type="button"
              className="ln-btn ln-btn--ghost ln-btn--sm"
              onClick={() => updateMe({ removeAvatar: true })}
            >
              Remove
            </button>
          )}
        </div>
      </Row>
      <Row label="Name" htmlFor="full-name">
        <form onSubmit={saveName} className="set-inline-form">
          <input
            id="full-name"
            name="fullName"
            className="ln-input"
            defaultValue={me.fullName}
            maxLength={80}
            required
          />
          <button type="submit" className="ln-btn ln-btn--secondary ln-btn--sm">
            Save
          </button>
        </form>
      </Row>
      {!me.authDisabled && (
        <Row label="Email">
          <span className="ln-muted">{me.email}</span>
        </Row>
      )}
    </>
  );
}
