/* ============================================================================
   sw.js — Flynn service worker.

   Purpose: satisfy Android/Chrome's installability criteria so the phone mints
   a real installed app (a WebAPK) instead of falling back to a permission-gated
   home-screen shortcut — and give the site a light offline shell on Android & iOS.

   Designed NOT to fight the site's ?v= cache-busting:
     • HTML / navigations  -> network-first  (always fresh online; cache only when offline)
     • versioned assets     -> cache-first    (URLs carry ?v=, so a deploy = new URL = miss)
   Bump VERSION on each deploy; activate wipes every older "flynn-*" cache.
   ========================================================================== */
'use strict';

var VERSION = '20261218-0214';
var CACHE = 'flynn-' + VERSION;

// Offline app shell — every LOCAL asset the home page needs to render the full
// page *and the grid* on a cold offline launch (HTML + CSS + JS + fonts + logos),
// not just a text shell. Versioned assets carry the matching ?v= so they resolve
// to the cache-first branch; each is built from VERSION so a cache bump keeps them
// in sync (bump-cache.mjs rewrites VERSION). Fonts are referenced without ?v= (by
// fonts.css and the preload tags), so they are listed bare, exactly as requested.
// The arcade game (grid-game.js + its sfx) is NOT precached: it downloads on first
// launch, then this worker serves it from cache on every later page and visit.
var V = '?v=' + VERSION;
var OFFLINE_URLS = [
  '/', '/index.html',
  '/assets/css/styles.css' + V,
  '/assets/css/fonts.css' + V,
  '/assets/css/tron.css' + V,
  '/assets/css/install-button.css' + V,
  '/assets/css/site-footer.css' + V,
  '/assets/js/three.min.js' + V,
  '/assets/js/grid-void.js' + V,
  '/assets/js/tron-fx.js' + V,
  '/assets/js/hero-waveform.js' + V,
  '/assets/js/site-nav.js' + V,
  '/assets/js/site-footer.js' + V,
  '/assets/js/install-button.js' + V,
  '/assets/js/sw-register.js' + V,
  '/assets/img/flynn-logo.png' + V,
  '/assets/img/flynn-logo-96.png' + V,
  '/assets/fonts/share-latin-400-normal.woff2',
  '/assets/fonts/share-latin-700-normal.woff2',
  '/assets/fonts/share-tech-latin-400-normal.woff2',
  '/assets/fonts/share-tech-mono-latin-400-normal.woff2',
  '/assets/fonts/orbitron-latin-wght-normal.woff2'
];

// Runtime entries are capped so a long session can't grow the cache without bound
// (each deploy starts a fresh cache anyway; this only guards within one version).
var MAX_RUNTIME = 160;

self.addEventListener('install', function (e) {
  self.skipWaiting();
  // Cache each shell asset INDEPENDENTLY: addAll is atomic, so a single 404 would
  // abort the whole precache and silently leave the site non-offline. Per-item
  // c.add().catch() tolerates an odd miss and still caches everything else.
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(OFFLINE_URLS.map(function (u) {
        return c.add(u).catch(function () {});
      }));
    }).catch(function () {})
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil((async function () {
    var keys = await caches.keys();
    await Promise.all(keys.map(function (k) {
      if (k !== CACHE && k.indexOf('flynn-') === 0) return caches.delete(k);
    }));
    await self.clients.claim();
  })());
});

// Only complete, same-origin, 200 responses are worth keeping. This rules out
// 404/5xx pages, opaque cross-origin bodies (which Chrome pads to ~7 MB of quota
// each) and 206 partial content (Cache.put rejects it outright).
function cacheable(resp) {
  return !!resp && resp.status === 200 && resp.type === 'basic';
}

async function store(req, resp) {
  try {
    var c = await caches.open(CACHE);
    await c.put(req, resp);
    // Cache.keys() lists entries oldest first. Evict the oldest runtime entries
    // (never the precached shell) until the runtime share is back under the cap.
    var shell = new Set(OFFLINE_URLS.map(function (u) { return new URL(u, self.location.origin).href; }));
    var runtime = (await c.keys()).filter(function (k) { return !shell.has(k.url); });
    for (var i = 0; i < runtime.length - MAX_RUNTIME; i++) await c.delete(runtime[i]);
  } catch (err) { /* quota or a racing activate: caching is best-effort */ }
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;

  var url = new URL(req.url);
  // Cross-origin requests go straight to the network (the site self-hosts
  // everything it needs; nothing third-party is worth an opaque cache entry).
  if (url.origin !== self.location.origin) return;
  // Media streams use Range requests and 206 responses: let the browser stream
  // the soundtrack directly rather than buffering whole tracks into the cache.
  if (req.headers.has('range') || req.destination === 'audio' || req.destination === 'video') return;

  var accept = req.headers.get('accept') || '';
  var isHTML = req.mode === 'navigate' || accept.indexOf('text/html') !== -1;

  // HTML: network-first → cached copy → offline shell.
  if (isHTML) {
    e.respondWith((async function () {
      try {
        var fresh = await fetch(req);
        if (cacheable(fresh)) e.waitUntil(store(req, fresh.clone()));
        return fresh;
      } catch (err) {
        var cached = await caches.match(req);
        return cached || (await caches.match('/index.html')) || Response.error();
      }
    })());
    return;
  }

  // Everything else (CSS / JS / images / fonts / game sfx): cache-first → network.
  e.respondWith((async function () {
    var cached = await caches.match(req);
    if (cached) return cached;
    try {
      var fresh = await fetch(req);
      if (cacheable(fresh)) e.waitUntil(store(req, fresh.clone()));
      return fresh;
    } catch (err) {
      return Response.error();
    }
  })());
});

// Lets a future page tell a waiting worker to take over immediately.
self.addEventListener('message', function (e) {
  if (e.data === 'skipWaiting') self.skipWaiting();
});
