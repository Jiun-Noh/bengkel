import { useQuery } from '@tanstack/react-query'
import { ambilSemuaBaris } from '../lib/supabaseClient'
import { rapikanHP } from '../lib/whatsapp'

export const RUPIAH_PER_KELIPATAN_POIN = 50000
export const POIN_PER_KELIPATAN = 2
export const NILAI_RUPIAH_PER_POIN = 1000
export const MIN_POIN_PAKAI = 100

function kolomPoinKeInternal(row) {
  return {
    id: row.id,
    nomorHP: row.nomor_hp,
    nama: row.nama,
    tanggal: row.tanggal,
    jenis: row.jenis,
    jumlah: row.jumlah,
    sisa: row.sisa,
    kadaluarsa: row.kadaluarsa,
    riwayatId: row.riwayat_id,
  }
}

export function usePoinLedgerQuery(enabled) {
  return useQuery({
    queryKey: ['poin_ledger'],
    queryFn: async () => (await ambilSemuaBaris('poin_ledger', ['tanggal', 'id'])).map(kolomPoinKeInternal),
    enabled,
  })
}

// Saldo poin yang masih berlaku (belum kadaluarsa) buat satu nomor HP.
export function hitungSaldoPoin(ledger, nomorHP, tanggalAcuanISO) {
  const hp = rapikanHP(nomorHP)
  if (!hp) return 0
  return ledger
    .filter((l) => rapikanHP(l.nomorHP) === hp && l.jenis === 'earn' && l.kadaluarsa >= tanggalAcuanISO)
    .reduce((s, l) => s + (l.sisa || 0), 0)
}

// Poin ditulis ke poin_ledger oleh fungsi database (simpan_transaksi, catat_pelunasan, klaim_poin,
// hapus_transaksi). Aturan poinnya (berapa didapat, masa berlaku) tetap di sini dan dikirim ke sana.
export function hitungPoinDidapat(totalBayar) {
  return Math.floor((totalBayar || 0) / RUPIAH_PER_KELIPATAN_POIN) * POIN_PER_KELIPATAN
}

export const MASA_BERLAKU_POIN_TAHUN = 2 // lama berlaku poin sejak tanggal diperoleh

export function tambahMasaBerlaku(tanggalISO) {
  const [y, m, d] = tanggalISO.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  dt.setFullYear(dt.getFullYear() + MASA_BERLAKU_POIN_TAHUN)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}
