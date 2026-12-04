// 오프라인 캐시 (웹에 올렸을 때만 동작, 더블클릭 실행·localhost 에서는 사용되지 않음)
// - 화면·코드(html, js, css, manifest): 항상 서버에서 새로 받고, 인터넷이 없을 때만 캐시 사용
//   → 코드를 고쳐 올리면 다음에 열 때 바로 새 버전이 나옵니다.
// - 그림·영상·소리: 캐시 우선 (용량이 커서 매번 받지 않음)
//   → 그림/GIF/소리를 같은 이름으로 교체했다면 아래 숫자와 js/config.js 의 version 을 1 올리세요.
const CACHE = 'taxslayer-v5';

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const isCode = (url) => url.pathname.endsWith('/') || /\.(html|js|css|webmanifest|json)$/i.test(url.pathname);

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  const key = url.origin + url.pathname; // 쿼리(?v=, ?r=)는 무시하고 저장

  if (isCode(url)) {
    // 네트워크 우선
    e.respondWith(
      fetch(e.request.url, { cache: 'no-cache' }).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
        return res;
      }).catch(() => caches.open(CACHE).then((c) => c.match(key)).then((hit) => hit || Response.error()))
    );
    return;
  }

  // 캐시 우선 (GIF를 다시 재생할 때 또 내려받지 않음)
  e.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(key).then((hit) => hit || fetch(e.request.url, { cache: 'no-cache' }).then((res) => {
        if (res.ok) cache.put(key, res.clone());
        return res;
      }))
    )
  );
});
