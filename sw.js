/* ==========================================================================
   RED ZONE — service worker for the publishing panel only.
   The studio HTML is fetched from the network first, so a deploy is never
   stale. Icons and the manifest come from the cache first. Nothing that
   leaves this origin, and nothing at all to supabase.co, is touched: the
   database calls go straight to the network as they always did.
   ========================================================================== */
var CACHE = 'rz-studio-da3b6e8f93';
/* the folder this file was served from: '/' at a domain root, '/RED-Zone/' in a
   repository. Everything below is built from it, so the same file works in both. */
var BASE = self.location.pathname.replace(/sw\.js$/, '');
var SHELL = [
  BASE + 'studio-9k2x7q.html',
  BASE + 'manifest.webmanifest?v=da3b6e8f93',
  BASE + 'assets/icons/icon-192.png?v=da3b6e8f93',
  BASE + 'assets/icons/icon-512.png?v=da3b6e8f93',
  BASE + 'assets/icons/icon-maskable-512.png?v=da3b6e8f93',
  BASE + 'assets/icons/apple-touch-icon-180.png?v=da3b6e8f93'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(SHELL); })
      .catch(function () {})
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) { return k === CACHE ? null : caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function put(req, res) {
  if (!res || !res.ok || res.type === 'opaque') return res;
  var copy = res.clone();
  caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
  return res;
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  /* anything off this origin — the database above all — is never intercepted */
  if (url.origin !== self.location.origin) return;

  var path = url.pathname;
  var isShellHtml = path === BASE || path === BASE + 'index.html' || path === BASE + 'studio-9k2x7q.html';
  var isStatic = /\.(png|webmanifest|svg|ico)$/.test(path);

  if (isStatic) {
    /* cache first: an icon or the manifest never changes mid-session */
    e.respondWith(
      caches.match(req).then(function (hit) {
        return hit || fetch(req).then(function (res) { return put(req, res); }).catch(function () { return hit; });
      })
    );
    return;
  }

  if (isShellHtml) {
    /* network first, so a deploy lands on the next open; the cache is the fallback */
    e.respondWith(
      fetch(req).then(function (res) { return put(req, res); })
        .catch(function () { return caches.match(req).then(function (hit) { return hit || caches.match(BASE + 'studio-9k2x7q.html'); }); })
    );
    return;
  }

  /* the page's own css, js and fonts: network first, cache as the offline copy */
  e.respondWith(
    fetch(req).then(function (res) { return put(req, res); })
      .catch(function () { return caches.match(req); })
  );
});
