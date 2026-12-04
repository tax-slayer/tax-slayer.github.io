// 오프라인 캐시 (웹에 올렸을 때만 동작, 더블클릭 실행에서는 사용되지 않음)
// 영상/이미지를 교체했다면 js/config.js 의 version 과 함께 아래 숫자도 1 올리세요.
const CACHE = 'taxslayer-v3';

self.addEventListener('install', (e) => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.open(CACHE).then((cache) =>
      // 쿼리(?v=, ?r=)를 무시하고 찾아서, 컷인을 다시 재생할 때 GIF를 또 내려받지 않음
      cache.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request.url, { cache: 'no-cache' }).then((res) => {
        if (res.ok) cache.put(e.request.url.split('?')[0], res.clone());
        return res;
      }))
    )
  );
});
