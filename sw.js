// Service worker: permite instalar la app y abrirla aunque falle la conexión.
// Siempre pide primero la versión más reciente a la red ("primero red") y solo usa
// la copia guardada si no hay conexión. Así nunca se queda con datos viejos.
// La lección del día la calcula script.js con la fecha del móvil, no la guarda aquí.

const CACHE = 'ucdm-diario-v4';
const ARCHIVOS = [
  './',
  'index.html',
  'style.css?v=4',
  'script.js?v=4',
  'data.json',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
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
