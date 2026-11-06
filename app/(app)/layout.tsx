import { Suspense } from "react";
import AppShell from "@/components/shell/AppShell";

/**
 * Every signed-in, non-session page shares the spec 02 shell. The shell reads the current
 * path, which is request-time data on dynamic routes (/c/[id] …), so it streams behind Suspense.
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}

function ShellFallback() {
  return (
    <div className="ln-root shell" aria-busy="true">
      <div className="shell-side">
        <nav className="shell-sidebar ln-sidebar" aria-label="Main" />
      </div>
      <main className="app-main shell-main" />
    </div>
  );
}
