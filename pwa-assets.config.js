import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

// Membuat ikon PWA (PNG) dari public/favicon.svg: `npm run generate-pwa-assets`.
// Hasilnya disimpan di public/ dan ikut di-commit, jadi build biasa tidak perlu menjalankan ini.
const BG = '#130d08'; // sama dengan --bg-main (mode gelap)

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: { ...minimal2023Preset.maskable, padding: 0.05, resizeOptions: { background: BG } },
    apple: { ...minimal2023Preset.apple, padding: 0.05, resizeOptions: { background: BG } }
  },
  images: ['public/favicon.svg']
});
