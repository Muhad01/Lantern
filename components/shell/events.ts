"use client";

/** Shell-level surfaces any component can open (changelog, shortcuts, feedback, drawer). */
export type ShellSurface = "changelog" | "shortcuts" | "feedback" | "drawer";

export function openShell(surface: ShellSurface, detail?: Record<string, unknown>) {
  window.dispatchEvent(new CustomEvent("lantern:open", { detail: { surface, ...detail } }));
}

export function onShellOpen(fn: (surface: ShellSurface, detail: Record<string, unknown>) => void) {
  const handler = (e: Event) => {
    const { surface, ...rest } = (e as CustomEvent).detail as { surface: ShellSurface };
    fn(surface, rest);
  };
  window.addEventListener("lantern:open", handler);
  return () => window.removeEventListener("lantern:open", handler);
}
