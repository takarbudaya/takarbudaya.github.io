<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useAuth } from '../composables/useAuth.js';
import { usePushNotifikasi } from '../composables/usePushNotifikasi.js';

// Tombol lonceng: hanya tampil untuk akun penerima notifikasi (diatur admin di profil_pengguna).
const { user } = useAuth();
const { status, sibuk, muatStatus, aktifkan, nonaktifkan } = usePushNotifikasi();

watch(() => user.value?.id, (id) => muatStatus(id), { immediate: true });

const LABEL = {
  aktif: 'Notifikasi laporan baru: aktif (klik untuk mematikan)',
  nonaktif: 'Aktifkan notifikasi laporan baru',
  diblokir: 'Notifikasi diblokir browser',
  'perlu-pasang': 'Aktifkan notifikasi laporan baru',
  'tidak-didukung': 'Browser ini tidak mendukung notifikasi'
};
const label = computed(() => LABEL[status.value] ?? '');
const isOn = computed(() => status.value === 'aktif');

const pesan = ref(null); // { text, error }
let timer = null;
function tampilkan(text, error = false, ms = 5000) {
  clearTimeout(timer);
  pesan.value = { text, error };
  timer = setTimeout(() => (pesan.value = null), ms);
}
onBeforeUnmount(() => clearTimeout(timer));

async function klik() {
  if (sibuk.value) return;
  switch (status.value) {
    case 'perlu-pasang':
      return tampilkan(
        'Di iPhone/iPad, pasang aplikasi dulu: Safari → Bagikan → "Tambahkan ke Layar Utama", lalu buka Takar Budaya dari ikon tersebut dan tekan lonceng ini lagi.',
        false,
        12000
      );
    case 'tidak-didukung':
      return tampilkan('Browser ini tidak mendukung notifikasi. Gunakan Chrome, Edge, Firefox, atau Safari terbaru.', true);
    case 'diblokir':
      return tampilkan(
        'Notifikasi diblokir browser. Izinkan lewat pengaturan situs (ikon di samping alamat web), lalu muat ulang halaman.',
        true,
        10000
      );
  }
  try {
    if (isOn.value) {
      await nonaktifkan();
      tampilkan('Notifikasi dimatikan di perangkat ini.');
    } else {
      await aktifkan();
      tampilkan('Notifikasi aktif. Perangkat ini akan diberi tahu setiap ada laporan baru.');
    }
  } catch (err) {
    tampilkan(err.message, true, 8000);
  }
}
</script>

<template>
  <template v-if="status !== 'tersembunyi'">
    <button
      type="button"
      class="theme-toggle notif-toggle"
      :class="{ 'is-on': isOn, 'is-blocked': status === 'diblokir' || status === 'tidak-didukung' }"
      :aria-label="label"
      :aria-pressed="isOn"
      :title="label"
      :disabled="sibuk"
      @click="klik"
    >
      <svg v-if="isOn" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" fill="none" />
      </svg>
      <svg v-else-if="status === 'diblokir' || status === 'tidak-didukung'" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        <path d="M18.63 13A17.89 17.89 0 0 1 18 8" />
        <path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14" />
        <path d="M18 8a6 6 0 0 0-9.33-5" />
        <path d="M2 2l20 20" />
      </svg>
      <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </svg>
    </button>

    <div
      v-if="pesan"
      class="toast-box floating-toast is-notice"
      :class="pesan.error ? 'toast-error' : 'toast-info'"
      role="status"
    >
      {{ pesan.text }}
    </div>
  </template>
</template>
