-- TAKAR BUDAYA: PROFIL PENGGUNA + PENANDA PENERIMA NOTIFIKASI.
-- Jalankan SETELAH 20261114000000_require_login.sql.
--
-- Data tambahan per akun disimpan di tabel sendiri, BUKAN kolom baru di auth.users
-- (tabel itu dikelola Supabase Auth dan tidak boleh diubah strukturnya).
--
-- Satu baris per akun, dibuat otomatis saat admin menambah user (trigger di bawah),
-- dan email ikut disalin agar admin mudah mengenali barisnya di Table Editor.
--
-- Menandai akun penerima push notification (hanya admin):
--   Dashboard -> Table Editor -> profil_pengguna -> centang `terima_notifikasi`
--   atau SQL: update public.profil_pengguna set terima_notifikasi = true where email = 'nama@contoh.id';
-- Pengguna hanya bisa MEMBACA barisnya sendiri; tidak bisa mengubah penanda ini.

create table if not exists public.profil_pengguna (
  user_id            uuid primary key references auth.users (id) on delete cascade,
  email              text,
  terima_notifikasi  boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

comment on table public.profil_pengguna is 'Data tambahan per akun login (1 baris per auth.users).';
comment on column public.profil_pengguna.email is 'Salinan auth.users.email (disinkronkan trigger), hanya untuk memudahkan admin.';
comment on column public.profil_pengguna.terima_notifikasi is 'Akun menerima push notification setiap ada laporan baru. Diatur admin.';

-- Pencarian penerima saat mengirim notifikasi.
create index if not exists profil_pengguna_notifikasi_idx
  on public.profil_pengguna (user_id) where terima_notifikasi;

-- updated_at otomatis saat admin mengubah baris.
create or replace function public.profil_pengguna_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profil_pengguna_updated_at on public.profil_pengguna;
create trigger profil_pengguna_updated_at
  before update on public.profil_pengguna
  for each row execute function public.profil_pengguna_set_updated_at();

-- Buat / perbarui profil setiap kali user ditambahkan atau emailnya diganti.
create or replace function public.sinkron_profil_pengguna()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profil_pengguna (user_id, email)
  values (new.id, new.email)
  on conflict (user_id) do update set email = excluded.email;
  return new;
end;
$$;

revoke all on function public.sinkron_profil_pengguna() from public, anon, authenticated;
revoke all on function public.profil_pengguna_set_updated_at() from public, anon, authenticated;

drop trigger if exists sinkron_profil_pengguna on auth.users;
create trigger sinkron_profil_pengguna
  after insert or update of email on auth.users
  for each row execute function public.sinkron_profil_pengguna();

-- Akun yang sudah ada sebelum migrasi ini.
insert into public.profil_pengguna (user_id, email)
select id, email from auth.users
on conflict (user_id) do nothing;

-- Akses: pengguna login hanya boleh membaca profilnya sendiri (agar aplikasi tahu
-- apakah perlu menampilkan tombol "Aktifkan notifikasi"). Tidak ada INSERT/UPDATE/DELETE
-- untuk klien; admin mengubahnya lewat Dashboard, Edge Function lewat service_role.
alter table public.profil_pengguna enable row level security;

revoke all on public.profil_pengguna from anon, authenticated;
grant select on public.profil_pengguna to authenticated;

drop policy if exists "Pengguna membaca profilnya sendiri" on public.profil_pengguna;
create policy "Pengguna membaca profilnya sendiri"
  on public.profil_pengguna for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Cek setelah dijalankan:
--   select email, terima_notifikasi from public.profil_pengguna order by email;
--   -- harus kosong (anon tidak punya hak apa pun):
--   select privilege_type from information_schema.role_table_grants
--    where table_name = 'profil_pengguna' and grantee = 'anon';
