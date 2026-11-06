"use client";

import { useSyncExternalStore } from "react";

/**
 * Per-device UI preferences kept on <html data-*> and in localStorage. app/layout.tsx applies
 * them before first paint, so a collapsed sidebar or hidden dot grid never flickers.
 */
export const PREFS = {
  sidebar: { attr: "sidebar", key: "lantern-sidebar", values: ["expanded", "collapsed"] },
  dots: { attr: "dots", key: "lantern-dots", values: ["on", "off"] },
} as const;

type PrefName = keyof typeof PREFS;
type PrefValue<N extends PrefName> = (typeof PREFS)[N]["values"][number];

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true });
  return () => observer.disconnect();
}

export function usePref<N extends PrefName>(name: N): PrefValue<N> {
  const pref = PREFS[name];
  return useSyncExternalStore(
    subscribe,
    () => (document.documentElement.dataset[pref.attr] ?? pref.values[0]) as PrefValue<N>,
    () => pref.values[0] as PrefValue<N>,
  );
}

export function setPref<N extends PrefName>(name: N, value: PrefValue<N>) {
  const pref = PREFS[name];
  document.documentElement.dataset[pref.attr] = value;
  try {
    localStorage.setItem(pref.key, value);
  } catch {}
}
