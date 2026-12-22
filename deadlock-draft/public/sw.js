// Нужен, чтобы сайт можно было установить на телефон как приложение. Ничего не кэширует: всё всегда свежее с сервера.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
