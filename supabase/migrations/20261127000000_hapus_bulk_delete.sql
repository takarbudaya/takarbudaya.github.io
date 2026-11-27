-- TAKAR BUDAYA: HAPUS fitur hapus banyak (bulk delete).
-- Jalankan SETELAH 20261122000000_hapus_luas_cepat_500_700.sql.
--
-- Tombol "Hapus N data" di halaman riwayat sudah dihilangkan karena rawan terklik
-- tidak sengaja. Fungsi databasenya ikut dihapus agar tidak bisa dipanggil lewat API.
-- Penghapusan tetap bisa satu per satu lewat hapus_laporan(p_id).

drop function if exists public.hapus_laporan_banyak(bigint[]);
