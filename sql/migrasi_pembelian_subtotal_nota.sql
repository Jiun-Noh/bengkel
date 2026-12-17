-- 🛒 Pembelian: total baris sesuai NOTA (bukan jumlah × harga per satuan yang dibulatkan).
--
-- Masalahnya: belanja sering dihitung per paket (mis. 12 botol Coca Cola Rp 40.000). Harga per botol
-- 40.000 ÷ 12 = 3.333,33 → disimpan bulat 3.333 → total jadi 39.996, beda Rp 4 dari nota (begitu juga
-- Hutang Supplier-nya). Sekarang app mengirim "subtotal" per barang = angka di nota, dan total
-- pembelian + Hutang Supplier pakai angka itu. Harga per satuan (buat harga pokok) tetap yang dibulatkan.
--
-- Aman dijalankan ulang. Urutan jalan vs deploy bebas: app lama nggak kirim subtotal → tetap seperti dulu;
-- app baru ke database lama → subtotal diabaikan (selisih pembulatan masih ada sampai file ini dijalankan).
-- Data lama TIDAK diubah.

-- Catat pembelian. p_sudah_datang = false → pesanan (stok belum ditambah). Hutang → otomatis masuk
-- Hutang Supplier (hutangnya ada sejak dipesan, bukan sejak barang datang).
-- p_items: [{"kode": "...", "jumlah": 5, "harga": 69585, "subtotal": 347925}, ...]
-- subtotal (opsional) = total baris persis seperti di nota (mis. 12 botol Rp 40.000). harga tetap
-- harga per satuan yang dibulatkan (buat harga pokok). Tanpa subtotal → jumlah × harga (seperti dulu).
-- Selisih subtotal vs jumlah × harga cuma boleh sebesar pembulatan (< jumlah rupiah).
create or replace function catat_pembelian(
  p_tanggal date,
  p_supplier text,
  p_items jsonb,
  p_status text,
  p_waktu text,
  p_sudah_datang boolean default true
) returns uuid
language plpgsql set search_path = public as $$
declare
  v_id uuid := gen_random_uuid();
  v_it jsonb;
  v_kode text;
  v_jumlah integer;
  v_harga integer;
  v_subtotal integer;
  v_nama text;
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
  v_desk text := '';
  v_hutang uuid;
  v_supplier text := nullif(trim(coalesce(p_supplier, '')), '');
begin
  if not is_pemilik() then
    raise exception 'Hanya pemilik yang boleh mencatat pembelian stok';
  end if;
  if p_status not in ('Lunas', 'Hutang') then
    raise exception 'Status bayar tidak dikenal: %', p_status;
  end if;
  if p_status = 'Hutang' and v_supplier is null then
    raise exception 'Pembelian hutang wajib isi nama supplier';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Belum ada barang yang dibeli';
  end if;

  for v_it in select * from jsonb_array_elements(p_items) loop
    v_kode := v_it->>'kode';
    v_jumlah := (v_it->>'jumlah')::integer;
    v_harga := (v_it->>'harga')::integer;
    if v_jumlah is null or v_jumlah <= 0 then
      raise exception 'Jumlah beli % harus minimal 1', v_kode;
    end if;
    if v_harga is null or v_harga < 0 then
      raise exception 'Harga beli % tidak boleh minus', v_kode;
    end if;
    v_subtotal := coalesce((v_it->>'subtotal')::integer, v_jumlah * v_harga);
    if v_subtotal < 0 or abs(v_subtotal - v_jumlah * v_harga) >= greatest(v_jumlah, 1) then
      raise exception 'Total % (Rp %) tidak cocok dengan % × Rp %', v_kode, v_subtotal, v_jumlah, v_harga;
    end if;
    select nama into v_nama from barang where kode = v_kode;
    if not found then
      raise exception 'Barang % tidak ditemukan', v_kode;
    end if;

    v_total := v_total + v_subtotal;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'kode', v_kode, 'nama', v_nama, 'jumlah', v_jumlah, 'harga', v_harga, 'subtotal', v_subtotal));
    v_desk := v_desk || case when v_desk = '' then '' else ', ' end || v_nama || ' ×' || v_jumlah;
  end loop;

  if coalesce(p_sudah_datang, true) then
    v_items := pembelian_masukkan_stok(v_id, v_items, p_waktu);
  end if;

  if p_status = 'Hutang' then
    insert into hutang_supplier (nama_supplier, tanggal, deskripsi, nominal, bulan)
    values (v_supplier, p_tanggal, 'Pembelian: ' || v_desk, v_total, to_char(p_tanggal, 'YYYY-MM'))
    returning id into v_hutang;
  end if;

  insert into pembelian (id, tanggal, bulan, nama_supplier, items, total, status_bayar, hutang_supplier_id,
                         waktu_restock, status_barang, tanggal_terima)
  values (v_id, p_tanggal, to_char(p_tanggal, 'YYYY-MM'), v_supplier, v_items, v_total, p_status, v_hutang,
          case when coalesce(p_sudah_datang, true) then p_waktu end,
          case when coalesce(p_sudah_datang, true) then 'Diterima' else 'Dipesan' end,
          case when coalesce(p_sudah_datang, true) then p_tanggal end);

  return v_id;
end;
$$;

