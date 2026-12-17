// Substitui o service worker antigo do LUMEN: limpa só os arquivos do site guardados em cache
// (não toca em carteiras nem em nada salvo pelo app) e se desliga, para o aviso aparecer na hora.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
})()));
