<script setup>
import { useRegisterSW } from 'virtual:pwa-register/vue';
import { useTakarStore } from '../composables/useTakarStore.js';

// Aplikasi yang terpasang bisa terbuka berhari-hari; cek versi baru tiap jam.
const UPDATE_CHECK_MS = 60 * 60 * 1000;

const { isDirty } = useTakarStore();
const { needRefresh, updateServiceWorker } = useRegisterSW({
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    setInterval(() => {
      if (navigator.onLine) registration.update().catch(() => {});
    }, UPDATE_CHECK_MS);
  }
});

function reload() {
  if (isDirty.value && !window.confirm('Isian di Kalkulator belum disimpan dan akan hilang. Muat ulang sekarang?')) {
    return;
  }
  // useRegisterSW hanya me-reload jika tab sudah dikendalikan SW sejak dibuka; pada kunjungan pertama
  // (SW baru terpasang lalu langsung ada versi baru) reload dilakukan di sini.
  navigator.serviceWorker?.addEventListener('controllerchange', () => window.location.reload(), { once: true });
  updateServiceWorker();
}
</script>

<template>
  <div v-if="needRefresh" class="toast-box toast-info floating-toast is-notice" role="status">
    Versi baru Takar Budaya tersedia.
    <button type="button" class="toast-link" @click="reload">Muat ulang</button>
    <button type="button" class="toast-link is-dim" @click="needRefresh = false">Nanti</button>
  </div>
</template>
