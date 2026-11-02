"use client";

import { useSyncExternalStore } from "react";
import type { Accessibility, ThemePref } from "@/lib/shared/settings";

const THEME_KEY = "lantern-theme";
const A11Y_KEY = "lantern-a11y";
const media = () => window.matchMedia("(prefers-color-scheme: dark)");

/** The saved choice: light, dark, or follow the system. */
export function getThemePref(): ThemePref {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === "dark" || t === "system" ? t : "light";
  } catch {
    return "light";
  }
}

function applyResolved(pref: ThemePref) {
  const dark = pref === "dark" || (pref === "system" && media().matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

let systemListener: (() => void) | null = null;
function watchSystem(pref: ThemePref) {
  if (systemListener) media().removeEventListener("change", systemListener);
  systemListener = null;
  if (pref === "system") {
    systemListener = () => applyResolved("system");
    media().addEventListener("change", systemListener);
  }
}

const prefListeners = new Set<() => void>();

export function setThemePref(pref: ThemePref) {
  try {
    localStorage.setItem(THEME_KEY, pref);
  } catch {}
  applyResolved(pref);
  watchSystem(pref);
  prefListeners.forEach((l) => l());
}

/** Call once on the client so "System" keeps following OS changes after load. */
export function initThemeWatcher() {
  watchSystem(getThemePref());
}

export function useThemePref(): ThemePref {
  return useSyncExternalStore(
    (l) => {
      prefListeners.add(l);
      return () => prefListeners.delete(l);
    },
    getThemePref,
    () => "light",
  );
}

/** Mirrors accessibility settings onto <html> (and localStorage for the pre-paint script). */
export function applyAccessibility(a: Accessibility) {
  const d = document.documentElement.dataset;
  if (a.reducedMotion) d.motion = "reduce";
  else delete d.motion;
  d.captions = a.captionSize;
  if (a.highContrast) d.contrast = "high";
  else delete d.contrast;
  if (a.dyslexiaFont) d.font = "dyslexia";
  else delete d.font;
  try {
    localStorage.setItem(A11Y_KEY, JSON.stringify(a));
  } catch {}
}
