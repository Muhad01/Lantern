"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "@/components/icons";

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** Spec 02 offline banner, shown app-wide while the browser is offline. */
export default function OfflineBanner() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;
  return (
    <div className="ln-banner ln-banner--danger offline-banner" role="status">
      <Icon name="wifiOff" size={16} />
      You&apos;re offline. Flashcards and downloaded notes still work.
    </div>
  );
}
