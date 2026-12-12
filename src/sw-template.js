/* ODDO SAMPLER service worker. Generated from src/sw-template.js at build time. */
/* eslint-disable no-restricted-globals */

const VERSION = '__VERSION__';
const FILES = __FILES__;
const FONT_CSS = __FONT_CSS__;

const APP_CACHE = `oddo-app-${VERSION}`;
const FONT_CACHE = 'oddo-fonts';
const FONT_HOSTS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

/** Fonts: fetch the stylesheet and the font files it points to. Never blocks install. */
async function cacheFonts() {
  if (!FONT_CSS) return;
  try {
    const cache = await caches.open(FONT_CACHE);
    const res = await fetch(FONT_CSS, { mode: 'cors' });
    if (!res.ok) return;
    await cache.put(FONT_CSS, res.clone());
    const css = await res.text();
    const urls = [...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1]);
    await Promise.all(
      urls.map(async (u) => {
        if (await cache.match(u)) return;
        const f = await fetch(u, { mode: 'cors' });
        if (f.ok) await cache.put(u, f);
      }),
    );
  } catch {
    /* offline or blocked: fonts fall back to system fonts */
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(APP_CACHE);
      await cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
      await cacheFonts();
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('oddo-app-') && key !== APP_CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  const fresh = fetch(request)
    .then((res) => {
      if (res.ok || res.type === 'opaque') cache.put(request, res.clone());
      return res;
    })
    .catch(() => null);
  return hit ?? (await fresh) ?? Response.error();
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (FONT_HOSTS.includes(url.origin)) {
    event.respondWith(staleWhileRevalidate(req, FONT_CACHE));
    return;
  }
  if (url.origin !== self.location.origin) return;

  // the app is one page: any navigation inside the scope gets it, from the cache first
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(APP_CACHE);
        const hit =
          (await cache.match(req, { ignoreSearch: true })) ??
          (await cache.match(new URL('index.html', self.registration.scope).href)) ??
          (await cache.match(self.registration.scope));
        return hit ?? fetch(req);
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const hit = await caches.match(req, { ignoreSearch: true });
      return hit ?? fetch(req);
    })(),
  );
});
