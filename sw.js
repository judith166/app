// Service worker: permite instalar la app y abrirla aunque falle la conexión.
// Siempre pide primero la versión más reciente a la red ("primero red") y solo usa
// la copia guardada si no hay conexión. Así nunca se queda con datos viejos.
// La lección del día la calcula script.js con la fecha del móvil, no la guarda aquí.

const CACHE = 'ucdm-diario-v8';
const ARCHIVOS = [
  './',
  'index.html',
  'style.css?v=8',
  'script.js?v=8',
  'data.json',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'icons/badge-96.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((c) => c !== CACHE).map((c) => caches.delete(c))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const peticion = event.request;
  const url = new URL(peticion.url);
  // Solo los archivos de la propia app; los audios e imágenes de Cloudinary van directos
  if (peticion.method !== 'GET' || url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(peticion, { cache: 'no-cache' })
      .then((respuesta) => {
        if (respuesta.ok) {
          const copia = respuesta.clone();
          caches.open(CACHE).then((cache) => cache.put(peticion, copia));
        }
        return respuesta;
      })
      .catch(async () =>
        (await caches.match(peticion)) ||
        (await caches.match(peticion, { ignoreSearch: true })) ||
        (peticion.mode === 'navigate' ? caches.match('./') : Response.error())
      )
  );
});

// ---------- Aviso diario ----------
// La tarea de GitHub (.github/workflows/aviso-diario.yml) envía cada mañana un mensaje
// con el número y el nombre de la lección. Aquí se muestra como notificación.
self.addEventListener('push', (event) => {
  let aviso = {};
  try {
    aviso = event.data ? event.data.json() : {};
  } catch {
    aviso = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.registration.showNotification(aviso.title || 'Tu lección de hoy', {
      body: aviso.body || 'Abre la app para escuchar la lección del día.',
      icon: 'icons/icon-192.png',
      badge: 'icons/badge-96.png',
      tag: 'leccion-del-dia',
      renotify: true,
      data: { url: aviso.url || './' },
    })
  );
});

// Al tocar la notificación: abre la app (o la trae al frente) en la lección de HOY
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const abierta = ventanas.find((v) => v.url.startsWith(self.registration.scope));
    if (abierta) {
      abierta.postMessage({ tipo: 'ir-a-hoy' });
      return abierta.focus();
    }
    return self.clients.openWindow(self.registration.scope);
  })());
});
