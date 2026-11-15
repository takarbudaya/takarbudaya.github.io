/**
 * Ikon "badge" notifikasi (Android menampilkannya kecil di bilah status, hanya bentuknya / alpha):
 * motif kawung putih di atas latar transparan -> public/badge-96x96.png.
 * Dijalankan oleh `npm run generate-pwa-assets`.
 */
import sharp from 'sharp';

const petals = (fill, cy, rx, ry) =>
  [45, 135, 225, 315]
    .map((deg) => `<ellipse cx="0" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${deg})" fill="${fill}"/>`)
    .join('');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <mask id="m">
      <g transform="translate(256 256)">${petals('#fff', -110, 70, 110)}${petals('#000', -118, 17, 36)}</g>
    </mask>
  </defs>
  <rect width="512" height="512" fill="#fff" mask="url(#m)"/>
</svg>`;

await sharp(Buffer.from(svg)).resize(96, 96).png().toFile('public/badge-96x96.png');
console.log('✔ public/badge-96x96.png');
