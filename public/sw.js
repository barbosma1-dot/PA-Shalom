// PA Shalom — service worker (Tarefa 12)
// Regras: nunca intercepta /api/*, métodos diferentes de GET nem outras origens
// (dados autenticados jamais ficam em cache). Só o "casco" do app e os arquivos
// estáticos são guardados.
const VERSION = 'v4-logo-menu';
const SHELL_CACHE = `pa-shalom-shell-${VERSION}`;
const STATIC_CACHE = `pa-shalom-static-${VERSION}`;
const SHELL_URL = '/';
const PRECACHE = [
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/badge-96.png',
  '/brand/mark.webp'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      // Um arquivo ausente não pode impedir a instalação.
      Promise.all(PRECACHE.map((url) => cache.add(url).catch(() => undefined)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names.filter((n) => n !== SHELL_CACHE && n !== STATIC_CACHE).map((n) => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

function isCacheable(response) {
  return !!response && response.status === 200 && response.type === 'basic';
}

function isHtml(response) {
  return (response.headers.get('content-type') || '').includes('text/html');
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;     // Supabase, fontes etc.: direto na rede
  if (url.pathname.startsWith('/api/')) return;        // dados e Functions: nunca em cache

  // Navegação: rede primeiro; offline cai no casco guardado.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (isCacheable(res) && isHtml(res)) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(SHELL_URL, copy));
          }
          return res;
        })
        .catch(() =>
          caches.open(SHELL_CACHE).then((c) => c.match(SHELL_URL)).then((hit) =>
            hit || new Response('Sem conexão. Abra o PA Shalom novamente quando estiver online.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' }
            })
          )
        )
    );
    return;
  }

  // Arquivos com hash do Vite: imutáveis, cache primeiro.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(STATIC_CACHE).then((cache) =>
        cache.match(req).then((hit) =>
          hit || fetch(req).then((res) => {
            // O fallback de SPA devolve HTML com 200 para arquivo inexistente: não guardar.
            if (isCacheable(res) && !isHtml(res)) cache.put(req, res.clone());
            return res;
          })
        )
      )
    );
    return;
  }

  // Ícones e marca: guarda e revalida em segundo plano.
  if (url.pathname.startsWith('/icons/') || url.pathname.startsWith('/brand/')) {
    event.respondWith(
      caches.open(STATIC_CACHE).then((cache) =>
        cache.match(req).then((hit) => {
          const net = fetch(req).then((res) => {
            if (isCacheable(res) && !isHtml(res)) cache.put(req, res.clone());
            return res;
          }).catch(() => hit);
          return hit || net;
        })
      )
    );
  }
  // Demais caminhos (manifest.json, sw.js...): rede normal.
});

// Só aceita destinos da própria origem; qualquer outro vira "/".
function safeTarget(raw) {
  try {
    const u = new URL(raw || '/', self.location.origin);
    return u.origin === self.location.origin ? u.href : self.location.origin + '/';
  } catch (e) {
    return self.location.origin + '/';
  }
}

// Ativo só quando houver uma assinatura de push (ainda não existe no PA).
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const options = {
    body: data.body || 'Nova atualização no sistema',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    data: { url: safeTarget(data.url) }
  };
  if (data.tag) options.tag = String(data.tag);
  event.waitUntil(self.registration.showNotification(data.title || 'PA Shalom', options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = safeTarget(event.notification.data && event.notification.data.url);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).origin === self.location.origin && 'focus' in c) {
          return c.focus().then((f) => (f && 'navigate' in f && f.url !== target ? f.navigate(target) : f));
        }
      }
      return self.clients.openWindow(target);
    })
  );
});
