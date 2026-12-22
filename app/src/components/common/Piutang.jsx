// Piutang pelanggan (transaksi yang belum dibayar penuh): hitungan + popup daftar dengan tombol
// 💬 WA (tagih) & 💰 Lunasi (catat pelunasan langsung dari sini). Dipakai di Laporan dan Dashboard (pemilik).
import { useState } from 'react'
import Modal from './Modal'
import { FormPelunasan, useCatatPelunasan, pesanPelunasan } from './Pelunasan'
import { useUI } from '../../contexts/UIContext'
import { formatRupiah } from '../../lib/format'
import { SHOP } from '../../lib/shopInfo'
import { nomorWhatsApp } from '../../lib/whatsapp'

function ambilTanggalDariTeks(tgl) {
  if (!tgl) return null
  const p = tgl.split(' ')[0].split('/')
  if (p.length !== 3) return null
  return new Date(p[2], p[1] - 1, p[0])
}

// Transaksi yang belum dibayar penuh (sisa_bayar > 0) — bulan `bulan` (YYYY-MM) & bulan-bulan lain
// (piutang bulan lalu yang belum lunas nggak kelihatan di angka bulan ini, jadi dipisah). Paling lama dulu.
export function hitungPiutang(riwayat, bulan) {
  const semua = riwayat
    .filter((r) => (r.sisaBayar || 0) > 0)
    .map((r) => {
      const t = ambilTanggalDariTeks(r.tgl)
      const bln = t ? t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') : ''
      return { ...r, _waktu: t ? t.getTime() : 0, _bulan: bln }
    })
    .sort((a, b) => a._waktu - b._waktu) // paling lama dulu = paling perlu ditagih
  const bulanIni = semua.filter((r) => r._bulan === bulan)
  const lain = semua.filter((r) => r._bulan !== bulan)
  return {
    bulanIni,
    lain,
    totalLain: lain.reduce((s, r) => s + r.sisaBayar, 0),
    jumlahSemua: semua.length,
    totalSemua: semua.reduce((s, r) => s + r.sisaBayar, 0),
  }
}

// Dipakai juga di 🛒 Riwayat (filter ⏳ Belum Lunas): tombol 💬 WA kirim pesan tagihan, bukan nota.
export function linkTagihWA(r) {
  const nomor = nomorWhatsApp(r.nomorHP)
  if (!nomor) return null
  const nama = (r.namaPelanggan || '').trim()
  const sapaan = !nama || ['-', 'UMUM', 'UNKNOWN'].includes(nama.toUpperCase()) ? 'Kak' : `Kak ${nama}`
  const tanggal = (r.tgl || '').split(' ')[0]
  const pesan =
    `Halo ${sapaan}, salam dari ${SHOP.nama} 🙏\n` +
    `Mau mengingatkan, servis tanggal ${tanggal}${r.platKendaraan ? ` (${r.platKendaraan})` : ''} masih ada sisa pembayaran ${formatRupiah(r.sisaBayar)}.\n` +
    `Bisa dibayar tunai di bengkel, QRIS, atau transfer. Terima kasih banyak 🙏`
  return `https://wa.me/${nomor}?text=${encodeURIComponent(pesan)}`
}

function BarisPiutang({ r, onLunasi }) {
  const wa = linkTagihWA(r)
  const dibayar = Math.max(0, (r.totalBayar || 0) - (r.sisaBayar || 0))
  return (
    <div style={{ borderTop: '1px solid #eee', padding: '8px 0' }}>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <b>{r.tgl}</b>
          {r.noTransaksi && <small style={{ color: '#888' }}> · {r.noTransaksi}</small>}
          <div>
            {r.namaPelanggan || '-'}
            {r.platKendaraan && <span style={{ color: '#666' }}> · {r.platKendaraan}</span>}
          </div>
          <small style={{ color: '#666' }}>
            Total {formatRupiah(r.totalBayar)} · Dibayar {formatRupiah(dibayar)}
            {r.nomorHP && r.nomorHP !== '-' && <> · 📱 {r.nomorHP}</>}
          </small>
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <b className="merah" style={{ whiteSpace: 'nowrap' }}>{formatRupiah(r.sisaBayar)}</b>
          <div style={{ marginTop: 4, display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
            {wa && (
              <a className="btn btn-sm" href={wa} target="_blank" rel="noreferrer" style={{ background: '#25d366', textDecoration: 'none' }} title="Tagih lewat WhatsApp">
                💬 WA
              </a>
            )}
            <button type="button" className="btn btn-sm btn-orange" onClick={() => onLunasi(r)} title="Catat pelunasan">
              💰 Lunasi
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function ModalBelumDibayar({ piutang, labelBulanIni, onClose }) {
  const { notify } = useUI()
  const catatPelunasan = useCatatPelunasan()
  const [dilunasi, setDilunasi] = useState(null) // transaksi yang lagi dicatat pelunasannya
  const totalIni = piutang.bulanIni.reduce((s, r) => s + r.sisaBayar, 0)

  // Jendela pelunasan menggantikan daftar sebentar; selesai/← Kembali → balik ke daftar.
  if (dilunasi) {
    const nama = (dilunasi.namaPelanggan || '').trim()
    return (
      <Modal title={`💰 Pelunasan${nama && nama !== '-' ? ' — ' + nama : ''}`} onClose={onClose}>
        <button type="button" className="btn btn-sm btn-outline" style={{ marginBottom: 10 }} onClick={() => setDilunasi(null)}>
          ← Kembali ke daftar
        </button>
        <p style={{ fontSize: 13, color: '#555', marginTop: 0 }}>
          📅 {dilunasi.tgl}
          {dilunasi.platKendaraan && dilunasi.platKendaraan !== '-' && <> · {dilunasi.platKendaraan}</>}
          <br />
          Total {formatRupiah(dilunasi.totalBayar)} · Dibayar {formatRupiah(Math.max(0, (dilunasi.totalBayar || 0) - (dilunasi.sisaBayar || 0)))}
        </p>
        <FormPelunasan
          key={dilunasi.id}
          data={dilunasi}
          onCatat={async (nominal, caraBayar) => {
            try {
              const sisaBaru = await catatPelunasan(dilunasi, nominal, caraBayar)
              notify(pesanPelunasan(nominal, caraBayar, sisaBaru))
              setDilunasi(null)
            } catch (err) {
              notify('❌ Gagal menyimpan ke cloud: ' + err.message, 'error')
            }
          }}
        />
      </Modal>
    )
  }

  return (
    <Modal title={`⏳ Belum Dibayar — ${labelBulanIni}`} onClose={onClose}>
      {piutang.bulanIni.length === 0 ? (
        <p style={{ color: '#888', textAlign: 'center' }}>✅ Semua transaksi bulan ini sudah lunas</p>
      ) : (
        <>
          {piutang.bulanIni.map((r) => <BarisPiutang key={r.id} r={r} onLunasi={setDilunasi} />)}
          <p style={{ fontWeight: 700, borderTop: '2px solid #ddd', paddingTop: 8 }}>
            Total sisa: {formatRupiah(totalIni)} ({piutang.bulanIni.length} transaksi)
          </p>
        </>
      )}

      {piutang.lain.length > 0 && (
        <>
          <h4 style={{ margin: '16px 0 4px', color: '#c2410c' }}>
            📅 Bulan lain yang belum lunas — {piutang.lain.length} transaksi · {formatRupiah(piutang.totalLain)}
          </h4>
          {piutang.lain.map((r) => <BarisPiutang key={r.id} r={r} onLunasi={setDilunasi} />)}
        </>
      )}

      <p style={{ fontSize: 12, color: '#888', marginTop: 12 }}>
        ⓘ 💰 Lunasi = catat pembayaran langsung dari sini. 💬 WA membuka WhatsApp dengan pesan pengingat (bisa diedit dulu sebelum dikirim).
      </p>
    </Modal>
  )
}

