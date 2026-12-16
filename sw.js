/**
 * Service worker: keeps a copy of the app's own files so Stash opens with no connection.
 * Network first, so a new version shows up as soon as you're online; the saved copy is the
 * fallback. Only this site's files pass through here; your lists themselves live in IndexedDB
 * and never touch the network.
 */

const CACHE_NAME = 'stash-app-v7';
// Every file the app needs to start. tests/appFiles.test.js checks this list is complete.
const APP_FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'icons/apple-touch-icon.png',
  'icons/favicon-64.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'js/theme.js',
  'js/main.js',
  'js/domain/backup.js',
  'js/domain/catalog.js',
  'js/domain/format.js',
  'js/domain/identity.js',
  'js/domain/items.js',
  'js/domain/lists.js',
  'js/domain/pdf.js',
  'js/domain/pdfFonts.js',
  'js/domain/photoData.js',
  'js/domain/printLayout.js',
  'js/domain/quantity.js',
  'js/ui/backupActions.js',
  'js/ui/database.js',
  'js/ui/dom.js',
  'js/ui/fileDelivery.js',
  'js/ui/files.js',
  'js/ui/itemEditor.js',
  'js/ui/itemList.js',
  'js/ui/listCoverDialog.js',
  'js/ui/listDialog.js',
  'js/ui/personalize.js',
  'js/ui/photos.js',
  'js/ui/printPdf.js',
  'js/ui/printView.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(networkFirst(event));
});

/**
 * @param {FetchEvent} event
 * @returns {Promise<Response>}
 */
async function networkFirst(event) {
  const { request } = event;
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response.ok) event.waitUntil(cache.put(request, response.clone()));
    return response;
  } catch (error) {
    const cached = (await cache.match(request, { ignoreSearch: true }))
      ?? (request.mode === 'navigate' ? await cache.match('index.html') : undefined);
    if (cached) return cached;
    throw error;
  }
}
