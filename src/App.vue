<script setup>
import AppHeader from './components/AppHeader.vue';
import AppFooter from './components/AppFooter.vue';
import ThemeToggle from './components/ThemeToggle.vue';
import PrintSheet from './components/PrintSheet.vue';
import PwaUpdatePrompt from './components/PwaUpdatePrompt.vue';
import NotifikasiToggle from './components/NotifikasiToggle.vue';
import { onBeforeUnmount, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useTakarStore } from './composables/useTakarStore.js';
import { useAuth } from './composables/useAuth.js';
import { usePushNotifikasi } from './composables/usePushNotifikasi.js';

const route = useRoute();
const router = useRouter();
const { printJob, isDirty, resetForm } = useTakarStore();
const { user, isLoggedIn, signOut } = useAuth();
const { lepasSaatKeluar } = usePushNotifikasi();

async function logout() {
  if (isDirty.value && !window.confirm('Isian di Kalkulator belum disimpan dan akan hilang. Tetap keluar?')) return;
  await lepasSaatKeluar(); // selagi sesi masih ada: perangkat ini berhenti menerima notifikasi akun ini
  await signOut();
}

// Notifikasi diklik saat aplikasi sudah terbuka: service worker meminta pindah halaman (lihat src/sw.js).
function onSwMessage(event) {
  const { type, path } = event.data ?? {};
  if (type === 'BUKA_HALAMAN' && typeof path === 'string' && path.startsWith('/')) router.push(path);
}
onMounted(() => navigator.serviceWorker?.addEventListener('message', onSwMessage));
onBeforeUnmount(() => navigator.serviceWorker?.removeEventListener('message', onSwMessage));

// Keluar (tombol, tab lain, atau sesi kedaluwarsa): kosongkan form dan kembali ke halaman login.
watch(isLoggedIn, (loggedIn) => {
  if (loggedIn) return;
  resetForm();
  if (!route.meta.public) router.replace({ name: 'login' });
});
</script>

<template>
  <!-- Latar belakang tradisional Jawa (matte sogan & kayu jati) -->
  <div class="jawa-bg">
    <div class="kawung-watermark"></div>
  </div>

  <div class="main-wrapper">
    <!-- Pojok kanan atas: mode gelap/terang, notifikasi (akun penerima), lalu pengguna login + tombol keluar -->
    <div class="top-bar">
      <ThemeToggle />
      <NotifikasiToggle v-if="isLoggedIn" />
      <div v-if="isLoggedIn" class="session-bar">
        <span class="session-user" :title="user?.email">👤 {{ user?.email }}</span>
        <button type="button" class="session-logout" @click="logout">Keluar</button>
      </div>
    </div>
    <AppHeader />

    <nav v-if="isLoggedIn && !route.meta.public" class="app-nav" aria-label="Navigasi utama">
      <RouterLink to="/" class="app-nav-link" exact-active-class="active">🧮 Kalkulator</RouterLink>
      <RouterLink to="/history" class="app-nav-link" active-class="active">🗂️ Riwayat</RouterLink>
    </nav>

    <main class="content-container">
      <RouterView />
    </main>

    <AppFooter />
  </div>

  <!-- Lembar cetak dari tombol PDF (kalkulator & riwayat). Di luar .main-wrapper agar ikut tercetak. -->
  <PrintSheet v-if="printJob" :report="printJob" />

  <!-- Pemberitahuan versi baru aplikasi (PWA) -->
  <PwaUpdatePrompt />
</template>
