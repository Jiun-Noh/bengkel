-- Simpan & hapus transaksi dalam SATU langkah database (semua jadi, atau tidak ada yang berubah).
--
-- Sebelumnya aplikasi mengirim banyak permintaan satu per satu (riwayat → stok per barang → poin).
-- Kalau internet putus di tengah, bisa terjadi "transaksi tersimpan, tapi stok/poin belum".
-- Sekarang semuanya di dalam satu fungsi: kalau ada satu langkah yang gagal, SEMUA dibatalkan.
--
-- Aman dijalankan kapan saja: cuma MENAMBAH dua fungsi baru. Aplikasi versi lama tidak memakainya,
-- jadi tidak ada yang berubah sampai versi aplikasi baru dipasang. Boleh dijalankan ulang.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- simpan_transaksi
--   p_riwayat : isi baris riwayat (termasuk `id` buatan aplikasi & `tgl`)
--   p_poin    : { nomor_hp, nama, tanggal, digunakan, didapat, kadaluarsa }
--               didapat/kadaluarsa dihitung aplikasi (aturan poin cuma ada di satu tempat);
--               didapat = 0 kalau transaksi belum lunas (poinnya masuk nanti saat pelunasan).
-- Hasil: baris riwayat (jsonb). Kalau `id` sudah pernah tersimpan (Simpan ditekan ulang setelah
-- koneksi putus padahal sebenarnya sudah masuk) → baris yang sudah ada dikembalikan, TANPA
-- mengurangi stok / memproses poin lagi.
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function simpan_transaksi(p_riwayat jsonb, p_poin jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_id uuid := (p_riwayat->>'id')::uuid;
  v_baris riwayat;
  v_it jsonb;
  v_hp text := nullif(nullif(trim(coalesce(p_poin->>'nomor_hp', '')), ''), '-');
  v_nama text := coalesce(p_poin->>'nama', '-');
  v_tanggal date := (p_poin->>'tanggal')::date;
  v_pakai integer := coalesce((p_poin->>'digunakan')::integer, 0);
  v_dapat integer := coalesce((p_poin->>'didapat')::integer, 0);
  v_sisa_pakai integer;
  v_batch record;
  v_potong integer;
begin
  if v_id is null then
    raise exception 'ID transaksi kosong';
  end if;

  -- Sudah tersimpan sebelumnya (Simpan ditekan ulang) → kembalikan yang ada, stok/poin JANGAN diproses lagi.
  -- Dicek dulu (bukan "on conflict do nothing") supaya nomor INV nggak ikut terpakai sia-sia.
  select * into v_baris from riwayat where id = v_id;
  if found then
    return to_jsonb(v_baris) || jsonb_build_object('sudah_ada', true);
  end if;

  insert into riwayat (
    id, tgl, nama_pelanggan, nomor_hp, plat_kendaraan, jenis_motor, nama_jasa, nama_mekanik,
    mekanik_items, biaya_jasa, jasa_items, items, total_barang, modal_keluar, laba_barang,
    total_bayar, cara_bayar, uangdibayarkan, sisa_bayar, poin_didapat, poin_digunakan, diskon_poin
  ) values (
    v_id,
    p_riwayat->>'tgl',
    p_riwayat->>'nama_pelanggan',
    p_riwayat->>'nomor_hp',
    p_riwayat->>'plat_kendaraan',
    p_riwayat->>'jenis_motor',
    p_riwayat->>'nama_jasa',
    p_riwayat->>'nama_mekanik',
    coalesce(p_riwayat->'mekanik_items', '[]'::jsonb),
    coalesce((p_riwayat->>'biaya_jasa')::integer, 0),
    coalesce(p_riwayat->'jasa_items', '[]'::jsonb),
    coalesce(p_riwayat->'items', '[]'::jsonb),
    coalesce((p_riwayat->>'total_barang')::integer, 0),
    coalesce((p_riwayat->>'modal_keluar')::integer, 0),
    coalesce((p_riwayat->>'laba_barang')::integer, 0),
    coalesce((p_riwayat->>'total_bayar')::integer, 0),
    coalesce(p_riwayat->>'cara_bayar', 'Tunai'),
    coalesce((p_riwayat->>'uangdibayarkan')::integer, 0),
    coalesce((p_riwayat->>'sisa_bayar')::integer, 0),
    coalesce((p_riwayat->>'poin_didapat')::integer, 0),
    v_pakai,
    coalesce((p_riwayat->>'diskon_poin')::integer, 0)
  )
  returning * into v_baris;

  -- Stok: kurangi per barang (gagal satu = semua batal, termasuk riwayat di atas)
  for v_it in select * from jsonb_array_elements(v_baris.items) loop
    perform jual_barang(v_it->>'kode', (v_it->>'jumlah')::integer);
  end loop;

  -- Poin
  if v_hp is not null then
    if v_pakai > 0 then
      v_sisa_pakai := v_pakai;
      -- FIFO dari batch earn tertua yang masih berlaku; dikunci biar dua HP nggak memakai poin yang sama
      for v_batch in
        select id, sisa from poin_ledger
        where nomor_hp = v_hp and jenis = 'earn' and sisa > 0 and kadaluarsa >= v_tanggal
        order by tanggal, dibuat_pada
        for update
      loop
        exit when v_sisa_pakai <= 0;
        v_potong := least(v_batch.sisa, v_sisa_pakai);
        update poin_ledger set sisa = sisa - v_potong where id = v_batch.id;
        v_sisa_pakai := v_sisa_pakai - v_potong;
      end loop;
      if v_sisa_pakai > 0 then
        raise exception 'Poin pelanggan tidak cukup (kurang % poin) — transaksi tidak disimpan', v_sisa_pakai;
      end if;
      insert into poin_ledger (nomor_hp, nama, tanggal, jenis, jumlah, riwayat_id)
      values (v_hp, v_nama, v_tanggal, 'redeem', v_pakai, v_id);
    end if;

    if v_dapat > 0 then
      insert into poin_ledger (nomor_hp, nama, tanggal, jenis, jumlah, sisa, kadaluarsa, riwayat_id)
      values (v_hp, v_nama, v_tanggal, 'earn', v_dapat, v_dapat, (p_poin->>'kadaluarsa')::date, v_id);
    end if;
  end if;

  return to_jsonb(v_baris) || jsonb_build_object('sudah_ada', false);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- hapus_transaksi (khusus pemilik)
--   p_tanggal, p_kadaluarsa : tanggal hari ini & masa berlaku poin yang dikembalikan (dari aplikasi)
-- Dalam satu langkah: poin dari transaksi ini dibatalkan (sisa batch earn → 0), poin yang dipakai
-- dikembalikan sebagai batch baru, riwayat dihapus, stok barang dikembalikan.
-- Barang yang sudah dihapus dari Katalog dilewati (nggak ada stok yang bisa dikembalikan) dan
-- disebutkan di hasil `barang_terlewat`, supaya transaksinya tetap bisa dihapus.
-- Hasil: { terhapus: true/false, items: [...], barang_terlewat: [...] }
--   terhapus = false → transaksinya memang sudah tidak ada (mis. dihapus dari HP lain / ditekan ulang).
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function hapus_transaksi(p_id uuid, p_tanggal date, p_kadaluarsa date) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_baris riwayat;
  v_it jsonb;
  v_redeem record;
  v_terlewat jsonb := '[]'::jsonb;
begin
  if not is_pemilik() then
    raise exception 'Hanya pemilik yang boleh menghapus transaksi';
  end if;

  select * into v_baris from riwayat where id = p_id for update;
  if not found then
    return jsonb_build_object('terhapus', false, 'items', '[]'::jsonb, 'barang_terlewat', '[]'::jsonb);
  end if;

  update poin_ledger set sisa = 0 where riwayat_id = p_id and jenis = 'earn';
  for v_redeem in select nomor_hp, nama, jumlah from poin_ledger where riwayat_id = p_id and jenis = 'redeem' loop
    insert into poin_ledger (nomor_hp, nama, tanggal, jenis, jumlah, sisa, kadaluarsa, riwayat_id)
    values (v_redeem.nomor_hp, v_redeem.nama, p_tanggal, 'earn', v_redeem.jumlah, v_redeem.jumlah, p_kadaluarsa, null);
  end loop;

  delete from riwayat where id = p_id;

  for v_it in select * from jsonb_array_elements(coalesce(v_baris.items, '[]'::jsonb)) loop
    if exists (select 1 from barang where kode = v_it->>'kode') then
      perform jual_barang(v_it->>'kode', -((v_it->>'jumlah')::integer));
    else
      v_terlewat := v_terlewat || jsonb_build_array(v_it->>'nama');
    end if;
  end loop;

  return jsonb_build_object('terhapus', true, 'items', coalesce(v_baris.items, '[]'::jsonb), 'barang_terlewat', v_terlewat);
end;
$$;
