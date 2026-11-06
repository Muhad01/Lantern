"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import ThemeToggle from "@/components/ThemeToggle";
import { Icon } from "@/components/icons";
import { useDismiss } from "@/components/ui/overlay";
import { api } from "@/lib/client/api";
import { signOut } from "@/lib/client/signout";
import { initials, updateMe, useMe } from "@/lib/client/me";
import { refreshModels, useModels } from "@/lib/client/models";
import { setPref, usePref } from "@/lib/client/prefs";
import { LANGUAGES } from "@/lib/shared/languages";
import { PROVIDERS } from "@/lib/shared/providers";
import type { InboxItem } from "@/lib/shared/me";
import { openShell } from "./events";

const providerName = (id: string) => PROVIDERS.find((p) => p.id === id)?.name ?? id;

/** Header, top-right of the main area (spec 02). */
export default function AppHeader() {
  return (
    <header className="app-top shell-header">
      <button
        type="button"
        className="ln-iconbtn ln-iconbtn--sm shell-menu-btn"
        aria-label="Open navigation"
        onClick={() => openShell("drawer")}
      >
        <Icon name="menu" size={16} />
      </button>
      <span className="ln-spacer" style={{ flex: 1 }} />
      <ModelChip />
      <InboxBell />
      <ThemeToggle />
      <LanguageButton />
      <button
        type="button"
        className="ln-iconbtn ln-iconbtn--sm"
        aria-label="Send feedback"
        title="Feedback"
        onClick={() => openShell("feedback")}
      >
        <Icon name="feedback" size={16} />
      </button>
      <ProfileMenu />
    </header>
  );
}

function usePopover() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, root);
  return { open, setOpen, close, root };
}

// ---------- Model / key status chip + switcher ----------

function ModelChip() {
  const { loaded, providers, selected, selectedOk } = useModels();
  const me = useMe();
  const { open, setOpen, close, root } = usePopover();

  if (loaded && !selected) {
    return (
      <Link className="ln-modelchip plain" href="/settings/providers" aria-label="Add an API key">
        <span className="ln-dot ln-dot--bad" />
        Add API key
      </Link>
    );
  }

  const label = !loaded ? "Checking keys…" : selected!.model;
  async function choose(provider: string, model: string) {
    await updateMe({ modelSlot: { slot: "main", choice: { provider, model } } });
    await refreshModels();
    close();
  }

  return (
    <div ref={root} className="shell-pop-root">
      <button
        type="button"
        className="ln-modelchip"
        aria-label={`Model: ${label}. Switch model`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span
          className={`ln-dot ${!loaded ? "" : selectedOk ? "ln-dot--ok" : "ln-dot--bad"}`}
          style={!loaded ? { background: "var(--border-strong)" } : undefined}
        />
        <span className="shell-modelchip__name">{label}</span>
        <Icon name="chevronDown" size={14} />
      </button>
      {open && loaded && (
        <div className="ln-menu shell-pop shell-pop--wide" role="dialog" aria-label="Model switcher">
          <div className="shell-pop__section">
            <span className="ln-label">Mode</span>
            <div className="ln-seg ln-seg--sm" role="group" aria-label="Mode">
              {(["fast", "normal", "deep"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={(me?.chatMode ?? "normal") === m}
                  onClick={() => updateMe({ chatMode: m })}
                >
                  {m[0].toUpperCase() + m.slice(1)}
                </button>
              ))}
            </div>
          </div>
          <label className="shell-pop__section">
            <span className="ln-label">Main model</span>
            <select
              className="ln-input"
              value={selected ? `${selected.provider}|${selected.model}` : ""}
              onChange={(e) => {
                const [p, ...rest] = e.target.value.split("|");
                void choose(p, rest.join("|"));
              }}
            >
              {providers
                .filter((p) => p.ok)
                .map((p) => (
                  <optgroup key={p.provider} label={providerName(p.provider)}>
                    {p.models.map((m) => (
                      <option key={m} value={`${p.provider}|${m}`}>
                        {m}
                      </option>
                    ))}
                  </optgroup>
                ))}
            </select>
          </label>
          <div className="shell-pop__section">
            <span className="ln-label">Keys</span>
            {providers.map((p) => (
              <div key={p.provider} className="shell-keyrow">
                <span className={`ln-dot ${p.ok ? "ln-dot--ok" : "ln-dot--bad"}`} />
                <b>{providerName(p.provider)}</b>
                <span className="ln-muted">
                  {p.ok ? `${p.models.length} models` : (p.message ?? "Not working")}
                  {p.source === "server" ? " · server" : ""}
                </span>
              </div>
            ))}
          </div>
          <Link className="ln-link" href="/settings/providers" onClick={close}>
            Manage providers →
          </Link>
        </div>
      )}
    </div>
  );
}

// ---------- Notification bell + inbox ----------

function InboxBell() {
  const { open, setOpen, root } = usePopover();
  const [data, setData] = useState<{ items: InboxItem[]; unread: number } | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ items: InboxItem[]; unread: number }>("/api/notifications");
    if (r.ok) setData(r.data);
  }, []);

  useEffect(() => {
    let alive = true;
    const tick = () => {
      if (alive) void load();
    };
    tick();
    const t = setInterval(tick, 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [load]);

  async function markAll() {
    await api("/api/notifications/read", { body: { all: true } });
    await load();
  }
  async function markOne(id: string) {
    await api("/api/notifications/read", { body: { ids: [id] } });
    await load();
  }

  const unread = data?.unread ?? 0;
  return (
    <div ref={root} className="shell-pop-root">
      <button
        type="button"
        className="ln-iconbtn ln-iconbtn--sm shell-bell"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="bell" size={16} />
        {unread > 0 && <span className="shell-bell__count">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="ln-menu shell-pop shell-pop--wide" role="dialog" aria-label="Notifications">
          <div className="shell-pop__head">
            <b>Inbox</b>
            {unread > 0 && (
              <button type="button" className="ln-btn ln-btn--ghost ln-btn--sm" onClick={markAll}>
                Mark all read
              </button>
            )}
          </div>
          {!data?.items.length ? (
            <p className="ln-muted shell-pop__empty">
              You&apos;re all caught up. Reminders, ready materials and finished videos show up here.
            </p>
          ) : (
            <ul className="shell-inbox">
              {data.items.map((n) => (
                <li key={n.id} data-unread={!n.read || undefined}>
                  <span className={`ln-dot ${n.read ? "" : "ln-dot--accent"}`} aria-hidden="true" />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    {n.href ? (
                      <Link href={n.href} onClick={() => markOne(n.id)}>
                        <b>{n.title}</b>
                      </Link>
                    ) : (
                      <b>{n.title}</b>
                    )}
                    {n.body && <span className="ln-muted">{n.body}</span>}
                  </span>
                  {!n.read && (
                    <button
                      type="button"
                      className="ln-btn ln-btn--ghost ln-btn--sm"
                      onClick={() => markOne(n.id)}
                    >
                      Mark read
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- Language popover ----------

function LanguageButton() {
  const me = useMe();
  const { open, setOpen, root } = usePopover();
  const same = (me?.replyLanguage ?? "same") === "same";

  return (
    <div ref={root} className="shell-pop-root">
      <button
        type="button"
        className="ln-iconbtn ln-iconbtn--sm"
        aria-label="Language"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span style={{ font: "600 12px/1 var(--font-sans)" }}>文A</span>
      </button>
      {open && (
        <div className="ln-menu shell-pop" role="dialog" aria-label="Language">
          <span className="ln-label" style={{ padding: "4px 10px" }}>
            Interface language
          </span>
          <div role="radiogroup" aria-label="Interface language" className="shell-langs">
            {LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                role="radio"
                aria-checked={me?.language === l.code}
                className="ln-menu__item"
                onClick={() => updateMe({ language: l.code })}
              >
                {l.label}
                {me?.language === l.code && (
                  <span style={{ marginLeft: "auto" }}>
                    <Icon name="check" size={14} />
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="shell-pop__toggle">
            <span>Reply language: same as interface</span>
            <button
              type="button"
              className="ln-toggle"
              role="switch"
              aria-checked={same}
              aria-label="Reply language same as interface"
              onClick={() => updateMe({ replyLanguage: same ? "en" : "same" })}
            />
          </div>
          {!same && <p className="ln-muted shell-pop__note">Lumi replies in English.</p>}
        </div>
      )}
    </div>
  );
}

// ---------- Avatar menu ----------

function ProfileMenu() {
  const me = useMe();
  const router = useRouter();
  const dots = usePref("dots");
  const { open, setOpen, close, root } = usePopover();

  async function replayTour() {
    close();
    await updateMe({ tourCompleted: false });
    window.dispatchEvent(new Event("lantern:replay-tour"));
    router.push("/home");
  }

  async function onSignOut() {
    await signOut();
    router.replace("/signin");
    router.refresh();
  }

  const link = (href: string, label: string) => (
    <Link className="ln-menu__item plain" role="menuitem" href={href} onClick={close}>
      {label}
    </Link>
  );

  return (
    <div ref={root} className="shell-pop-root">
      <button
        type="button"
        className="ln-avatar profile-btn"
        aria-label="Profile menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={me?.avatarUrl ? { backgroundImage: `url(${JSON.stringify(me.avatarUrl)})` } : undefined}
      >
        {me?.avatarUrl ? "" : initials(me?.fullName) || "·"}
      </button>
      {open && (
        <div className="ln-menu profile-menu" role="menu">
          {me && (
            <div className="profile-menu__who">
              <b>{me.fullName}</b>
              {!me.authDisabled && <span className="ln-muted">{me.email}</span>}
            </div>
          )}
          {link("/settings", "Settings")}
          {link("/settings/providers", "AI Providers & Keys")}
          {link("/whiteboard/tutorial", "Whiteboard tutorial")}
          <button type="button" className="ln-menu__item" role="menuitem" onClick={replayTour}>
            Replay tour
          </button>
          <div className="profile-menu__row">
            <span>Theme</span>
            <ThemeToggle />
          </div>
          <div className="profile-menu__row">
            <span>Dot grid background</span>
            <button
              type="button"
              className="ln-toggle"
              role="switch"
              aria-checked={dots !== "off"}
              aria-label="Dot grid background"
              onClick={() => setPref("dots", dots === "off" ? "on" : "off")}
            />
          </div>
          {!me?.authDisabled && (
            <button type="button" className="ln-menu__item" role="menuitem" onClick={onSignOut}>
              Sign out
            </button>
          )}
        </div>
      )}
    </div>
  );
}
