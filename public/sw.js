/* Lantern service worker (spec 02 PWA).
 * - Static assets (/_next/static, icons): cache-first.
 * - Flashcards, cheatsheets and notes pages: network-first, kept for offline study.
 * - Other pages: network-only, with /offline as the fallback.
 * Never caches API calls, auth pages or redirected responses.
 * - Web push (spec 12): shows reminders and opens the feed when one is clicked.
 * Registered as /sw.js?dev=1 in development: push only, no caching (it would fight hot reload).
 */
const DEV = new URL(self.location.href).searchParams.has("dev");
const VERSION = "v0.8.0";
const STATIC = `lantern-static-${VERSION}`;
const PAGES = `lantern-pages-${VERSION}`;
const PRECACHE = ["/offline", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];
const OFFLINE_PAGES = /^\/(flashcards|cheatsheet|notes)\//;
const NEVER = /^\/(api|auth|signin|verify|reset|onboarding)(\/|$)/;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      if (DEV) return self.skipWaiting();
      const cache = await caches.open(STATIC);
      await Promise.all(
        PRECACHE.map(async (url) => {
          try {
            const res = await fetch(url, { credentials: "same-origin" });
            if (res.ok && !res.redirected) await cache.put(url, res);
          } catch {}
        }),
      );
      // Flashcards work offline from the first install when the user is signed in.
      try {
        const res = await fetch("/flashcards/demo", { credentials: "same-origin" });
        if (res.ok && !res.redirected) await (await caches.open(PAGES)).put("/flashcards/demo", res);
      } catch {}
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith("lantern-") && key !== STATIC && key !== PAGES) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (DEV || req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || NEVER.test(url.pathname)) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(req));
    return;
  }
  if (req.mode === "navigate") {
    event.respondWith(navigation(req, url));
  }
});

async function cacheFirst(req) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

async function navigation(req, url) {
  const keep = OFFLINE_PAGES.test(url.pathname);
  try {
    const res = await fetch(req);
    if (keep && res.ok && !res.redirected && res.type === "basic") {
      (await caches.open(PAGES)).put(url.pathname, res.clone());
    }
    return res;
  } catch {
    const cached = keep ? await (await caches.open(PAGES)).match(url.pathname) : null;
    return cached || (await caches.match("/offline")) || new Response("You're offline.", { status: 503 });
  }
}

// Sign-out asks us to forget cached pages (they belong to the signed-in user).
self.addEventListener("message", (event) => {
  if (event.data === "clear-user-cache") event.waitUntil(caches.delete(PAGES));
});

// ---------- Web push (spec 12) ----------

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Lantern", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Lantern", {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: data.tag,
      data: { href: data.href || "/feed" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const href = new URL(event.notification.data?.href || "/feed", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = wins.find((w) => new URL(w.url).origin === self.location.origin);
      if (open) {
        await open.focus();
        return open.navigate(href).catch(() => {});
      }
      return self.clients.openWindow(href);
    })(),
  );
});
