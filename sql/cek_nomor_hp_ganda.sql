-- CEK SAJA (tidak mengubah data apa pun).
-- Cari pelanggan yang nomor HP-nya tertulis dengan beberapa cara berbeda, misalnya
--   08123456789 · 0812-3456-789 · 0812 3456 789 · +628123456789 · 628123456789
-- Poin dihitung per nomor HP persis seperti yang diketik, jadi versi-versi ini sekarang punya
-- saldo poin TERPISAH. Hasil kosong = aman, belum ada yang terpecah.
--
-- Kolom hasil:
--   hp_baku          nomor setelah dirapikan (angka saja, 62… / 8… → 0…)
--   jumlah_versi     berapa cara penulisan berbeda
--   versi_tertulis   tiap versi + saldo poin aktifnya
--   nama             nama pelanggan yang tercatat
--   transaksi        jumlah transaksi dengan nomor ini (semua versi)

with semua as (
  select nomor_hp, nama_pelanggan as nama, 'riwayat' as sumber
  from riwayat
  where nomor_hp is not null and btrim(nomor_hp) not in ('', '-')
  union all
  select nomor_hp, nama, 'poin' as sumber
  from poin_ledger
),
dirapikan as (
  select s.*,
         case
           when angka like '62%' then '0' || substr(angka, 3)
           when angka like '8%'  then '0' || angka
           else angka
         end as hp_baku
  from (select *, regexp_replace(nomor_hp, '\D', '', 'g') as angka from semua) s
  where angka <> ''
),
saldo as (
  select nomor_hp,
         coalesce(sum(sisa) filter (where jenis = 'earn' and kadaluarsa >= current_date), 0) as poin
  from poin_ledger
  group by nomor_hp
),
grup as (
  select hp_baku
  from dirapikan
  group by hp_baku
  having count(distinct nomor_hp) > 1
)
select d.hp_baku,
       count(distinct d.nomor_hp)                                              as jumlah_versi,
       string_agg(distinct '"' || d.nomor_hp || '" ' || coalesce(sl.poin, 0) || ' poin', '  |  ') as versi_tertulis,
       string_agg(distinct d.nama, ', ')                                       as nama,
       count(*) filter (where d.sumber = 'riwayat')                            as transaksi
from dirapikan d
join grup g using (hp_baku)
left join saldo sl on sl.nomor_hp = d.nomor_hp
group by d.hp_baku
order by transaksi desc;
