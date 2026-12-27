/* Sistema de Mesas sem internet: guarda o sistema (as telas) no aparelho para abrir mesmo sem internet.
 * Os dados ficam no banco do próprio aparelho (Firestore); aqui é só o "programa".
 * - Páginas: tenta a internet; sem internet, abre a cópia guardada.
 * - Arquivos do sistema (static/): a cópia guardada (o nome muda a cada versão).
 * - Firebase, Google e a API do site: nunca passam por aqui. */
const VERSAO = 'mesas-v1';
const BASE = new URL('./', self.location).pathname; // "/mesas/"

/** Guarda todas as telas da versão atual (a lista vem do asset-manifest.json do build). */
async function guardarTudo() {
  const cache = await caches.open(VERSAO);
  const lista = [BASE, BASE + 'manifest.json'];
  try {
    const res = await fetch(BASE + 'asset-manifest.json', { cache: 'no-store' });
    const m = await res.json();
    Object.values(m.files || {}).forEach((f) => typeof f === 'string' && !f.endsWith('.map') && !f.endsWith('index.html') && lista.push(f));
  } catch (e) {
    return; /* sem internet: fica com o que já tinha */
  }
  await Promise.all(
    [...new Set(lista)].map(async (u) => {
      if (u !== BASE && (await cache.match(u))) return; // arquivo com o nome da versão: não muda
      await cache.add(new Request(u, { cache: 'reload' })).catch(() => null);
    }),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(guardarTudo().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith('mesas-') && k !== VERSAO) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

// Aviso no celular mesmo com o app fechado: faz o barulho e mostra a notificação.
self.addEventListener('push', (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch (e) {
    d = { body: event.data ? event.data.text() : '' };
  }
  const titulo = d.title || 'Novo pedido';
  event.waitUntil(
    self.registration.showNotification(titulo, {
      body: d.body || '',
      icon: BASE + 'logo192.png',
      badge: BASE + 'logo192.png',
      // Um aviso por pedido quando o servidor manda um tag próprio: com o tag fixo, três pedidos
      // seguidos viravam um aviso só, e a cozinha perdia dois.
      tag: d.tag || 'mesas-pedido',
      renotify: true,
      requireInteraction: true,
      vibrate: [200, 100, 200, 100, 200],
      data: { url: d.url || BASE },
    }),
  );
});

// Tocar na notificação abre (ou foca) a tela do sistema.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const destino = (event.notification.data && event.notification.data.url) || BASE;
  event.waitUntil(
    (async () => {
      const lista = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of lista) {
        if (c.url.includes(BASE) && 'focus' in c) return c.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(destino);
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE) || url.pathname.startsWith(BASE + 'api/')) return;

  // Abrir uma tela do sistema: internet primeiro (versão nova); sem internet, a guardada.
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(VERSAO);
        try {
          const res = await fetch(req);
          if (res.ok) {
            await cache.put(BASE, res.clone());
            // Versão nova do sistema: guarda as telas dela também (para abrir sem internet depois).
            event.waitUntil(guardarTudo());
          }
          return res;
        } catch (e) {
          return (await cache.match(BASE)) || Response.error();
        }
      })(),
    );
    return;
  }

  // Arquivos do sistema e sons: a cópia guardada; se não tiver, busca e guarda.
  event.respondWith(
    (async () => {
      const cache = await caches.open(VERSAO);
      const guardado = await cache.match(req);
      if (guardado) return guardado;
      try {
        const res = await fetch(req);
        if (res.ok && (url.pathname.startsWith(BASE + 'static/') || url.pathname.startsWith(BASE + 'sounds/') || /\.(png|ico|json|mp3|wav)$/.test(url.pathname))) cache.put(req, res.clone());
        return res;
      } catch (e) {
        return guardado || Response.error();
      }
    })(),
  );
});
