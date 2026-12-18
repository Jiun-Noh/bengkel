-- LANGKAH 1 dari 2 — CEK SAJA (tidak mengubah data apa pun).
-- Lihat nomor HP mana yang akan dirapikan ke bentuk baku (angka saja, diawali 0) oleh langkah 2.
-- Aturan sama persis dengan rapikanHP() di app/src/lib/whatsapp.js:
--   nomor luar negeri ("+…" / "00…" tapi bukan 62, mis. +82…, 0082…) → "+angka"
--   selain itu: buang semua selain angka → kalau diawali 62: buang 62 (dan tambah 0 kalau belum ada)
--                             → kalau diawali 8: tambah 0 di depan
--   hasil kosong (mis. "-", "abc") → di riwayat jadi "-"

with semua as (
  select 'riwayat' as tabel, nomor_hp from riwayat where nomor_hp is not null and nomor_hp <> '-'
  union all
  select 'poin_ledger', nomor_hp from poin_ledger
),
hasil as (
  select tabel, nomor_hp as lama,
         case
           -- nomor luar negeri ("+82…" / "0082…") → "+angka"; "+62…" / "0062…" = nomor Indonesia
           when i is not null and i = '' then ''
           when i is not null and i not like '62%' then '+' || i
           when coalesce(i, d) like '62%' then case when substr(coalesce(i, d), 3) like '0%' then substr(coalesce(i, d), 3) else '0' || substr(coalesce(i, d), 3) end
           when d like '8%' then '0' || d
           else d
         end as baru
  from (
    select *, case when btrim(nomor_hp) like '+%' then d when d like '00%' then substr(d, 3) end as i
    from (select *, regexp_replace(nomor_hp, '\D', '', 'g') as d from semua) x
  ) y
)
select tabel,
       '"' || lama || '"' as lama,
       '"' || coalesce(nullif(baru, ''), '-') || '"' as baru,
       count(*) as jumlah_baris
from hasil
where coalesce(nullif(baru, ''), '-') <> lama
  and not (tabel = 'poin_ledger' and baru = '')  -- langkah 2 membiarkan yang ini (tanpa angka sama sekali)
group by tabel, lama, baru
order by tabel, jumlah_baris desc
limit 200;

-- Hasil kosong = semua nomor sudah baku, langkah 2 nggak perlu dijalankan (tapi aman kalau dijalankan).
