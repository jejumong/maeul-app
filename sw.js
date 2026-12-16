// 앱 파일을 휴대폰에 저장해 두어, 인터넷이 잠깐 끊겨도 화면이 열리게 합니다.
// 파일을 고쳐서 다시 올릴 때는 아래 버전 숫자를 하나 올려 주세요.
var CACHE = 'handong-v12';
var FILES = [
  './',
  'index.html',
  'styles.css',
  'firebase-config.js',
  'config.js',
  'load-api.js',
  'api.js',
  'store.js',
  'app.js',
  'manifest.webmanifest',
  'admin.html',
  'admin.js',
  'admin.css',
  'manifest-admin.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

// 새 버전이 있으면 먼저 받아 오고, 인터넷이 안 되면 저장해 둔 파일을 씁니다.
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  var sameOrigin = url.origin === self.location.origin;
  var isFont = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  var isSdk = url.hostname === 'www.gstatic.com' && url.pathname.indexOf('/firebasejs/') === 0;
  if (!sameOrigin && !isFont && !isSdk) return;

  // 앱 파일은 매번 서버에 "바뀐 게 있나요?"를 물어봅니다 (바뀐 게 없으면 아주 짧게 끝나요)
  var net = sameOrigin ? fetch(req.url, { cache: 'no-cache' }) : fetch(req);
  e.respondWith(
    net.then(function (res) {
      if (res && (res.ok || res.type === 'opaque')) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(sameOrigin ? req.url.split('?')[0] : req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || caches.match('index.html'); });
    })
  );
});
