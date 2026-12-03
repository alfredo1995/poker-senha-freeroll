// Service Worker for PWA - SENHA FREEROLL POKER
// Supports: offline navigation, static asset caching, Web Push (VAPID), dynamic API routes
const CACHE_NAME = "freeroll-v2";
const STATIC_CACHE = "freeroll-static-v2";
const DYNAMIC_CACHE = "freeroll-dynamic-v2";

// Assets to precache on install
const PRECACHE_URLS = [
  "/",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

// Patterns for cache strategies
const CACHE_STRATEGIES = {
  // Network first for navigation (HTML pages)
  navigate: ["text/html"],
  // Cache first for static assets
  static: ["image/", "font/", "text/css", "application/javascript", "application/json"],
  // Network only for API routes
  api: ["/api/", "/_next/data/"],
};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch((err) => console.warn("Precache failed:", err))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== STATIC_CACHE && key !== DYNAMIC_CACHE)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  
  // Only handle GET requests
  if (request.method !== "GET") return;
  
  const url = new URL(request.url);
  
  // Skip cross-origin requests
  if (url.origin !== self.location.origin) return;
  
  // Skip Next.js hot reload websocket
  if (url.pathname.startsWith("/_next/webpack-hmr")) return;
  
  // API routes: network only (no caching to avoid stale data)
  if (CACHE_STRATEGIES.api.some((pattern) => url.pathname.startsWith(pattern))) {
    event.respondWith(
      fetch(request).catch(() => new Response(JSON.stringify({ error: "Offline" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      }))
    );
    return;
  }
  
  // Navigation requests: network first, fallback to cache
  if (request.mode === "navigate" || request.headers.get("Accept")?.includes("text/html")) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Cache successful responses
          if (response.ok) {
            const copy = response.clone();
            caches.open(DYNAMIC_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match("/")))
    );
    return;
  }
  
  // Static assets: cache first, then network
  if (CACHE_STRATEGIES.static.some((type) => request.headers.get("Accept")?.includes(type) || request.destination === "image" || request.destination === "font" || request.destination === "style" || request.destination === "script")) {
    event.respondWith(
      caches.match(request)
        .then((cached) => {
          if (cached) return cached;
          return fetch(request)
            .then((response) => {
              if (response.ok) {
                const copy = response.clone();
                caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
              }
              return response;
            });
        })
    );
    return;
  }
  
  // Default: network first with cache fallback
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(DYNAMIC_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});

// Web Push (requires VAPID keys on the server)
self.addEventListener("push", (event) => {
  let data = { title: "SENHA FREEROLL POKER", body: "Novo freeroll disponível!" };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch {
    // keep default
  }
  const options = {
    body: data.body,
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    vibrate: [100, 50, 100],
    data: { url: data.url || "/" },
    actions: [
      { action: "open", title: "Abrir" },
      { action: "close", title: "Fechar" },
    ],
    requireInteraction: true,
  };
  event.waitUntil(self.registration.showNotification(data.title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/";
  
  if (event.action === "close") return;
  
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        // Try to focus existing window
        for (const client of clientList) {
          if (client.url.includes(self.location.origin) && "focus" in client) {
            return client.focus();
          }
        }
        // Open new window
        return clients.openWindow(targetUrl);
      })
  );
});

self.addEventListener("notificationclose", (event) => {
  // Analytics: notification dismissed
  console.log("Notification dismissed:", event.notification.tag);
});

// Background sync for offline actions (future enhancement)
self.addEventListener("sync", (event) => {
  if (event.tag === "sync-favorites") {
    event.waitUntil(syncFavorites());
  }
});

async function syncFavorites() {
  // Placeholder for future offline favorites sync
  console.log("Background sync: favorites");
}