-- Pelunasan & klaim poin dalam SATU langkah database (semua jadi, atau tidak ada yang berubah).
--
-- Sebelumnya aplikasi mengirim dua permintaan terpisah: (1) ubah sisa bayar / No. HP transaksi,
-- (2) masukkan poin. Kalau internet putus di antara keduanya, transaksi bisa jadi LUNAS (atau No. HP
-- sudah terpasang) tapi poinnya nggak pernah masuk. Sekarang keduanya di dalam satu fungsi.
--
-- Aman dijalankan kapan saja: cuma MENAMBAH dua fungsi baru. Aplikasi versi lama tidak memakainya,
-- jadi tidak ada yang berubah sampai versi aplikasi baru dipasang. Boleh dijalankan ulang.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- catat_pelunasan
--   p_sisa_sebelum : sisa bayar yang DILIHAT aplikasi waktu tombol ditekan. Kalau di database sudah
--                    beda (pelunasan ini sudah tercatat — mis. ditekan ulang setelah koneksi putus —
--                    atau dicatat dari HP lain), TIDAK ada yang diubah dan hasilnya `berubah: true`.
--                    Ini yang mencegah pembayaran yang sama tercatat dua kali.
--   p_poin         : { nomor_hp, nama, tanggal, didapat, kadaluarsa } — dihitung aplikasi (aturan poin
--                    cuma ada di satu tempat). Poin cuma dimasukkan kalau transaksi ini BARU SAJA lunas
--                    dan belum pernah dapat poin.
-- Hasil: baris riwayat (jsonb) + { berubah, poin_masuk }
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function catat_pelunasan(p_id uuid, p_sisa_sebelum integer, p_nominal integer, p_cara_bayar text, p_poin jsonb)
returns jsonb
language plpgsql set search_path = public as $$
declare
  v_baris riwayat;
  v_sisa_lama integer;
  v_sisa_baru integer;
  v_hp text := nullif(nullif(trim(coalesce(p_poin->>'nomor_hp', '')), ''), '-');
  v_dapat integer := coalesce((p_poin->>'didapat')::integer, 0);
  v_poin_masuk integer := 0;
begin
  if coalesce(p_nominal, 0) <= 0 then
    raise exception 'Nominal pelunasan harus lebih dari 0';
  end if;

  select * into v_baris from riwayat where id = p_id for update;
  if not found then
    raise exception 'Transaksi tidak ditemukan (mungkin sudah dihapus)';
  end if;

  v_sisa_lama := coalesce(v_baris.sisa_bayar, 0);
  if v_sisa_lama <> p_sisa_sebelum then
    return to_jsonb(v_baris) || jsonb_build_object('berubah', true, 'poin_masuk', 0);
  end if;

  v_sisa_baru := greatest(0, v_sisa_lama - p_nominal);
  update riwayat
    set uangdibayarkan = coalesce(uangdibayarkan, 0) + p_nominal,
        sisa_bayar = v_sisa_baru,
        cara_bayar = coalesce(p_cara_bayar, cara_bayar)
    where id = p_id
    returning * into v_baris;

  -- Baru saja lunas → poinnya masuk sekarang (sekali saja per transaksi)
  if v_sisa_lama > 0 and v_sisa_baru <= 0 and v_hp is not null and v_dapat > 0
     and not exists (select 1 from poin_ledger where riwayat_id = p_id and jenis = 'earn') then
    insert into poin_ledger (nomor_hp, nama, tanggal, jenis, jumlah, sisa, kadaluarsa, riwayat_id)
    values (v_hp, coalesce(p_poin->>'nama', v_baris.nama_pelanggan, '-'), (p_poin->>'tanggal')::date,
            'earn', v_dapat, v_dapat, (p_poin->>'kadaluarsa')::date, p_id);
    v_poin_masuk := v_dapat;
  end if;

  return to_jsonb(v_baris) || jsonb_build_object('berubah', false, 'poin_masuk', v_poin_masuk);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- klaim_poin (khusus pemilik) — pasang No. HP ke transaksi yang tadinya tanpa HP, dan kalau
-- transaksinya sudah lunas, poinnya langsung masuk.
--   p_poin : { tanggal, didapat, kadaluarsa } — tanggal = tanggal transaksi (bukan hari klaim)
-- Kalau transaksi ini sudah pernah dapat poin → tidak ada yang diubah, hasilnya `sudah_ada: true`.
-- Hasil: baris riwayat (jsonb) + { sudah_ada, poin_masuk }
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function klaim_poin(p_id uuid, p_hp text, p_nama text, p_poin jsonb)
returns jsonb
language plpgsql set search_path = public as $$
declare
  v_baris riwayat;
  v_hp text := nullif(nullif(trim(coalesce(p_hp, '')), ''), '-');
  v_dapat integer := coalesce((p_poin->>'didapat')::integer, 0);
  v_poin_masuk integer := 0;
begin
  if not is_pemilik() then
    raise exception 'Hanya pemilik yang boleh klaim poin susulan';
  end if;
  if v_hp is null then
    raise exception 'Nomor HP kosong / tidak valid';
  end if;

  select * into v_baris from riwayat where id = p_id for update;
  if not found then
    raise exception 'Transaksi tidak ditemukan (mungkin sudah dihapus)';
  end if;

  if exists (select 1 from poin_ledger where riwayat_id = p_id and jenis = 'earn') then
    return to_jsonb(v_baris) || jsonb_build_object('sudah_ada', true, 'poin_masuk', 0);
  end if;

  update riwayat
    set nomor_hp = v_hp,
        nama_pelanggan = coalesce(nullif(trim(coalesce(p_nama, '')), ''), nama_pelanggan)
    where id = p_id
    returning * into v_baris;

  if coalesce(v_baris.sisa_bayar, 0) <= 0 and v_dapat > 0 then
    insert into poin_ledger (nomor_hp, nama, tanggal, jenis, jumlah, sisa, kadaluarsa, riwayat_id)
    values (v_hp, coalesce(v_baris.nama_pelanggan, '-'), (p_poin->>'tanggal')::date,
            'earn', v_dapat, v_dapat, (p_poin->>'kadaluarsa')::date, p_id);
    v_poin_masuk := v_dapat;
  end if;

  return to_jsonb(v_baris) || jsonb_build_object('sudah_ada', false, 'poin_masuk', v_poin_masuk);
end;
$$;
