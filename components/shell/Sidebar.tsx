"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { LanternMark } from "@/components/Brand";
import { Icon, type IconName } from "@/components/icons";
import { useDismiss } from "@/components/ui/overlay";
import { activityHref, deleteActivity, updateActivity, useRecentActivities } from "@/lib/client/activities";
import { setPref, usePref } from "@/lib/client/prefs";
import { useMe } from "@/lib/client/me";
import { APP_VERSION, LINKS } from "@/lib/shared/links";
import type { Activity } from "@/lib/shared/me";
import { openShell } from "./events";

// Spec 02 primary nav (+ Knowledge base from the design, spec 06's /files).
const NAV: { href: string; label: string; icon: IconName; match?: string[] }[] = [
  { href: "/home", label: "Home", icon: "home" },
  { href: "/courses", label: "Your Courses", icon: "courses" },
  { href: "/feed", label: "Learning Feed", icon: "feed" },
  { href: "/history", label: "History", icon: "history" },
  { href: "/materials", label: "Materials", icon: "materials" },
  { href: "/marketplace", label: "Marketplace", icon: "marketplace" },
  { href: "/files", label: "Knowledge base", icon: "files" },
];

const TYPE_ICON: Record<Activity["type"], IconName> = { chat: "chat", pdf: "pdf", whiteboard: "whiteboard" };
const TYPE_LABEL: Record<Activity["type"], string> = {
  chat: "Chat",
  pdf: "PDF session",
  whiteboard: "Whiteboard",
};

export default function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const collapsed = usePref("sidebar") === "collapsed";
  const me = useMe();
  const isNew = Boolean(me && me.changelogSeen !== APP_VERSION);

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav className="shell-sidebar ln-sidebar" aria-label="Main" data-collapsed={collapsed || undefined}>
      <div className="shell-sidebar__top">
        <Link className="plain shell-brand" href="/home" onClick={onNavigate} aria-label="Lantern home">
          <LanternMark size={22} />
          <b className="shell-hide-collapsed">Lantern</b>
        </Link>
        <button
          type="button"
          className="ln-btn ln-btn--ghost ln-btn--sm shell-collapse"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-pressed={collapsed}
          onClick={() => setPref("sidebar", collapsed ? "expanded" : "collapsed")}
        >
          <Icon name={collapsed ? "expand" : "collapse"} size={16} />
        </button>
      </div>

      {NAV.map((n) => (
        <Link
          key={n.href}
          className="ln-nav"
          href={n.href}
          aria-current={isActive(n.href) ? "page" : undefined}
          title={collapsed ? n.label : undefined}
          onClick={onNavigate}
        >
          <Icon name={n.icon} />
          <span className="shell-hide-collapsed">{n.label}</span>
        </Link>
      ))}
      <MoreMenu collapsed={collapsed} onNavigate={onNavigate} />

      <div className="shell-hide-collapsed shell-recent">
        <div className="ln-label">Recent</div>
        <RecentActivities onNavigate={onNavigate} />
      </div>

      <div className="side-foot">
        <button type="button" className="link-button shell-whatsnew" onClick={() => openShell("changelog")}>
          <span className="shell-hide-collapsed">What&apos;s new · </span>
          <span className="ln-badge ln-badge--accent">v{APP_VERSION}</span>
          {isNew && <span className="ln-badge ln-badge--new">New</span>}
        </button>
      </div>
    </nav>
  );
}

function MoreMenu({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, root);
  const pathname = usePathname();

  const item = (icon: IconName, label: string, href: string | null, external = false) =>
    href ? (
      <Link
        key={label}
        className="ln-menu__item plain"
        role="menuitem"
        href={href}
        target={external ? "_blank" : undefined}
        rel={external ? "noreferrer" : undefined}
        onClick={() => {
          close();
          onNavigate?.();
        }}
      >
        <Icon name={icon} size={16} /> {label}
      </Link>
    ) : null;

  return (
    <div ref={root} className="shell-more">
      <button
        type="button"
        className="ln-nav shell-more__btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-current={pathname.startsWith("/settings") ? "page" : undefined}
        title={collapsed ? "More options" : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="more" />
        <span className="shell-hide-collapsed">More options</span>
      </button>
      {open && (
        <div className="ln-menu shell-more__menu" role="menu">
          {item("settings", "Settings", "/settings")}
          {item("docs", "Docs", LINKS.docs, true)}
          {item("github", "GitHub", LINKS.repo, true)}
          {item("bug", "Report an issue", LINKS.issues, true)}
          {!LINKS.issues && (
            <button
              type="button"
              className="ln-menu__item"
              role="menuitem"
              onClick={() => {
                close();
                openShell("feedback");
              }}
            >
              <Icon name="bug" size={16} /> Report an issue
            </button>
          )}
          <button
            type="button"
            className="ln-menu__item"
            role="menuitem"
            onClick={() => {
              close();
              openShell("shortcuts");
            }}
          >
            <Icon name="keyboard" size={16} /> Keyboard shortcuts <small>?</small>
          </button>
        </div>
      )}
    </div>
  );
}

function RecentActivities({ onNavigate }: { onNavigate?: () => void }) {
  const { items, error } = useRecentActivities();
  const pathname = usePathname();

  if (items === null) {
    return (
      <div className="shell-recent__skel" aria-busy="true">
        <div className="ln-skel" style={{ height: 14, width: "80%" }} />
        <div className="ln-skel" style={{ height: 14, width: "60%" }} />
        <div className="ln-skel" style={{ height: 14, width: "70%" }} />
      </div>
    );
  }
  if (!items.length) {
    return (
      <p className="shell-recent__empty">
        {error
          ? "Couldn't load your activity."
          : "No activity yet. Start a new chat or session to see your history here."}
      </p>
    );
  }
  return (
    <ul className="shell-recent__list">
      {items.map((a) => (
        <RecentItem key={a.id} activity={a} active={pathname === activityHref(a)} onNavigate={onNavigate} />
      ))}
    </ul>
  );
}

function RecentItem({
  activity: a,
  active,
  onNavigate,
}: {
  activity: Activity;
  active: boolean;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function rename(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const title = String(new FormData(e.currentTarget).get("title") || "").trim();
    setRenaming(false);
    if (title && title !== a.title) await updateActivity(a.id, { title });
  }

  async function remove() {
    setConfirming(false);
    await deleteActivity(a.id);
    if (active) router.push("/home");
  }

  if (renaming) {
    return (
      <li>
        <form onSubmit={rename} className="shell-recent__rename">
          <input
            name="title"
            className="ln-input"
            defaultValue={a.title}
            aria-label="Conversation name"
            maxLength={120}
            autoFocus
            onBlur={(e) => e.currentTarget.form?.requestSubmit()}
            onKeyDown={(e) => e.key === "Escape" && setRenaming(false)}
          />
        </form>
      </li>
    );
  }

  return (
    <li className="shell-recent__item" data-active={active || undefined}>
      <Link
        className="ln-nav shell-recent__link"
        href={activityHref(a)}
        aria-current={active ? "page" : undefined}
        onClick={onNavigate}
        title={`${TYPE_LABEL[a.type]} · ${a.title}`}
      >
        <Icon name={TYPE_ICON[a.type]} size={16} />
        <span className="shell-recent__title">{a.title}</span>
        {a.pinned && (
          <span className="shell-recent__pin" aria-label="Pinned">
            <Icon name="pin" size={12} />
          </span>
        )}
      </Link>
      {confirming ? (
        <span className="shell-recent__confirm">
          <button type="button" className="ln-btn ln-btn--danger ln-btn--sm" onClick={remove}>
            Delete
          </button>
          <button
            type="button"
            className="ln-btn ln-btn--ghost ln-btn--sm"
            onClick={() => setConfirming(false)}
          >
            Keep
          </button>
        </span>
      ) : (
        <span className="shell-recent__actions">
          <button
            type="button"
            aria-label={`Rename ${a.title}`}
            title="Rename"
            onClick={() => setRenaming(true)}
          >
            <Icon name="edit" size={14} />
          </button>
          <button
            type="button"
            aria-label={a.pinned ? `Unpin ${a.title}` : `Pin ${a.title}`}
            aria-pressed={a.pinned}
            title={a.pinned ? "Unpin" : "Pin"}
            onClick={() => updateActivity(a.id, { pinned: !a.pinned })}
          >
            <Icon name="pin" size={14} />
          </button>
          <button
            type="button"
            aria-label={`Delete ${a.title}`}
            title="Delete"
            onClick={() => setConfirming(true)}
          >
            <Icon name="trash" size={14} />
          </button>
        </span>
      )}
    </li>
  );
}
