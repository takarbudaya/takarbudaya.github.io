/**
 * Service worker TAKAR BUDAYA (dibundel oleh vite-plugin-pwa, strategi injectManifest).
 *
 * - Precache: shell aplikasi (HTML, JS, CSS, ikon) agar bisa dibuka cepat & terpasang sebagai PWA.
 * - Navigasi SPA: semua URL halaman dilayani dari index.html yang ter-cache (vue-router memilih halamannya).
 * - Data Supabase TIDAK di-cache: permintaannya lintas origin dan tidak dicocokkan rute mana pun.
 * - Pembaruan: versi baru menunggu sampai pengguna menekan "Muat ulang" (pesan SKIP_WAITING),
 *   supaya isian kalkulator yang belum disimpan tidak hilang karena reload otomatis.
 * - Push notification "laporan baru" (dikirim Edge Function supabase/functions/kirim-notifikasi):
 *   tampilkan notifikasi; saat diklik, buka/fokuskan aplikasi di halaman riwayat yang relevan.
 */
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

const YEAR_SECONDS = 60 * 60 * 24 * 365;

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')));

// Aset ber-hash yang sengaja tidak di-precache (mis. ExcelJS ~940 kB, hanya dimuat saat Export Excel).
// Nama file berubah setiap isinya berubah, jadi aman diambil dari cache.
registerRoute(
  ({ url, request }) => url.origin === self.location.origin && url.pathname.startsWith('/assets/') && request.method === 'GET',
  new CacheFirst({
    cacheName: 'lazy-assets',
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 20, maxAgeSeconds: YEAR_SECONDS, purgeOnQuotaError: true })
    ]
  })
);

// Google Fonts (Plus Jakarta Sans, Cinzel)
registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new StaleWhileRevalidate({ cacheName: 'google-fonts-stylesheets' })
);
registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'google-fonts-webfonts',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 30, maxAgeSeconds: YEAR_SECONDS, purgeOnQuotaError: true })
    ]
  })
);

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

// Setelah versi baru aktif, langsung kendalikan tab yang terbuka.
clientsClaim();

// ---------------------------------------------------------------------------
// Push notification
// ---------------------------------------------------------------------------

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = { body: event.data?.text() };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Takar Budaya', {
      body: data.body || 'Ada laporan baru.',
      icon: '/pwa-192x192.png',
      badge: '/badge-96x96.png',
      lang: 'id',
      // Laporan yang sama tidak menumpuk jadi beberapa notifikasi.
      tag: data.tag,
      data: { url: data.url || '/history' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/history', self.location.origin);
  const path = url.pathname + url.search;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (open) {
        // Pindah halaman lewat router aplikasi (App.vue), bukan memuat ulang:
        // isian kalkulator yang belum disimpan tidak hilang.
        await open.focus();
        open.postMessage({ type: 'BUKA_HALAMAN', path });
        return;
      }
      await self.clients.openWindow(path);
    })()
  );
});
