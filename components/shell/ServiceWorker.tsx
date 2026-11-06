"use client";

import { useEffect } from "react";

/**
 * Registers the PWA service worker (public/sw.js). In development it runs as /sw.js?dev=1:
 * web push only (spec 12), no offline caching.
 */
export default function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const url = process.env.NODE_ENV === "production" ? "/sw.js" : "/sw.js?dev=1";
    navigator.serviceWorker.register(url, { scope: "/" }).catch((err) => {
      console.warn("[sw] registration failed", err);
    });
  }, []);
  return null;
}
