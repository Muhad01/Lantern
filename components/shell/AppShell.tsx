"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import Sidebar from "./Sidebar";
import AppHeader from "./AppHeader";
import { ChangelogModal, FeedbackModal, ShortcutsModal } from "./ShellModals";
import { onShellOpen } from "./events";
import PrefsSync from "./PrefsSync";
import DeletionBanner from "./DeletionBanner";

/**
 * App shell (spec 02): sidebar (collapsible; a drawer under 1024px), header, main area.
 * Also owns the shell modals and the global keyboard shortcuts.
 */
export default function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [drawer, setDrawer] = useState(false);
  const [modal, setModal] = useState<null | "changelog" | "shortcuts" | "feedback">(null);
  const [feedback, setFeedback] = useState<{
    conversationId: string | null;
    type?: "bug" | "idea" | "other";
  }>({
    conversationId: null,
  });

  useEffect(
    () =>
      onShellOpen((surface, detail) => {
        if (surface === "drawer") return setDrawer(true);
        if (surface === "feedback") {
          setFeedback({
            conversationId: (detail.conversationId as string) ?? null,
            type: detail.type as "bug" | undefined,
          });
        }
        setModal(surface);
      }),
    [],
  );

  // Close the drawer when the route changes.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setDrawer(false);
  }

  const closeModal = useCallback(() => setModal(null), []);

  // Global shortcuts: ? help, N new chat, / focus composer, Ctrl/⌘+K search history.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        router.push("/history?search=1");
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey || modal) return;
      if (e.key === "?") {
        e.preventDefault();
        setModal("shortcuts");
      } else if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        router.push("/home?compose=1");
      } else if (e.key === "/") {
        const composer = document.querySelector<HTMLTextAreaElement>("[data-composer] textarea");
        e.preventDefault();
        if (composer) composer.focus();
        else router.push("/home?compose=1");
      } else if (e.key === "Escape") {
        setDrawer(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [router, modal]);

  return (
    <div className="ln-root shell">
      <div className="shell-drawer-scrim" data-open={drawer || undefined} onClick={() => setDrawer(false)} />
      <div className="shell-side" data-open={drawer || undefined}>
        <Sidebar onNavigate={() => setDrawer(false)} />
      </div>
      <main className="app-main shell-main">
        <AppHeader />
        <DeletionBanner />
        {children}
      </main>
      <PrefsSync />
      <ChangelogModal open={modal === "changelog"} onClose={closeModal} />
      <ShortcutsModal open={modal === "shortcuts"} onClose={closeModal} />
      {modal === "feedback" && (
        <FeedbackModal
          open
          onClose={closeModal}
          conversationId={feedback.conversationId}
          initialType={feedback.type}
        />
      )}
    </div>
  );
}
