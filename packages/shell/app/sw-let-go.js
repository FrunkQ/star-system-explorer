// Served as sw.js while packages/shell/app/keeping.json says keep: false (OF1). Every kept copy of the app takes this in at
// its next look for a newer version, without being asked: it removes the kept files and itself, and answers nothing, so
// the app comes from the site again. Campaigns and packs live elsewhere and stay. Open windows carry on and are not
// reloaded; what they ask for later comes from the site.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith("sse4-app-")) await caches.delete(name);
      await self.registration.unregister();
    })(),
  ),
);
