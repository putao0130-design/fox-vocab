/* Dog Verb shell cache. Install identity stays app-v18. Quote-card assets stay at v=22. Etymology data stays at ?v=31. Study-card sense list and typography stay at ?v=32. Shell cache is dog-verb-shell-v60: navigate requests are network-first with a 3s timeout and cache: 'no-cache', and refresh the cached index.html; plus the P0 flush, join gap-fill, pending-pairing, arming, days/fox max-merge, and unique event-id flush fixes; plus the every-open splash video overlay (splash.js tries unmuted playback first then muted fallback; object-fit contain letterbox; mp4s are not precached and bypass the SW). Dictionary shards under data/dict/ are not in SHELL; a hit is stored in dog-verb-dict-v1 at runtime. Desktop share uses in-page sheet unless coarse pointer + canShare. V7.0 in-app notice covers already-live splash/search/core-senses + desktop share image fix, and now also includes F1 (dictation occasional silence) and F3 (review leftover audio), still presented as V7.0. Audio: stop leftover speech on silent questions; first-seen learn card plays UK audio three times; stopSpeech aborts in-flight play via pause/src clear/load + generation guard; TTS fallback if mp3 stays paused 1.2s or is short/error. Shell cache is dog-verb-shell-v62: refresh-token 24h grace after rotation, ensureSession single-flight, persist read-back verify, and flushOnce unauthorized re-ensure + one pushEvents retry. Shell cache is dog-verb-shell-v63: review-session answer countdown (5s choice/flash, 10s typed; pause on background). Shell cache is dog-verb-shell-v64: review countdown last-3s tick beeps + timeout low beep. Shell cache is dog-verb-shell-v65: review tick beeps via HTMLAudio WAV (media channel) instead of WebAudio. Shell cache is dog-verb-shell-v66: sync panel status shows space fingerprint (first 8 of spaceId) for same-space checks. Shell cache is dog-verb-shell-v67: day-stat dedupe (seenR/seenN/answers) + flushOnce clears duplicate receipts without re-id. Shell cache is dog-verb-shell-v68: rebuild-day client authority + sync IO throttle (ARM 60s/120s, onSave flush 1.5s debounce). Shell cache is dog-verb-shell-v69: pull no longer waits for the outbox (sync deadlock fix), unacked push failures count toward the 3-strike dead threshold, and day merges keep seenR/seenN. Shell cache is dog-verb-shell-v71: V8.0 in-app notice uses version 8.0 so users who dismissed 7.0.1 see bilingual search, core-image cards, triple new-word pronunciation, and two fixes. Shell cache is dog-verb-shell-v72: 学新词 repeats 忘了 / 难 / 记得 inside the same round instead of a later batch. Shell cache is dog-verb-shell-v73: V9.0 in-app notice uses version 9.0 so users who dismissed 8.0 see same-round interleaved review of 忘了 / 难 / 记得. Shell cache is dog-verb-shell-v79: accountTest keeps its mock in the browser, and a navigation such as ?accountTest=1 still falls back to ./index.html inside this worker's own directory. */
const CACHE = 'dog-verb-shell-v79';
const DICT_CACHE = 'dog-verb-dict-v1';
const SHELL = [
  './index.html',
  './style.css?v=40',
  './splash.js?v=2',
  './dict-lookup.js?v=1',
  './app.js?v=60',
  './core.js?v=36',
  './sync-wire.js?v=33',
  './sync-client.js?v=34',
  './sync-prep.js?v=34',
  './supabase/client-adapter.js?v=43',
  './sync-config.js?v=33',
  './sync-app.js?v=48',
  './account-boot.js?v=7',
  './account-id.mjs?v=1',
  './account-browser-mock.mjs?v=1',
  './account-server.mjs?v=1',
  './account-sync.mjs?v=1',
  './account-store.mjs?v=1',
  './account-api.mjs?v=2',
  './account-loop.mjs?v=1',
  './account-controller.mjs?v=4',
  './account-migrate.mjs?v=3',
  './account-ui.mjs?v=5',
  './data/books-index.js?v=44',
  './data/book-ielts.js',
  './data/book-ielts-days.js?v=1',
  './data/book-kaoyan.js',
  './data/book-anatomy.js',
  './data/book-wp-452.js',
  './data/book-nce-1.js',
  './data/book-nce-2.js',
  './data/book-nce-3.js',
  './data/book-nce-4.js',
  './data/example-zh.js?v=31',
  './data/etymology.js?v=31',
  './data/senses.js?v=32',
  './data/core.js?v=2',
  './data/t2s.js?v=22',
  './data/notice.js?v=49',
  './vendor/ts-fsrs.umd.js',
  './assets/dog-mascot.png?v=15',
  './assets/dog-mascot-transparent.png?v=22',
  './assets/dog-s0.png?v=45',
  './assets/dog-s1.png?v=45',
  './assets/dog-s2.png?v=45',
  './assets/dog-s3.png?v=45',
  './assets/dog-p1.png?v=47',
  './assets/paw.svg?v=15',
  './assets/paw-check-128.png',
  './assets/icons/logo-doubao-2048.png?v=22',
  './assets/fonts/inria-serif-italic.woff2?v=22',
  './assets/fonts/noto-serif-sc-regular.woff2?v=22',
  './assets/fonts/noto-sans-sc-regular.woff2?v=22',
  './assets/fonts/nunito-wght.woff2?v=32',
  './assets/fonts/lxgw-wenkai-regular.woff2?v=32',
  './assets/fonts/lxgw-wenkai-medium.woff2?v=32',
  './assets/landscapes/wallabi-beach.jpg?v=22',
  './assets/landscapes/kubota-garden-seattle.jpg?v=22',
  './assets/landscapes/lyon-riverside-terrace.jpg?v=22',
  './assets/landscapes/dv-b01.jpg?v=41',
  './assets/landscapes/dv-b02.jpg?v=41',
  './assets/landscapes/dv-b03.jpg?v=41',
  './assets/landscapes/dv-b04.jpg?v=41',
  './assets/landscapes/dv-b05.jpg?v=41',
  './assets/landscapes/dv-b06.jpg?v=41',
  './assets/landscapes/dv-b07.jpg?v=41',
  './assets/landscapes/dv-b08.jpg?v=41',
  './assets/icons/install-v18/apple-180.png?v=18',
  './assets/icons/install-v18/favicon-48.png?v=18',
  './assets/icons/install-v18/icon-192.png?v=18',
  './assets/icons/install-v18/icon-512.png?v=18',
  './assets/icons/install-v18/maskable-192.png?v=18',
  './assets/icons/install-v18/maskable-512.png?v=18',
  './manifest.webmanifest?v=18'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE && key !== DICT_CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.pathname.indexOf('/assets/icons/') !== -1 && url.pathname.indexOf('/install-v18/') === -1 && url.pathname.indexOf('/logo-doubao-2048.png') === -1) {
    event.respondWith(fetch(event.request));
    return;
  }
  if (event.request.destination === 'video' || url.pathname.indexOf('/assets/splash/') !== -1) return;
  if (url.pathname.indexOf('/data/dict/') !== -1) {
    event.respondWith(caches.open(DICT_CACHE).then(function (cache) {
      return cache.match(event.request).then(function (hit) {
        if (hit) return hit;
        return fetch(event.request).then(function (res) {
          if (res && res.ok && res.clone) {
            var copy = res.clone();
            return Promise.resolve(cache.put(event.request, copy)).catch(function () {}).then(function () { return res; });
          }
          return res;
        }).catch(function () {
          return cache.match(event.request).then(function (cached) {
            return cached || new Response('', { status: 504, statusText: 'offline' });
          });
        });
      });
    }).catch(function () {
      return new Response('', { status: 504, statusText: 'offline' });
    }));
    return;
  }
  if (event.request.mode === 'navigate') {
    const network = fetch(event.request, { cache: 'no-cache' });
    network.then(function (res) {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(function (cache) { return cache.put('./index.html', copy); });
      }
    }).catch(function () {});
    let timer;
    const timeout = new Promise(function (resolve) {
      timer = setTimeout(function () { resolve(null); }, 3000);
    });
    event.respondWith(Promise.race([network, timeout]).then(function (res) {
      if (timer) clearTimeout(timer);
      if (res) return res;
      return caches.match('./index.html');
    }).catch(function () {
      if (timer) clearTimeout(timer);
      return caches.match('./index.html');
    }));
    return;
  }
  event.respondWith(caches.match(event.request).then(hit => hit || fetch(event.request)));
});
