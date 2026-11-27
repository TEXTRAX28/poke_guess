const shell = "pokeguess:shell-v4";
const basic = ["/", "/assets/battle-ui.js", "/assets/battle.css", "/assets/sprites/bounds.json"];
const staticAsset = url => url.origin === self.location.origin && url.pathname.startsWith("/assets/") && !url.search;

self.addEventListener("install", event => {
  event.waitUntil(caches.open(shell).then(cache => cache.addAll(basic)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys())
      if (key.startsWith("pokeguess:shell-") && key !== shell) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener("message", event => {
  if (event.data?.type !== "warm" || !Array.isArray(event.data.urls)) return;
  const items = new Set(event.data.urls.filter(value => {
    try { return staticAsset(new URL(value)); } catch { return false; }
  }).slice(-160));
  event.waitUntil((async () => {
    const cache = await caches.open(shell);
    await Promise.allSettled([...basic, ...items].map(async url => {
      if (!await cache.match(url)) await cache.add(url);
    }));
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request, url = new URL(request.url);
  const navigation = request.mode === "navigate" && url.origin === self.location.origin && url.pathname === "/";
  if (request.method !== "GET" || (!navigation && !staticAsset(url))) return;
  event.respondWith((async () => {
    const cache = await caches.open(shell);
    const key = navigation ? "/" : request;
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(key, response.clone());
      if (!response.ok && response.status >= 500) return await cache.match(key) || response;
      return response;
    } catch (error) {
      const cached = await cache.match(key);
      if (cached) return cached;
      throw error;
    }
  })());
});
