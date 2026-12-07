/* PlayCoach service worker: app-shell caching, offline shared pages, web push. */

const SHELL_CACHE = 'playcoach-shell-v1'
const DATA_CACHE = 'playcoach-data-v1'

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(['/'])))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET') return

  // shared content API: network first, cache fallback (offline team app)
  if (url.pathname.startsWith('/api/s/')) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          const copy = res.clone()
          caches.open(DATA_CACHE).then((c) => c.put(event.request, copy))
          return res
        })
        .catch(() => caches.match(event.request)),
    )
    return
  }

  // other API calls: network only
  if (url.pathname.startsWith('/api/')) return

  // app shell and assets: network first with cache fallback
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          const copy = res.clone()
          caches.open(SHELL_CACHE).then((c) => c.put(event.request, copy))
          return res
        })
        .catch(() => caches.match(event.request).then((hit) => hit ?? caches.match('/'))),
    )
  }
})

self.addEventListener('push', (event) => {
  let data = { title: 'PlayCoach', body: 'Your playbook was updated.', url: '/' }
  try {
    data = { ...data, ...event.data.json() }
  } catch {
    /* default payload */
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      data: { url: data.url },
      icon: '/icon-192.png',
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = event.notification.data?.url ?? '/'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(url.split('#')[1] ?? '')) return client.focus()
      }
      return self.clients.openWindow(url)
    }),
  )
})
