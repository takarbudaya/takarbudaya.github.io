-- TAKAR BUDAYA: tombol luas cepat 500 m² dan 700 m² dihapus dari aplikasi
-- (QUICK_AREAS di src/data/options.js sekarang [100, 300, 1000]).
-- Jalankan SETELAH 20261115010000_push_notifikasi.sql.
--
-- Laporan lama yang memakai tombol tersebut dipindah ke mode 'total' dengan
-- luas yang sama, sehingga total_penonton tidak berubah dan form edit
-- menampilkannya sebagai "Total Luas (m²)".
-- Termasuk baris yang sudah dihapus (soft delete) agar data tetap konsisten.
--
-- Ini perbaikan data, bukan edit oleh pengguna: trigger updated_at dimatikan
-- sementara agar laporan tidak tampil "diubah" di halaman Riwayat.

alter table public.laporan_takar disable trigger laporan_takar_set_updated_at;

update public.laporan_takar
set luas_mode = 'total'
where luas_mode = 'cepat'
  and luas_area in (500, 700);

alter table public.laporan_takar enable trigger laporan_takar_set_updated_at;
