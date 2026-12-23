// Pelunasan transaksi yang belum lunas — dipakai bareng di 🛒 Transaksi (jendela ✏️ Ubah) dan di
// daftar ⏳ Belum Dibayar (Beranda & Laporan). Logikanya cuma di sini, supaya hasilnya selalu sama
// (termasuk poin yang baru masuk pas transaksi jadi lunas).
import { useState } from 'react'
import { useRiwayatMutations } from '../../hooks/useRiwayat'
import { hitungPoinDidapat, tambahMasaBerlaku } from '../../hooks/usePoin'
import { rapikanHP } from '../../lib/whatsapp'
import { formatRupiah } from '../../lib/format'

export const CARA_BAYAR = ['Tunai', 'QRIS', 'Transfer', 'Kartu Debit', 'Kartu Kredit']
export function ikonCaraBayar(c) {
  return c === 'Tunai' ? '💵' : c === 'QRIS' ? '📱' : c === 'Transfer' ? '🏦' : c === 'Kartu Debit' ? '🏧' : '💳'
}

function hariIniISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// catat(r, nominal, caraBayar) → simpan pembayaran; kalau transaksi jadi lunas, poinnya ikut masuk —
// semuanya SATU langkah database (catat_pelunasan). Mengembalikan sisa bayar yang baru.
// Error dilempar ke pemanggil (buat ditampilkan).
export function useCatatPelunasan() {
  const { catatPelunasan } = useRiwayatMutations()
  return async function catat(r, nominal, caraBayar) {
    const hariIni = hariIniISO()
    let hasil
    try {
      hasil = await catatPelunasan(r.id, r.sisaBayar || 0, nominal, caraBayar, {
        nomor_hp: rapikanHP(r.nomorHP) || null,
        nama: r.namaPelanggan,
        tanggal: hariIni,
        didapat: hitungPoinDidapat(r.totalBayar),
        kadaluarsa: tambahMasaBerlaku(hariIni),
      })
    } catch (err) {
      if (!/failed to fetch|load failed|networkerror|network request failed/i.test(err?.message || '')) throw err
      // Koneksi putus: bisa jadi database SUDAH mencatat, cuma jawabannya nggak sampai. Data di layar
      // sengaja TIDAK diambil ulang di sini: kalau tombol ditekan lagi, database membandingkan dengan sisa
      // bayar yang lama → kalau ternyata sudah tercatat, ditolak (berubah) dan nggak tercatat dua kali.
      throw new Error('koneksi internet bermasalah. Pembayaran mungkin sudah tercatat — tekan lagi untuk memastikan (aman, nggak akan tercatat dua kali).')
    }
    if (hasil.berubah) {
      // Sisa bayar di database sudah beda dari yang tampil → mungkin pelunasan ini SUDAH tercatat
      // (ditekan ulang setelah koneksi putus) atau dicatat dari HP lain. Nggak ada yang diubah.
      throw new Error(
        `Pembayaran TIDAK dicatat — sisa bayar transaksi ini sudah berubah (sekarang ${formatRupiah(hasil.sisa_bayar || 0)}). ` +
          'Mungkin sudah tercatat sebelumnya. Cek lagi sebelum mencatat ulang.',
      )
    }
    return hasil.sisa_bayar || 0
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
