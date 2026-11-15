/**
 * Edge Function: kirim push notification "laporan baru" ke akun penerima notifikasi.
 *
 * Dipanggil oleh trigger database `notifikasi_laporan_baru` (pg_net) setiap INSERT ke laporan_takar,
 * dengan header `x-webhook-secret`. Bukan untuk dipanggil dari browser, jadi deploy dengan --no-verify-jwt:
 *   supabase functions deploy kirim-notifikasi --no-verify-jwt
 *
 * Secret yang dibutuhkan (supabase secrets set ...):
 *   WEBHOOK_SECRET     sama dengan secret Vault `kirim_notifikasi_secret`
 *   VAPID_PUBLIC_KEY   sama dengan VITE_VAPID_PUBLIC_KEY di aplikasi
 *   VAPID_PRIVATE_KEY
 *   VAPID_SUBJECT      mailto:alamat-admin@contoh.id (kontak untuk layanan push)
 * SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY disediakan otomatis oleh Supabase.
 * Jika legacy API keys dinonaktifkan, set SB_SECRET_KEY (secret key `sb_secret_...`).
 */
import { createClient } from 'npm:@supabase/supabase-js@2.109.0';
import webpush from 'npm:web-push@3.6.7';

type Laporan = {
  id: number;
  tgl_acara: string;
  tempat_acara: string | null;
  nama_acara: string;
  penyelenggara: string | null;
  bidang: string;
  total_penonton: number | null;
  total_pelaku: number | null;
  dibuat_oleh: string | null;
};

type Langganan = { id: number; endpoint: string; p256dh: string; auth: string };

const env = (name: string) => Deno.env.get(name) ?? '';

const WEBHOOK_SECRET = env('WEBHOOK_SECRET');
const supabase = createClient(env('SUPABASE_URL'), env('SB_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false }
});
webpush.setVapidDetails(env('VAPID_SUBJECT'), env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));

// Notifikasi yang belum terkirim (perangkat offline) disimpan layanan push maksimal 1 hari.
const TTL_SECONDS = 24 * 60 * 60;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Bandingkan rahasia tanpa bocor lewat waktu eksekusi. */
function sameSecret(a: string, b: string) {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

const angka = (n: number | null) => (n ?? 0).toLocaleString('id-ID');

function tanggal(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

async function emailPembuat(userId: string | null) {
  if (!userId) return null;
  const { data } = await supabase.from('profil_pengguna').select('email').eq('user_id', userId).maybeSingle();
  return data?.email ?? null;
}

function isiNotifikasi(laporan: Laporan, pembuat: string | null) {
  const tempat = laporan.tempat_acara?.trim();
  const baris = [
    [laporan.bidang, tanggal(laporan.tgl_acara), tempat].filter(Boolean).join(' · '),
    `${angka(laporan.total_penonton)} penonton · ${angka(laporan.total_pelaku)} pelaku seni / pendukung`
  ];
  if (pembuat) baris.push(`Disimpan oleh ${pembuat}`);

  // Buka riwayat yang sudah difilter ke laporan ini.
  const url = `/history?${new URLSearchParams({
    acara: laporan.nama_acara,
    dari: laporan.tgl_acara,
    sampai: laporan.tgl_acara
  })}`;

  return {
    title: `Laporan baru: ${laporan.nama_acara}`,
    body: baris.join('\n'),
    url,
    tag: `laporan-${laporan.id}`
  };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!WEBHOOK_SECRET || !sameSecret(req.headers.get('x-webhook-secret') ?? '', WEBHOOK_SECRET)) {
    return json({ error: 'Unauthorized' }, 401);
  }

  let laporan: Laporan;
  try {
    laporan = (await req.json()).laporan;
    if (!laporan?.id || !laporan.nama_acara) throw new Error('payload tidak lengkap');
  } catch (err) {
    return json({ error: `Bad request: ${err instanceof Error ? err.message : err}` }, 400);
  }

  const { data: penerima, error: errPenerima } = await supabase
    .from('profil_pengguna')
    .select('user_id')
    .eq('terima_notifikasi', true);
  if (errPenerima) return json({ error: errPenerima.message }, 500);

  const userIds = (penerima ?? []).map((p) => p.user_id).filter((id) => id !== laporan.dibuat_oleh);
  if (userIds.length === 0) return json({ terkirim: 0, gagal: 0, dihapus: 0 });

  const { data: langganan, error: errLangganan } = await supabase
    .from('push_langganan')
    .select('id, endpoint, p256dh, auth')
    .in('user_id', userIds);
  if (errLangganan) return json({ error: errLangganan.message }, 500);
  if (!langganan?.length) return json({ terkirim: 0, gagal: 0, dihapus: 0 });

  const payload = JSON.stringify(isiNotifikasi(laporan, await emailPembuat(laporan.dibuat_oleh)));

  const hasil = await Promise.allSettled(
    (langganan as Langganan[]).map((s) =>
      webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
        TTL: TTL_SECONDS,
        urgency: 'normal',
        topic: `laporan-${laporan.id}`
      })
    )
  );

  // 404 / 410: langganan sudah tidak berlaku (izin dicabut, aplikasi dihapus) -> hapus.
  const kedaluwarsa: number[] = [];
  const galat: string[] = [];
  hasil.forEach((r, i) => {
    if (r.status === 'fulfilled') return;
    const status = (r.reason as { statusCode?: number })?.statusCode;
    if (status === 404 || status === 410) kedaluwarsa.push(langganan[i].id);
    else galat.push(`${status ?? '-'} ${(r.reason as Error)?.message ?? r.reason}`);
  });
  if (kedaluwarsa.length) await supabase.from('push_langganan').delete().in('id', kedaluwarsa);
  if (galat.length) console.error('Push gagal:', galat);

  return json({
    terkirim: hasil.filter((r) => r.status === 'fulfilled').length,
    gagal: galat.length,
    dihapus: kedaluwarsa.length
  });
});
