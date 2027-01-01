/* App-shell cache for مدار.
   Bump CACHE_NAME (e.g. medar-shell-v2) whenever index.html/manifest/icons change,
   so returning visitors pick up the new version instead of a stale cached copy. */
const CACHE_NAME = 'medar-shell-v220';
const APP_SHELL = [
  './',
  './index.html',
  './vault.js',
  './task-reminders.js',
  './themes.css',
  './ui.css',
  './tailwind.css',
  './skins.css',
  './logo.js',
  './ui-shell.js',
  './ui-today.js',
  './ui-blocks.js',
  './ui-tagger.js',
  './ui-tasks.js',
  './ui-pages.js',
  './ui-projects.js',
  './ui-notes.js',
  './ui-tools.js',
  './ui-system.js',
  './notify.js',
  './ui-security.js',
  './ui-lock.js',
  './ui-tv.js',
  './ui-widget.js',
  './ui-voice.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-192.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
];

/* صندوق رمزدار (vault.js): opens the sealed lines a notification brings, with the key this device
   keeps in IndexedDB. If it can't load, notifications still show — with their «or» text. */
try { importScripts('./vault.js'); } catch (_e) {}

/* Third-party files the page can't start without. Offline, a missing
   supabase-js means window.supabase is undefined and nothing boots at all,
   so these are cached too. Fetched with CORS in install (jsDelivr and Google
   send the headers) because Cache.add refuses the opaque no-cors copy.
   The CORS copy also matters for supabase-js: index.html loads it with an
   integrity hash, and the browser can only check that on a readable response.
   Must be the exact URL index.html uses (pinned version). */
const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/dist/umd/supabase.min.js';
// the interface's icons; its webfonts are cached on first use like Google's
const FONT_AWESOME_CSS = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css';
const VENDOR_HOSTS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => Promise.all([
      // cache:'reload' skips the browser's HTTP cache (Pages serves max-age=600),
      // so a new release never installs the copy from ten minutes ago
      cache.addAll(APP_SHELL.map((u) => new Request(u, { cache: 'reload' }))),
      // best effort — a CDN hiccup must not block installing the app shell
      ...[SUPABASE_JS, FONT_AWESOME_CSS].map((url) => fetch(url, { mode: 'cors' })
        .then((res) => { if (res.ok) return cache.put(url, res); })
        .catch(() => {})),
    ]))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // Only the app shell and the vendor files above. Supabase API calls are left
  // untouched and always go straight to the network — offline data is the
  // page's job (IndexedDB snapshot + outbox), never a stale cached response.
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin && !VENDOR_HOSTS.includes(url.hostname)) return;
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          // opaque (status 0) covers no-cors font/script loads — still worth keeping
          if (res && (res.ok || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      // Instant load from cache when available; cache is refreshed in the
      // background on every visit so the next open picks up new changes.
      return cached || network;
    })
  );
});

/* Push notifications — the morning digest sent by the send-push edge function.
   The payload is JSON { title, body, tag, silent }; a same-tag notification
   replaces yesterday's instead of piling up, and the digest's side notes
   (مادر، مرور هفتگی، پشتیبان) arrive silent so the morning rings once. */
/* Android lays notification text out left-to-right regardless of `dir`, so a
   Persian line with a Latin name in it (تمدید Claude Pro — ۲ روز…) comes out
   scrambled. Wrapping each line in an explicit RTL embedding (RLE … PDF) makes
   the bidi algorithm order it right-to-left on every platform. */
const rtl = (text) => String(text || '').split('\n').map((l) => l ? '\u202B' + l + '\u202C' : l).join('\n');

/* A locked column's text (send-push, `sealed`) arrives as it is on the server. Each {{sealed:N}}
   is filled with it opened by a key on this device, cut like send-push's clip(); a device that
   can't open it shows the neutral `or` instead. The text never goes anywhere else. */
async function openSealed(data) {
  const list = Array.isArray(data.sealed) ? data.sealed : [];
  if (!list.length) return data;
  let keys = [];
  try { keys = self.MadarVault ? await self.MadarVault.deviceKeys() : []; } catch (_e) {}
  const texts = await Promise.all(list.map(async (s) => {
    // a copy of a task's title the server made can be sealed for the row it came from: aad is then a list
    for (const k of keys) for (const aad of [].concat(s.aad)) {
      try {
        const t = await self.MadarVault.open(k, s.v, aad);
        const cut = t.length > s.max ? t.slice(0, s.max - 1) + '…' : t;
        return cut.replace(/[۰-۹]+/g, '\u200F$&'); // like send-push's bidi()
      } catch (_e) {}
    }
    return s.or || '';
  }));
  const fill = (t) => String(t || '').replace(/\{\{sealed:(\d+)\}\}/g, (_m, i) => (texts[+i] != null ? texts[+i] : ''));
  return { ...data, title: fill(data.title), body: fill(data.body) };
}

self.addEventListener('push', (event) => {
  let raw = {};
  try { raw = event.data ? event.data.json() : {}; } catch (_e) { raw = { body: event.data && event.data.text() }; }
  event.waitUntil(openSealed(raw).catch(() => raw).then((data) =>
    self.registration.showNotification(rtl(data.title || 'مدار'), {
      body: rtl(data.body),
      tag: data.tag || 'medar',
      renotify: !data.silent,
      silent: !!data.silent,
      dir: 'rtl',
      lang: 'fa',
      icon: './icon-192.png',
      badge: './icon-192.png',
      // a task reminder's own time: the Android app knows by it that it has already rung for this one
      ...(data.at ? { timestamp: data.at } : {}),
      data: { view: data.view || null }, // a page to open on tap (e.g. subscriptions)
    })
  ));
});

// Tapping the notification brings an open مدار tab forward, or opens one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => new URL(c.url).origin === self.location.origin);
      const view = event.notification.data && event.notification.data.view;
      if(open){
        if(view) open.postMessage({ type: 'open-view', view });
        return open.focus();
      }
      return self.clients.openWindow(view ? './?view=' + encodeURIComponent(view) : './');
    })
  );
});
