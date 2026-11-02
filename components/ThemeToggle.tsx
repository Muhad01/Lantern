"use client";

import { useSyncExternalStore, type CSSProperties } from "react";
import { setThemePref } from "@/lib/client/theme";

export type Theme = "light" | "dark";
export const THEME_KEY = "lantern-theme";

// The theme lives on <html data-theme>; app/layout.tsx sets it before first paint
// (saved choice, otherwise light).
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}
const getTheme = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
const getServerTheme = (): Theme => "light";

// An explicit Light/Dark pick replaces "System" (Settings › General offers all three).
function applyTheme(next: Theme) {
  setThemePref(next);
}

const Sun = ({ size = 16 }: { size?: number }) => (
  <svg className="ln-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);
const Moon = ({ size = 16 }: { size?: number }) => (
  <svg className="ln-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
  </svg>
);

type Props = {
  /**
   * segmented: "Light | Dark" pill (headers, sign-in, landing page).
   * icon: round icon button that flips the theme (compact headers).
   * toolbar: the icon button inside a floating session toolbar.
   */
  variant?: "segmented" | "icon" | "toolbar";
  style?: CSSProperties;
};

export default function ThemeToggle({ variant = "segmented", style }: Props) {
  const theme = useSyncExternalStore(subscribe, getTheme, getServerTheme);
  const other: Theme = theme === "dark" ? "light" : "dark";
  const flipLabel = `Switch to ${other} mode`;

  if (variant === "segmented") {
    return (
      <div className="ln-seg ln-seg--sm theme-seg" role="group" aria-label="Colour theme" style={style}>
        <button type="button" aria-pressed={theme === "light"} onClick={() => applyTheme("light")}>
          <Sun size={14} />
          Light
        </button>
        <button type="button" aria-pressed={theme === "dark"} onClick={() => applyTheme("dark")}>
          <Moon size={14} />
          Dark
        </button>
      </div>
    );
  }

  const icon = theme === "dark" ? <Sun /> : <Moon />;
  if (variant === "toolbar") {
    return (
      <div className="ln-toolbar" style={style}>
        <button type="button" onClick={() => applyTheme(other)} aria-label={flipLabel} title={flipLabel}>
          {icon}
        </button>
      </div>
    );
  }
  return (
    <button
      type="button"
      className="ln-iconbtn ln-iconbtn--sm"
      onClick={() => applyTheme(other)}
      aria-label={flipLabel}
      title={flipLabel}
      style={style}
    >
      {icon}
    </button>
  );
}
