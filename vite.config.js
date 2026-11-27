import { copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * GitHub Pages has no SPA rewrite rules: opening /some-page directly returns 404.html.
 * Copying index.html to 404.html makes Pages serve the app for any path, and
 * vue-router then renders the right page.
 */
function githubPagesSpaFallback() {
  let outDir;
  return {
    name: 'github-pages-spa-fallback',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      copyFileSync(resolve(outDir, 'index.html'), resolve(outDir, '404.html'));
    }
  };
}

// takarbudaya.github.io is a GitHub Pages user site, served from the domain root.
export default defineConfig({
  plugins: [
    vue(),
    githubPagesSpaFallback(),
    VitePWA({
      // Service worker ditulis sendiri (src/sw.js) agar nanti bisa menangani push notification.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      // Versi baru menunggu konfirmasi pengguna (src/components/PwaUpdatePrompt.vue), bukan reload otomatis.
      registerType: 'prompt',
      injectRegister: false,
      // Ikon sudah tercakup globPatterns di bawah; jangan didaftarkan dua kali.
      includeManifestIcons: false,
      manifest: {
        id: '/',
        name: 'TAKAR BUDAYA - Tata Kelola Data Partisipasi Kebudayaan',
        short_name: 'Takar Budaya',
        description: 'Instrumen praktis penghitungan penonton (Metode Herbert Jacobs) dan pelaku seni / pendukung.',
        lang: 'id',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#130d08',
        theme_color: '#130d08',
        icons: [
          // Dibuat dari public/favicon.svg dengan `npm run generate-pwa-assets`
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        // 404.html = salinan index.html untuk GitHub Pages; ExcelJS dimuat (dan di-cache) hanya saat dibutuhkan.
        globIgnores: ['404.html', '**/exceljs*.js']
      }
    })
  ],
  base: '/',
  build: {
    // ExcelJS (~940 kB, ~270 kB gzip) is only loaded on demand when the user clicks "Export Excel",
    // so its size never affects the initial page load. Raise the warning limit to fit that lazy chunk.
    chunkSizeWarningLimit: 1000
  }
});
