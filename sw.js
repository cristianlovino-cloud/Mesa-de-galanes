// Mesa de Galanes — service worker
// Red primero, pero con copia guardada: si la red tarda o falla, se abre lo último que funcionó.
// Antes no se guardaba nada en caché: sin señal (o al volver de segundo plano) quedaba pantalla blanca.
const CACHE = 'mesa-galanes-v27';
const BASICOS = ['./', './index.html', './icon-transparent.png', './manifest.json'];

self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      // De a uno: si falta un archivo, igual se guardan los demás
      return Promise.all(BASICOS.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (k) {
      return Promise.all(k.filter(function (c) { return c !== CACHE; })
        .map(function (c) { return caches.delete(c); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function guardar(req, res) {
  if (res && res.ok && res.type === 'basic') {
    var copia = res.clone();
    caches.open(CACHE).then(function (c) { c.put(req, copia); });
  }
  return res;
}

// Red con límite de tiempo; si no llega, la copia guardada
function redOCopia(req, ms, claveCopia) {
  return new Promise(function (resolve) {
    var listo = false;
    var copia = function () {
      return caches.match(claveCopia || req, { ignoreSearch: true }).then(function (r) {
        return r || caches.match('./index.html');
      });
    };
    var t = setTimeout(function () {
      copia().then(function (r) { if (!listo && r) { listo = true; resolve(r); } });
    }, ms);
    fetch(req, { cache: 'no-store' }).then(function (res) {
      guardar(claveCopia || req, res);
      if (!listo) { listo = true; clearTimeout(t); resolve(res); }
    }).catch(function () {
      clearTimeout(t);
      copia().then(function (r) {
        if (!listo) { listo = true; resolve(r || new Response('Sin conexión', { status: 503 })); }
      });
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  // Firebase, Supabase, fuentes y demás servicios externos: directo, sin tocar
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // La app: 4 s para traer la versión nueva; si no, se abre la guardada
    e.respondWith(redOCopia(req, 4000, './index.html'));
    return;
  }
  // Imágenes, manifest, etc.
  e.respondWith(redOCopia(req, 3000));
});
