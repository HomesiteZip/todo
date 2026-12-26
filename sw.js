// 인터넷이 없어도 열리게 해 주는 파일. 온라인이면 항상 최신 파일을 먼저 받습니다.
const CACHE = "haruzip-v4";
const FILES = ["./", "index.html", "style.css", "app.js", "importer.js", "config.js", "supabase.js", "xlsx.min.js",
  "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith("haruzip-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  const font = url.hostname === "cdn.jsdelivr.net";
  if (url.origin !== location.origin && !font) return; // 서버 연동 요청은 저장하지 않음
  const save = (res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  };
  if (font) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then(save)));
  } else {
    e.respondWith(fetch(e.request, { cache: "no-cache" }).then(save).catch(() =>
      caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || (e.request.mode === "navigate" ? caches.match("index.html") : Response.error()))));
  }
});
