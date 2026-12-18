-- LANGKAH 2 dari 2 — MERAPIKAN nomor HP ke bentuk baku (angka saja, diawali 0).
-- Jalankan SETELAH langkah 1 dicek. Aman dijalankan ulang (yang sudah baku nggak berubah).
--
-- Kenapa: No. HP = kunci poin pelanggan. Mulai versi aplikasi ini, nomor baru selalu disimpan dalam
-- bentuk baku. Nomor lama yang ditulis beda (pakai "-", spasi, +62, dst.) dirapikan juga di sini,
-- supaya poin lama & transaksi baru pelanggan yang sama tetap satu saldo.
-- Aturan sama persis dengan rapikanHP() di app/src/lib/whatsapp.js.

begin;

create or replace function pg_temp.rapikan_hp(hp text) returns text
language sql immutable as $$
  select case
    -- nomor luar negeri ("+82…" / "0082…") → "+angka"; "+62…" / "0062…" = nomor Indonesia
    when i is not null and i = '' then ''
    when i is not null and i not like '62%' then '+' || i
    when coalesce(i, d) like '62%' then case when substr(coalesce(i, d), 3) like '0%' then substr(coalesce(i, d), 3) else '0' || substr(coalesce(i, d), 3) end
    when d like '8%' then '0' || d
    else d
  end
  from (
    select d, case when btrim(coalesce(hp, '')) like '+%' then d when d like '00%' then substr(d, 3) end as i
    from (select regexp_replace(coalesce(hp, ''), '\D', '', 'g') as d) x
  ) y
$$;

-- riwayat: hasil kosong → "-" (= tanpa nomor HP)
update riwayat
set nomor_hp = coalesce(nullif(pg_temp.rapikan_hp(nomor_hp), ''), '-')
where nomor_hp is not null
  and nomor_hp <> '-'
  and coalesce(nullif(pg_temp.rapikan_hp(nomor_hp), ''), '-') <> nomor_hp;

-- poin_ledger: kolomnya wajib isi; kalau hasilnya kosong biarkan apa adanya (nggak mungkin dipakai)
update poin_ledger
set nomor_hp = pg_temp.rapikan_hp(nomor_hp)
where pg_temp.rapikan_hp(nomor_hp) <> ''
  and pg_temp.rapikan_hp(nomor_hp) <> nomor_hp;

commit;

-- Cek: hasil query di bawah harus 0 (semua sudah baku)
select
  (select count(*) from riwayat where nomor_hp is not null and nomor_hp <> '-' and nomor_hp !~ '^(0|[+])[0-9]+$') as riwayat_belum_baku,
  (select count(*) from poin_ledger where nomor_hp ~ '[0-9]' and nomor_hp !~ '^(0|[+])[0-9]+$') as poin_belum_baku;
