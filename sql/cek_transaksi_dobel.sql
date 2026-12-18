-- CEK SAJA (tidak mengubah data apa pun).
-- Cari transaksi yang kemungkinan TERSIMPAN DUA KALI: pelanggan, plat, jasa, total barang & total bayar
-- sama persis, dan disimpan berselang maks. 10 menit. Biasanya terjadi kalau internet putus waktu
-- menyimpan → muncul "❌ Gagal menyimpan" padahal sebagian sudah tersimpan → ditekan Simpan lagi.
--
-- Hasil kosong = belum pernah terjadi.
-- Baris "Umum" bisa saja memang dua pembeli berbeda (mis. dua orang Tambah Angin) — cek manual.

select
  a.no_transaksi as transaksi_1,
  b.no_transaksi as transaksi_2,
  a.tgl as waktu_1,
  b.tgl as waktu_2,
  round(extract(epoch from (b.created_at - a.created_at)) / 60.0, 1) as selisih_menit,
  a.nama_pelanggan,
  a.nomor_hp,
  a.plat_kendaraan,
  a.nama_jasa,
  a.total_bayar,
  jsonb_array_length(coalesce(a.items, '[]'::jsonb)) as jumlah_jenis_barang,
  case
    when upper(coalesce(a.nama_pelanggan, '-')) in ('-', 'UMUM', 'UNKNOWN') then 'Umum — bisa jadi beda orang'
    else 'Kemungkinan dobel'
  end as catatan
from riwayat a
join riwayat b
  on b.created_at > a.created_at
 and b.created_at <= a.created_at + interval '10 minutes'
 and coalesce(b.nama_pelanggan, '') = coalesce(a.nama_pelanggan, '')
 and coalesce(b.nomor_hp, '') = coalesce(a.nomor_hp, '')
 and coalesce(b.plat_kendaraan, '') = coalesce(a.plat_kendaraan, '')
 and coalesce(b.nama_jasa, '') = coalesce(a.nama_jasa, '')
 and coalesce(b.total_barang, 0) = coalesce(a.total_barang, 0)
 and coalesce(b.total_bayar, 0) = coalesce(a.total_bayar, 0)
order by a.created_at desc;
