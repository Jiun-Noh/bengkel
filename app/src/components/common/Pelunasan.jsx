// Pelunasan transaksi yang belum lunas — dipakai bareng di 🛒 Transaksi (jendela ✏️ Ubah) dan di
// daftar ⏳ Belum Dibayar (Beranda & Laporan). Logikanya cuma di sini, supaya hasilnya selalu sama
// (termasuk poin yang baru masuk pas transaksi jadi lunas).
import { useState } from 'react'
import { useRiwayatMutations } from '../../hooks/useRiwayat'
import { usePoinMutations } from '../../hooks/usePoin'
import { formatRupiah } from '../../lib/format'

export const CARA_BAYAR = ['Tunai', 'QRIS', 'Transfer', 'Kartu Debit', 'Kartu Kredit']
export function ikonCaraBayar(c) {
  return c === 'Tunai' ? '💵' : c === 'QRIS' ? '📱' : c === 'Transfer' ? '🏦' : c === 'Kartu Debit' ? '🏧' : '💳'
}

function hariIniISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// catat(r, nominal, caraBayar) → simpan pembayaran; kalau transaksi jadi lunas, poinnya dikreditkan.
// Mengembalikan sisa bayar yang baru. Error dilempar ke pemanggil (buat ditampilkan).
export function useCatatPelunasan() {
  const { ubahRiwayat } = useRiwayatMutations()
  const { earnPoinSaatLunas } = usePoinMutations()
  return async function catat(r, nominal, caraBayar) {
    const uangBaru = (r.uangdibayarkan || 0) + nominal
    const sisaSebelum = r.sisaBayar || 0
    const sisaBaru = Math.max(0, sisaSebelum - nominal)
    await ubahRiwayat(r.id, { uangdibayarkan: uangBaru, sisa_bayar: sisaBaru, cara_bayar: caraBayar })
    // Poin baru dikreditkan pas transaksi ini LUNAS buat pertama kalinya (belum lunas → lunas).
    if (sisaSebelum > 0 && sisaBaru <= 0) {
      await earnPoinSaatLunas({
        nomorHP: r.nomorHP,
        nama: r.namaPelanggan,
        tanggalISO: hariIniISO(),
        riwayatId: r.id,
        totalBayarSetelahDiskon: r.totalBayar,
      })
    }
    return sisaBaru
  }
}

export function pesanPelunasan(nominal, caraBayar, sisaBaru) {
  return `✅ Pembayaran dicatat!\nDibayar: ${formatRupiah(nominal)} (${caraBayar})\nSisa sekarang: ${formatRupiah(sisaBaru)}`
}

// Kotak isian pelunasan (oranye). onCatat(nominal, caraBayar) dipanggil kalau nominal > 0.
export function FormPelunasan({ data, onCatat, judul = '💰 Catat Pelunasan' }) {
  const [nominal, setNominal] = useState(data.sisaBayar || 0)
  // Cara bayar cuma bisa diganti selama transaksi BELUM LUNAS (dicatat bareng pelunasan).
  const [caraBayar, setCaraBayar] = useState(data.caraBayar || 'Tunai')
  const [menyimpan, setMenyimpan] = useState(false)
  return (
    <div style={{ background: '#fff7ed', border: '1.5px solid #fdba74', borderRadius: 10, padding: '10px 12px', marginBottom: 18 }}>
      <h4 style={{ marginTop: 0 }}>{judul}</h4>
      <p style={{ marginTop: 0 }}>
        Sisa bayar saat ini: <strong style={{ color: '#c2410c' }}>{formatRupiah(data.sisaBayar)}</strong>
      </p>
      <div className="field">
        <label>Uang Pelunasan</label>
        <input type="number" min="0" value={nominal} onChange={(e) => setNominal(e.target.value)} />
      </div>
      <div className="field">
        <label>💳 Cara Pembayaran</label>
        <div className="row">
          {CARA_BAYAR.map((c) => (
            <label key={c} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="radio"
                name={'caraBayarPelunasan-' + data.id}
                checked={caraBayar === c}
                onChange={() => setCaraBayar(c)}
                style={{ width: 'auto', minHeight: 'auto' }}
              />
              {ikonCaraBayar(c)} {c}
            </label>
          ))}
        </div>
        {caraBayar !== (data.caraBayar || 'Tunai') && (
          <p style={{ fontSize: 12, color: '#888', marginTop: 4 }}>
            ⓘ Cara bayar transaksi ini akan diganti dari {data.caraBayar || 'Tunai'} ke {caraBayar}.
          </p>
        )}
      </div>
      <button
        className="btn btn-block btn-blue"
        disabled={menyimpan}
        onClick={async () => {
          const n = parseInt(nominal, 10) || 0
          if (n <= 0) return
          setMenyimpan(true)
          try {
            await onCatat(n, caraBayar)
          } finally {
            setMenyimpan(false)
          }
        }}
      >
        {menyimpan ? 'Menyimpan…' : '💰 Catat Pelunasan'}
      </button>
    </div>
  )
}
