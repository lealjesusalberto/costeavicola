// Avícola Coste — Service Worker PWA
const CACHE_NAME = 'avicola-coste-v5'
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png'
]

// Instalación: precachear recursos base y activar de inmediato
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS).catch((err) => {
        console.warn('Aviso precache SW:', err)
      })
    })
  )
  self.skipWaiting()
})

// Activación: limpiar caches obsoletos y reclamar clientes
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    }).then(() => self.clients.claim())
  )
})

// Interceptación de peticiones (Fetch)
self.addEventListener('fetch', (event) => {
  const req = event.request
  const url = new URL(req.url)

  // Ignorar esquemas no soportados, dev server (Vite) o llamadas externas a Firebase/Google APIs
  if (
    req.method !== 'GET' ||
    !url.protocol.startsWith('http') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.includes('node_modules') ||
    url.hostname.includes('firebase') ||
    url.hostname.includes('googleapis.com') ||
    url.hostname.includes('google.com')
  ) {
    return
  }

  // Peticiones de navegación (cargar la SPA)
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(async () => {
        const cached = await caches.match('./index.html') || await caches.match('./')
        return cached || new Response('Aplicación Avícola Coste sin conexión.', {
          headers: { 'Content-Type': 'text/html; charset=utf-8' }
        })
      })
    )
    return
  }

  // Recursos estáticos: Cache First con Network Fallback
  event.respondWith(
    caches.match(req).then((cachedResponse) => {
      if (cachedResponse) {
        // En segundo plano actualizar la cache (Stale-While-Revalidate)
        fetch(req).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            caches.open(CACHE_NAME).then((cache) => cache.put(req, networkResponse))
          }
        }).catch(() => { })
        return cachedResponse
      }

      return fetch(req).then((networkResponse) => {
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
          return networkResponse
        }
        const responseToCache = networkResponse.clone()
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(req, responseToCache)
        })
        return networkResponse
      }).catch(() => {
        // Fallback básico para imágenes si falla
        return cachedResponse
      })
    })
  )
})
