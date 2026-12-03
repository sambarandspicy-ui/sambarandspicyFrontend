const CACHE_NAME = "sambar-spicy-pwa-v3";
const PRECACHE_ASSETS = [
  "/",
  "/billing",
  "/images/icon-192.png",
  "/images/icon-512.png",
  "/images/Sambar&SpicyRestaurantLogo.png",
  "/images/receipt-logo.png"
];
const PRECACHE_PATHS = new Set(PRECACHE_ASSETS);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  // Let browser handle mutations and non-GET requests normally
  if (event.request.method !== "GET") return;

  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }

  // Never intercept cross-origin requests, backend APIs, Next.js/Turbopack assets, or uploads.
  // Letting the browser issue these directly avoids duplicate Service Worker (gear icon) requests
  // in DevTools Network tab so backend API calls remain clean and easy to inspect.
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/_next/") ||
    url.pathname.startsWith("/uploads/")
  ) {
    return;
  }

  // Only handle page navigations and explicitly precached app-shell assets
  const isNavigation = event.request.mode === "navigate";
  if (!isNavigation && !PRECACHE_PATHS.has(url.pathname)) {
    return;
  }

  event.respondWith(
    fetch(event.request).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(event.request);
      if (cached) return cached;
      if (isNavigation) {
        return (await cache.match("/billing")) || (await cache.match("/")) || Response.error();
      }
      return Response.error();
    })
  );
});
