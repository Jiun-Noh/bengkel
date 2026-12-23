import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ambilSemuaBaris, db } from '../lib/supabaseClient'

export function kolomRiwayatKeInternal(row) {
  return {
    id: row.id,
    noTransaksi: row.no_transaksi,
    tgl: row.tgl,
    namaPelanggan: row.nama_pelanggan,
    nomorHP: row.nomor_hp,
    platKendaraan: row.plat_kendaraan,
    jenisMotor: row.jenis_motor,
    namaJasa: row.nama_jasa,
    namaMekanik: row.nama_mekanik,
    mekanikItems: row.mekanik_items || [],
    biayaJasa: row.biaya_jasa,
    jasaItems: row.jasa_items || [],
    items: row.items || [],
    totalBarang: row.total_barang,
    modalKeluar: row.modal_keluar,
    labaBarang: row.laba_barang,
    totalBayar: row.total_bayar,
    caraBayar: row.cara_bayar,
    uangdibayarkan: row.uangdibayarkan,
    sisaBayar: row.sisa_bayar,
    poinDidapat: row.poin_didapat || 0,
    poinDigunakan: row.poin_digunakan || 0,
    diskonPoin: row.diskon_poin || 0,
  }
}

export function useRiwayatQuery(enabled) {
  return useQuery({
    queryKey: ['riwayat'],
    queryFn: async () => (await ambilSemuaBaris('riwayat', ['created_at', 'id'], true)).map(kolomRiwayatKeInternal),
    enabled,
  })
}

export function useRiwayatMutations() {
  const queryClient = useQueryClient()
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['riwayat'] })

  async function ubahRiwayat(id, kolom) {
    const { error } = await db.from('riwayat').update(kolom).eq('id', id)
    if (error) throw error
    await invalidate()
  }

  // Simpan transaksi baru dalam SATU langkah database (riwayat + stok + poin; semua jadi atau semua
  // batal) — lihat sql/migrasi_transaksi_atomik.sql. `baris.id` dibuat aplikasi: kalau dipanggil ulang
  // dengan id yang sama (koneksi putus setelah tersimpan), database cuma mengembalikan yang sudah ada.
  async function simpanTransaksi(baris, poin) {
    const { data, error } = await db.rpc('simpan_transaksi', { p_riwayat: baris, p_poin: poin })
    if (error) throw error
    await segarkanTerkait()
    return kolomRiwayatKeInternal(data)
  }

  // Hapus transaksi dalam SATU langkah database (poin dibatalkan, riwayat dihapus, stok dikembalikan).
  // Hasil: { terhapus, items, barang_terlewat } — terhapus false = memang sudah tidak ada.
  async function hapusTransaksi(id, tanggalISO, kadaluarsaISO) {
    const { data, error } = await db.rpc('hapus_transaksi', { p_id: id, p_tanggal: tanggalISO, p_kadaluarsa: kadaluarsaISO })
    if (error) throw error
    await segarkanTerkait()
    return data
  }

  // Catat pelunasan dalam SATU langkah database (sisa bayar + poin kalau baru lunas) —
  // lihat sql/migrasi_pelunasan_atomik.sql. Hasil: baris riwayat + { berubah, poin_masuk }.
  // berubah = true → sisa bayar di database sudah beda dari yang dilihat (mis. sudah tercatat
  // sebelumnya) → tidak ada yang diubah.
  async function catatPelunasan(id, sisaSebelum, nominal, caraBayar, poin) {
    const { data, error } = await db.rpc('catat_pelunasan', {
      p_id: id, p_sisa_sebelum: sisaSebelum, p_nominal: nominal, p_cara_bayar: caraBayar, p_poin: poin,
    })
    if (error) throw error
    await segarkanTerkait()
    return data
  }

  // Klaim poin susulan (pasang No. HP + poin kalau sudah lunas) dalam SATU langkah database.
  // Hasil: baris riwayat + { sudah_ada, poin_masuk }.
  async function klaimPoin(id, hp, nama, poin) {
    const { data, error } = await db.rpc('klaim_poin', { p_id: id, p_hp: hp, p_nama: nama, p_poin: poin })
    if (error) throw error
    await segarkanTerkait()
    return data
  }

  // Transaksi mengubah riwayat, stok barang & poin sekaligus → ambil ulang ketiganya (paralel, sekali)
  const segarkanTerkait = () =>
    Promise.all(['riwayat', 'barang', 'poin_ledger'].map((k) => queryClient.invalidateQueries({ queryKey: [k] }))).catch(() => {})

  return { simpanTransaksi, hapusTransaksi, catatPelunasan, klaimPoin, ubahRiwayat }
}
