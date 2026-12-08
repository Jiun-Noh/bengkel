// Piutang pelanggan (transaksi yang belum dibayar penuh): hitungan + popup daftar dengan tombol 💬 WA.
// Dipakai di Laporan dan Dashboard (pemilik).
import Modal from './Modal'
import { formatRupiah } from '../../lib/format'
import { SHOP } from '../../lib/shopInfo'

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

// Nomor HP Indonesia → format wa.me (62…). null kalau bukan nomor yang masuk akal.
function nomorWhatsApp(hp) {
  let d = (hp || '').replace(/\D/g, '')
  if (d.startsWith('0')) d = '62' + d.slice(1)
  else if (d.startsWith('8')) d = '62' + d
  return /^62\d{8,13}$/.test(d) ? d : null
}

function linkTagihWA(r) {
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

function BarisPiutang({ r }) {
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
          {wa && (
            <div style={{ marginTop: 4 }}>
              <a className="btn btn-sm" href={wa} target="_blank" rel="noreferrer" style={{ background: '#25d366', textDecoration: 'none' }}>
                💬 WA
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function ModalBelumDibayar({ piutang, labelBulanIni, onClose }) {
  const totalIni = piutang.bulanIni.reduce((s, r) => s + r.sisaBayar, 0)
  return (
    <Modal title={`⏳ Belum Dibayar — ${labelBulanIni}`} onClose={onClose}>
      {piutang.bulanIni.length === 0 ? (
        <p style={{ color: '#888', textAlign: 'center' }}>✅ Semua transaksi bulan ini sudah lunas</p>
      ) : (
        <>
          {piutang.bulanIni.map((r) => <BarisPiutang key={r.id} r={r} />)}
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
          {piutang.lain.map((r) => <BarisPiutang key={r.id} r={r} />)}
        </>
      )}

      <p style={{ fontSize: 12, color: '#888', marginTop: 12 }}>
        ⓘ Pelunasan dicatat di 🛒 Transaksi → Riwayat Penjualan → ✏️ Ubah. Tombol 💬 WA membuka WhatsApp dengan pesan pengingat (bisa diedit dulu sebelum dikirim).
      </p>
    </Modal>
  )
}

