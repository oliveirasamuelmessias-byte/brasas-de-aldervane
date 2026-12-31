/* Brasas de Aldervane: guarda os arquivos do jogo para ele abrir sem internet.
   Com internet, sempre busca a versão mais nova; sem internet, usa a cópia guardada. */
const CACHE = 'aldervane-v7';
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'js/data.js', 'js/world.js', 'js/audio.js', 'js/music.js', 'js/game.js', 'js/fendas.js', 'js/missoes.js', 'js/net.js', 'js/ui.js', 'js/render3d.js',
  'assets/models.js',
  'vendor/peerjs.min.js', 'vendor/three.module.min.js', 'vendor/GLTFLoader.js', 'vendor/BufferGeometryUtils.js',
  'vendor/fonts/LilitaOne-latin.woff2', 'vendor/fonts/Nunito-latin.woff2',
  'icons/icon-192.png', 'icons/icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  e.respondWith(
    fetch(req).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return r;
    }).catch(() => caches.match(req, { ignoreSearch: true })
      .then(hit => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
