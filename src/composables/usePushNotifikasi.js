/**
 * Push notification "laporan baru" untuk akun penerima notifikasi
 * (public.profil_pengguna.terima_notifikasi, diatur admin).
 *
 * - Langganan dibuat per perangkat / browser saat pengguna menekan tombol lonceng,
 *   lalu disimpan lewat fungsi database simpan_langganan_push().
 * - Keluar: langganan perangkat ini dihapus dari server, tetapi tetap ada di browser;
 *   saat masuk lagi (akun penerima) langganan otomatis didaftarkan ulang tanpa tanya izin lagi.
 * - Akun lain masuk di perangkat yang sama: langganan dipindah ke akun itu, atau dilepas
 *   jika akun itu bukan penerima.
 * - Service worker hanya ada di build produksi (npm run build && npm run preview), bukan `npm run dev`.
 */
import { computed, ref } from 'vue';
import { getClient, isNetworkError, isSupabaseConfigured } from '../services/supabase.js';

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '';

const browserMendukung =
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window;

// iPhone / iPad (iPadOS mengaku Mac): Web Push hanya untuk aplikasi yang dipasang di Layar Utama.
const isIos =
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const isStandalone =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true);

// Satu state bersama untuk seluruh aplikasi.
const berhak = ref(false); // akun login adalah penerima notifikasi
const aktif = ref(false); // perangkat ini berlangganan untuk akun login
const izin = ref(browserMendukung ? Notification.permission : 'default');
const sibuk = ref(false);

/**
 * 'tersembunyi' | 'perlu-pasang' | 'tidak-didukung' | 'diblokir' | 'aktif' | 'nonaktif'
 */
const status = computed(() => {
  if (!berhak.value) return 'tersembunyi';
  if (aktif.value) return 'aktif';
  if (isIos && !isStandalone) return 'perlu-pasang';
  if (!browserMendukung) return 'tidak-didukung';
  if (izin.value === 'denied') return 'diblokir';
  return 'nonaktif';
});

function kunciVapid() {
  const base64 = (VAPID_PUBLIC_KEY + '='.repeat((4 - (VAPID_PUBLIC_KEY.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

/** Langganan dibuat dengan kunci VAPID yang sekarang? (kunci diganti -> harus berlangganan ulang) */
function kunciSama(sub) {
  const lama = sub.options?.applicationServerKey;
  if (!lama) return true; // browser tidak melaporkan kuncinya
  const a = new Uint8Array(lama);
  const b = kunciVapid();
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

async function registrasi() {
  // getRegistration(): undefined saat `npm run dev` (tidak ada SW), jadi tidak menunggu selamanya.
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) throw new Error('Notifikasi belum tersedia. Muat ulang halaman lalu coba lagi.');
  return navigator.serviceWorker.ready;
}

async function langgananSaatIni() {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

function toError(error, action) {
  const raw = error?.message ?? String(error);
  if (isNetworkError(raw)) return new Error(`Gagal ${action}: tidak dapat terhubung ke server. Periksa koneksi internet.`);
  return new Error(`Gagal ${action}: ${raw}`);
}

async function simpanKeServer(sub) {
  const { endpoint, keys } = sub.toJSON();
  const supabase = await getClient();
  const { error } = await supabase.rpc('simpan_langganan_push', {
    p_endpoint: endpoint,
    p_p256dh: keys.p256dh,
    p_auth: keys.auth,
    p_user_agent: navigator.userAgent
  });
  if (error) throw toError(error, 'mengaktifkan notifikasi');
}

async function hapusDiServer(endpoint) {
  const supabase = await getClient();
  const { error } = await supabase.rpc('hapus_langganan_push', { p_endpoint: endpoint });
  if (error) throw toError(error, 'mematikan notifikasi');
}

// subscribe() bisa menggantung jika layanan push browser tidak terjangkau
// (jaringan memblokir, Brave dengan layanan push dimatikan, dll.).
const SUBSCRIBE_TIMEOUT_MS = 20000;

async function berlangganan(reg) {
  let timer;
  const batas = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('Layanan notifikasi browser tidak merespons. Periksa koneksi internet atau coba browser lain.')),
      SUBSCRIBE_TIMEOUT_MS
    );
  });
  try {
    return await Promise.race([
      reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: kunciVapid() }),
      batas
    ]);
  } finally {
    clearTimeout(timer);
  }
}

let muatKe = 0;

/** Cek status untuk akun yang login (dipanggil setiap akun berganti). */
async function muatStatus(userId) {
  const ke = ++muatKe;
  berhak.value = false;
  aktif.value = false;
  if (!userId || !VAPID_PUBLIC_KEY || !isSupabaseConfigured) return;

  try {
    const supabase = await getClient();
    const { data, error } = await supabase
      .from('profil_pengguna')
      .select('terima_notifikasi')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    if (ke !== muatKe) return;
    berhak.value = Boolean(data?.terima_notifikasi);

    if (!browserMendukung) return;
    izin.value = Notification.permission;
    let sub = await langgananSaatIni();
    if (!sub) return;

    if (!berhak.value || izin.value !== 'granted') {
      await sub.unsubscribe(); // perangkat ini tidak boleh lagi menerima notifikasi
      return;
    }
    if (!kunciSama(sub)) {
      await sub.unsubscribe();
      sub = await berlangganan(await registrasi());
    }
    // Daftarkan (ulang) ke akun ini: setelah keluar-masuk, ganti akun, atau kunci berubah.
    await simpanKeServer(sub);
    if (ke === muatKe) aktif.value = true;
  } catch {
    // Offline / tabel belum dibuat: biarkan tombol sesuai state saat ini; dicoba lagi saat login berikutnya.
  }
}

/** Tombol lonceng: minta izin, berlangganan, simpan ke server. Harus dipanggil dari klik pengguna. */
async function aktifkan() {
  sibuk.value = true;
  try {
    const hasil = await Notification.requestPermission();
    izin.value = hasil;
    if (hasil !== 'granted') {
      throw new Error(
        hasil === 'denied'
          ? 'Izin notifikasi diblokir browser. Izinkan lewat pengaturan situs (ikon di samping alamat web), lalu coba lagi.'
          : 'Izin notifikasi belum diberikan.'
      );
    }
    const reg = await registrasi();
    let sub = await reg.pushManager.getSubscription();
    if (sub && !kunciSama(sub)) {
      await sub.unsubscribe();
      sub = null;
    }
    sub ??= await berlangganan(reg);
    await simpanKeServer(sub);
    aktif.value = true;
  } finally {
    sibuk.value = false;
  }
}

/** Tombol lonceng saat aktif: berhenti menerima notifikasi di perangkat ini. */
async function nonaktifkan() {
  sibuk.value = true;
  try {
    const sub = await langgananSaatIni();
    if (sub) {
      await hapusDiServer(sub.endpoint);
      await sub.unsubscribe();
    }
    aktif.value = false;
  } finally {
    sibuk.value = false;
  }
}

/** Sebelum keluar (masih punya sesi): hapus langganan perangkat ini dari server. */
async function lepasSaatKeluar() {
  try {
    if (aktif.value) {
      const sub = await langgananSaatIni();
      if (sub) await hapusDiServer(sub.endpoint);
    }
  } catch {
    // Offline: langganan tetap di server sampai akun lain masuk di perangkat ini.
  }
  muatKe++;
  berhak.value = false;
  aktif.value = false;
}

export function usePushNotifikasi() {
  return { status, sibuk, muatStatus, aktifkan, nonaktifkan, lepasSaatKeluar };
}
