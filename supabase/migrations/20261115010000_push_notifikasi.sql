-- TAKAR BUDAYA: PUSH NOTIFICATION SETIAP ADA LAPORAN BARU.
-- Jalankan SETELAH 20261115000000_profil_pengguna.sql.
--
-- Alur: INSERT ke laporan_takar -> trigger (pg_net, asinkron) -> Edge Function `kirim-notifikasi`
--       -> Web Push ke semua perangkat milik akun dengan profil_pengguna.terima_notifikasi = true
--          (kecuali akun yang membuat laporan itu sendiri).
--
-- Setelah migrasi ini, simpan URL & rahasia Edge Function di Vault (sekali, di SQL Editor);
-- selama belum diisi, trigger diam saja dan penyimpanan laporan tetap berjalan normal:
--   select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/kirim-notifikasi', 'kirim_notifikasi_url');
--   select vault.create_secret('<WEBHOOK_SECRET yang sama dengan secret Edge Function>', 'kirim_notifikasi_secret');
-- Langkah lengkap ada di README (bagian Push notifications).

-- 1. Pembuat laporan (untuk teks notifikasi & agar pembuat tidak menerima notifikasinya sendiri).
--    Selalu diisi database dari sesi login; nilai yang dikirim klien diabaikan.
alter table public.laporan_takar
  add column if not exists dibuat_oleh uuid default auth.uid() references auth.users (id) on delete set null;

comment on column public.laporan_takar.dibuat_oleh is 'Akun yang menyimpan laporan (diisi otomatis). Kosong untuk data lama.';

create or replace function public.laporan_isi_pembuat()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.dibuat_oleh := auth.uid();
  return new;
end;
$$;

revoke all on function public.laporan_isi_pembuat() from public, anon, authenticated;

drop trigger if exists laporan_isi_pembuat on public.laporan_takar;
create trigger laporan_isi_pembuat
  before insert on public.laporan_takar
  for each row execute function public.laporan_isi_pembuat();

-- 2. Langganan push per perangkat / browser.
--    Klien tidak punya akses langsung ke tabel; hanya lewat fungsi di bawah.
create table if not exists public.push_langganan (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  endpoint    text not null unique
              check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh      text not null check (char_length(p256dh) between 1 and 200),
  auth        text not null check (char_length(auth) between 1 and 100),
  user_agent  text check (char_length(user_agent) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.push_langganan is 'Langganan Web Push per perangkat. Diisi lewat simpan_langganan_push().';

create index if not exists push_langganan_user_idx on public.push_langganan (user_id);

alter table public.push_langganan enable row level security;
revoke all on public.push_langganan from anon, authenticated;

-- Daftarkan / perbarui langganan perangkat ini untuk akun yang sedang login.
-- Endpoint yang sama (perangkat dipakai akun lain sebelumnya) dipindahkan ke akun ini.
create or replace function public.simpan_langganan_push(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  -- Maksimal langganan per akun (tiap browser / aplikasi terpasang = 1); yang paling lama dihapus.
  v_max constant integer := 10;
begin
  if v_uid is null then
    raise exception 'Harus login.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profil_pengguna where user_id = v_uid and terima_notifikasi
  ) then
    raise exception 'Akun ini tidak terdaftar sebagai penerima notifikasi.' using errcode = '42501';
  end if;

  insert into public.push_langganan (user_id, endpoint, p256dh, auth, user_agent)
  values (v_uid, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 500))
  on conflict (endpoint) do update
    set user_id    = excluded.user_id,
        p256dh     = excluded.p256dh,
        auth       = excluded.auth,
        user_agent = excluded.user_agent,
        updated_at = now();

  delete from public.push_langganan
   where user_id = v_uid
     and id not in (
       select id from public.push_langganan
        where user_id = v_uid
        order by updated_at desc
        limit v_max
     );
end;
$$;

comment on function public.simpan_langganan_push(text, text, text, text) is 'Simpan langganan push perangkat ini untuk akun login (hanya akun penerima notifikasi).';

-- Lepas langganan perangkat ini (tombol matikan notifikasi / keluar).
create or replace function public.hapus_langganan_push(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Harus login.' using errcode = '42501';
  end if;
  delete from public.push_langganan
   where endpoint = p_endpoint
     and user_id = auth.uid();
end;
$$;

comment on function public.hapus_langganan_push(text) is 'Hapus langganan push perangkat ini milik akun login.';

revoke all on function public.simpan_langganan_push(text, text, text, text) from public, anon;
revoke all on function public.hapus_langganan_push(text) from public, anon;
grant execute on function public.simpan_langganan_push(text, text, text, text) to authenticated;
grant execute on function public.hapus_langganan_push(text) to authenticated;

-- 3. Panggil Edge Function setiap ada laporan baru (pg_net: asinkron, tidak memperlambat simpan).
create extension if not exists pg_net;

create or replace function public.notifikasi_laporan_baru()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'kirim_notifikasi_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'kirim_notifikasi_secret';
  if v_url is null or v_secret is null then
    return null; -- belum dikonfigurasi
  end if;

  perform net.http_post(
    url     := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret),
    body    := jsonb_build_object('laporan', jsonb_build_object(
      'id', new.id,
      'tgl_acara', new.tgl_acara,
      'tempat_acara', new.tempat_acara,
      'nama_acara', new.nama_acara,
      'penyelenggara', new.penyelenggara,
      'bidang', new.bidang,
      'total_penonton', new.total_penonton,
      'total_pelaku', new.total_pelaku,
      'dibuat_oleh', new.dibuat_oleh
    )),
    timeout_milliseconds := 10000
  );
  return null;
exception when others then
  -- Notifikasi tidak boleh menggagalkan penyimpanan laporan.
  raise warning 'notifikasi_laporan_baru: %', sqlerrm;
  return null;
end;
$$;

revoke all on function public.notifikasi_laporan_baru() from public, anon, authenticated;

drop trigger if exists notifikasi_laporan_baru on public.laporan_takar;
create trigger notifikasi_laporan_baru
  after insert on public.laporan_takar
  for each row execute function public.notifikasi_laporan_baru();

-- Cek setelah dijalankan:
--   select * from public.push_langganan;                      -- perangkat yang berlangganan
--   select id, status_code, content, error_msg, created
--     from net._http_response order by created desc limit 10;  -- hasil panggilan ke Edge Function
