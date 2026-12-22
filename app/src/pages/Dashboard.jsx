import { useEffect, useMemo, useState } from 'react'
import { useBarangQuery } from '../hooks/useBarang'
import { useRiwayatQuery } from '../hooks/useRiwayat'
import { usePembelianQuery } from '../hooks/usePembelian'
import { useStaffQuery } from '../hooks/useStaff'
import { useAbsensiQuery } from '../hooks/useAbsensi'
import { useAuth } from '../contexts/AuthContext'
import { formatRupiah } from '../lib/format'
import { ModalBelumDibayar, hitungPiutang } from '../components/common/Piutang'
import { linkWhatsApp } from '../lib/whatsapp'
import { SHOP } from '../lib/shopInfo'

// 🚨 Perlu Restock — dasar hitungan (pemilik belanja sendiri ke grosir, barang bisa datang hari itu juga):
const HARI_DATA_JUAL = 30 // laju jual dihitung dari penjualan 30 hari terakhir
const HARI_MIN_DATA = 7 // barang baru: minimal dibagi 7 hari, biar laku 1–2 hari pertama nggak dibesar-besarkan
const HARI_TAMPIL = 7 // tampil kalau perkiraan habis ≤ 7 hari lagi
const HARI_TARGET_BELI = 14 // saran beli = cukup untuk 14 hari
const MAKS_TAMPIL = 5 // sisanya lewat tombol "▼ Lihat semua"
const MAKS_TERLARIS = 20 // Paling Laku: 5 tampil, bisa dibuka sampai 20

// 🔔 Waktunya ganti oli — pelanggan yang ganti oli mesin terakhir 60–150 hari lalu (lebih lama dari itu
// kemungkinan sudah servis di tempat lain). Cuma yang punya nomor WA.
const HARI_GANTI_OLI = 60
const HARI_MAKS_INGATKAN = 150
const KUNCI_SUDAH_DIINGATKAN = 'bengkel.oliDiingatkan' // { kunciPelanggan: 'YYYY-MM-DD' } — per HP ini

const NAMA_HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
const BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

const pad2 = (n) => String(n).padStart(2, '0')
const isoTanggal = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`

// "Hari ini" yang ikut ganti kalau aplikasi dibiarkan terbuka lewat tengah malam.
function useHariIni() {
  const [hari, setHari] = useState(() => isoTanggal(new Date()))
  useEffect(() => {
    const id = setInterval(() => {
      const h = isoTanggal(new Date())
      setHari((lama) => (lama === h ? lama : h))
    }, 60000)
    return () => clearInterval(id)
  }, [])
  return hari
}

// Pemilik lihat angka uang (omset, piutang, pesanan); karyawan cuma yang berhubungan dengan kerjaan.
export default function Dashboard({ onNavigate }) {
  const { profil } = useAuth()
  const pemilik = profil?.peran === 'pemilik'
  const { data: barang = [] } = useBarangQuery(true)
  const { data: riwayat = [] } = useRiwayatQuery(true)
  const { data: staffList = [] } = useStaffQuery(true)
  const { data: daftarAbsensi = [] } = useAbsensiQuery(true)
  // Pembelian cuma bisa dibaca pemilik (RLS) — di HP karyawan dianggap nggak ada pesanan.
  const { data: pembelian = [] } = usePembelianQuery(pemilik)

  const hariIni = useHariIni()
  const [bukaPiutang, setBukaPiutang] = useState(false)
  const tglHariIni = new Date(hariIni + 'T00:00:00')

  const transaksiHariIni = useMemo(() => riwayat.filter((r) => isoTanggal(ambilTanggalDariTeks(r.tgl) || new Date(0)) === hariIni), [riwayat, hariIni])
  const omset = useMemo(() => (pemilik ? hitungOmsetBanding(riwayat, hariIni) : null), [pemilik, riwayat, hariIni])
  const terlaris = useMemo(() => hitungTerlaris(riwayat, barang, hariIni), [riwayat, barang, hariIni])
  const perluRestock = useMemo(() => hitungPerluRestock(barang, riwayat, pembelian, hariIni), [barang, riwayat, pembelian, hariIni])
  const kehadiran = useMemo(() => hitungKehadiran(staffList, daftarAbsensi, hariIni), [staffList, daftarAbsensi, hariIni])
  const kerjaMekanik = useMemo(() => hitungKerjaMekanik(transaksiHariIni), [transaksiHariIni])
  const piutang = useMemo(() => (pemilik ? hitungPiutang(riwayat, hariIni.slice(0, 7)) : null), [pemilik, riwayat, hariIni])
  const pesanan = useMemo(() => {
    const d = pembelian.filter((p) => p.statusBarang === 'Dipesan')
    return { jumlah: d.length, total: d.reduce((s, p) => s + p.total, 0) }
  }, [pembelian])

  // Karyawan: jumlah pekerjaan dia sendiri hari ini (dari akun yang terhubung ke data Staff)
  const namaSaya = staffList.find((s) => s.kode === profil?.staffKode)?.nama
  const kerjaSaya = namaSaya ? kerjaMekanik.find((x) => x.nama === namaSaya)?.jumlah || 0 : null

  const keRestock = () => onNavigate?.('stok', pemilik ? 'pembelian' : 'barang')

  const [sudahDiingatkan, setSudahDiingatkan] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(KUNCI_SUDAH_DIINGATKAN) || '{}') || {}
    } catch {
      return {}
    }
  })
  function tandaiDiingatkan(kunci) {
    setSudahDiingatkan((lama) => {
      const baru = { ...lama, [kunci]: hariIni }
      try { localStorage.setItem(KUNCI_SUDAH_DIINGATKAN, JSON.stringify(baru)) } catch { /* abaikan */ }
      return baru
    })
  }
  const waktunyaOli = useMemo(() => hitungWaktunyaGantiOli(riwayat, hariIni), [riwayat, hariIni])

  return (
    <div>
      <p style={{ textAlign: 'center', color: '#888', fontSize: 13, margin: '0 0 14px' }}>
        {NAMA_HARI[tglHariIni.getDay()]}, {tglHariIni.getDate()} {BULAN_PANJANG[tglHariIni.getMonth()]} {tglHariIni.getFullYear()}
      </p>

      <div className="summary-grid">
        {pemilik ? (
          <KartuAtas warna="#27ae60" label="💰 Omset Hari Ini" nilai={formatRupiah(omset.hariIni)} sub={<Banding omset={omset} />} />
        ) : (
          <KartuAtas
            warna="#27ae60"
            label="🔧 Kerjaanku Hari Ini"
            nilai={kerjaSaya == null ? '—' : `${kerjaSaya} kerjaan`}
            sub={kerjaSaya == null ? 'akun belum terhubung ke data Staff' : null}
          />
        )}
        <KartuAtas warna="#3498db" label="📊 Transaksi Hari Ini" nilai={transaksiHariIni.length} onClick={() => onNavigate?.('transaksi', 'riwayat-hari-ini')} />
        <KartuAtas warna="#e74c3c" label="🚨 Perlu Restock" nilai={`${perluRestock.length} item`} onClick={keRestock} />
        {pemilik ? (
          <KartuAtas
            warna="#c2410c"
            label="⏳ Belum Dibayar"
            nilai={formatRupiah(piutang.totalSemua)}
            sub={piutang.jumlahSemua > 0 ? `${piutang.jumlahSemua} transaksi · ketuk buat tagih / lunasi` : 'semua lunas ✅'}
            onClick={() => setBukaPiutang(true)}
          />
        ) : (
          <KartuAtas
            warna="#8e44ad"
            label="👥 Hadir Hari Ini"
            nilai={`${kehadiran.hadir.length}/${kehadiran.wajib}`}
            onClick={() => onNavigate?.('absensi')}
          />
        )}
      </div>

      {pemilik && pesanan.jumlah > 0 && (
        <button
          type="button"
          onClick={() => onNavigate?.('stok', 'pembelian-riwayat')}
          style={{
            display: 'block', width: '100%', textAlign: 'left', margin: '0 0 12px', padding: '10px 12px',
            background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: 8, color: '#6d28d9', fontSize: 13, cursor: 'pointer',
          }}
        >
          ⏳ <b>{pesanan.jumlah} pesanan</b> belum datang ({formatRupiah(pesanan.total)}) — ketuk buat ✅ Terima barang ›
        </button>
      )}

      <div className="card">
        <h3 style={{ marginBottom: 4 }}>🚨 Perlu Restock Segera</h3>
        <p style={{ fontSize: 12, color: '#888', margin: '0 0 8px' }}>
          ⓘ Urut dari yang paling cepat habis, dihitung dari rata-rata penjualan {HARI_DATA_JUAL} hari terakhir. Saran beli = cukup untuk ±{HARI_TARGET_BELI} hari.
        </p>
        <DaftarPerluRestock data={perluRestock} />
        {perluRestock.length > 0 && (
          <button type="button" className="btn btn-sm btn-blue" style={{ marginTop: 10 }} onClick={keRestock}>
            {pemilik ? '🛒 Buka Pembelian' : '🗂️ Buka Katalog'}
          </button>
        )}
      </div>

      <div className="card">
        <h3 style={{ marginBottom: 8 }}>👥 Kehadiran &amp; Kerjaan Hari Ini</h3>
        <Kehadiran data={kehadiran} />
        <div style={{ marginTop: 10 }}>
          <b style={{ fontSize: 13 }}>🔧 Kerjaan per mekanik</b>
          {kerjaMekanik.length === 0 ? (
            <div style={{ color: '#888', fontSize: 13, marginTop: 4 }}>Belum ada transaksi dengan mekanik hari ini.</div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {kerjaMekanik.map((x) => (
                <span
                  key={x.nama}
                  className="badge"
                  style={{ background: x.nama === namaSaya ? '#dbeafe' : '#f1f5f9', color: '#1e293b', fontSize: 13, padding: '4px 10px' }}
                >
                  {x.nama} <b>{x.jumlah}</b>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginBottom: 4 }}>🔔 Waktunya Ganti Oli</h3>
        <p style={{ fontSize: 12, color: '#888', margin: '0 0 8px' }}>
          ⓘ Pelanggan yang terakhir ganti oli di sini {HARI_GANTI_OLI}–{HARI_MAKS_INGATKAN} hari lalu. Ketuk 💬 buat kirim pengingat lewat WhatsApp.
        </p>
        <DaftarGantiOli data={waktunyaOli} sudahDiingatkan={sudahDiingatkan} onKirim={tandaiDiingatkan} />
      </div>

      <div className="card">
        <h3 style={{ marginBottom: 4 }}>🔥 Paling Laku — {HARI_DATA_JUAL} Hari Terakhir</h3>
        {terlaris.length === 0 ? (
          <div style={{ color: '#666' }}>Belum ada penjualan barang {HARI_DATA_JUAL} hari terakhir</div>
        ) : (
          <DaftarTerlaris data={terlaris} pemilik={pemilik} />
        )}
      </div>

      {bukaPiutang && piutang && (
        <ModalBelumDibayar
          piutang={piutang}
          labelBulanIni={`${BULAN_PANJANG[tglHariIni.getMonth()]} ${tglHariIni.getFullYear()}`}
          onClose={() => setBukaPiutang(false)}
        />
      )}
    </div>
  )
}

function KartuAtas({ warna, label, nilai, sub, onClick }) {
  const isi = (
    <>
      <div className="summary-label">{label}</div>
      <div className="summary-value" style={{ overflowWrap: 'anywhere' }}>{nilai}</div>
      {sub && <div style={{ fontSize: 11, color: '#888', marginTop: 2 }}>{sub}</div>}
      {onClick && <span style={{ position: 'absolute', right: 10, top: 10, color: '#bbb' }}>›</span>}
    </>
  )
  const gaya = { borderLeftColor: warna, position: 'relative' }
  if (!onClick) return <div className="summary-card" style={gaya}>{isi}</div>
  return (
    <button
      type="button"
      className="summary-card"
      onClick={onClick}
      style={{ ...gaya, border: 'none', borderLeft: `4px solid ${warna}`, textAlign: 'left', width: '100%', cursor: 'pointer', font: 'inherit', color: 'inherit', display: 'block' }}
    >
      {isi}
    </button>
  )
}

function Banding({ omset }) {
  const { hariIni, mingguLalu, labelLalu } = omset
  if (mingguLalu <= 0) return hariIni > 0 ? <>vs {labelLalu}: belum ada</> : null
  const pct = Math.round(((hariIni - mingguLalu) / mingguLalu) * 100)
  const warna = pct > 0 ? '#15803d' : pct < 0 ? '#b91c1c' : '#666'
  return (
    <span>
      <b style={{ color: warna }}>{pct > 0 ? '▲' : pct < 0 ? '▼' : '='} {Math.abs(pct)}%</b> vs {labelLalu}
    </span>
  )
}

// Omset hari ini vs hari yang sama minggu lalu SAMPAI JAM YANG SAMA (biar adil waktu hari belum selesai).
function hitungOmsetBanding(riwayat, hariIni) {
  const tgl = new Date(hariIni + 'T00:00:00')
  const lalu = new Date(tgl)
  lalu.setDate(lalu.getDate() - 7)
  const isoLalu = isoTanggal(lalu)
  const skr = new Date()
  const jamSekarang = `${pad2(skr.getHours())}:${pad2(skr.getMinutes())}`
  let hari = 0
  let mingguLalu = 0
  riwayat.forEach((r) => {
    const t = ambilTanggalDariTeks(r.tgl)
    if (!t) return
    const iso = isoTanggal(t)
    if (iso === hariIni) hari += r.totalBayar || 0
    else if (iso === isoLalu) {
      const jam = (r.tgl.split(' ')[1] || '00:00').slice(0, 5)
      if (jam <= jamSekarang) mingguLalu += r.totalBayar || 0
    }
  })
  return { hariIni: hari, mingguLalu, labelLalu: `${NAMA_HARI[lalu.getDay()]} lalu s/d jam ini` }
}

// Paling laku 30 hari terakhir, dijumlah per KODE barang (nama bisa berubah). Transaksi lama tanpa kode
// dicocokkan lewat nama. Nama yang ditampilkan = nama terbaru di Katalog.
function hitungTerlaris(riwayat, barang, hariIni) {
  const batas = new Date(hariIni + 'T00:00:00')
  batas.setDate(batas.getDate() - (HARI_DATA_JUAL - 1))
  const perKode = Object.fromEntries(barang.map((b) => [b.kode, b]))
  const kodeDariNama = Object.fromEntries(barang.map((b) => [b.nama, b.kode]))
  const hasil = {}
  riwayat.forEach((r) => {
    const t = ambilTanggalDariTeks(r.tgl)
    if (!t || t < batas) return
    ;(r.items || []).forEach((it) => {
      const kode = it.kode || kodeDariNama[it.nama]
      const kunci = kode || 'nama:' + (it.nama || '?')
      const b = perKode[kode]
      const x = (hasil[kunci] ||= { kunci, nama: b?.nama || it.nama || 'Barang', jumlah: 0, penjualan: 0, stok: b ? Number(b.stok) || 0 : null, satuan: b?.satuan || '' })
      x.jumlah += Number(it.jumlah) || 0
      x.penjualan += Number(it.subtotal) || (Number(it.jumlah) || 0) * (Number(it.hargaJual) || 0)
    })
  })
  return Object.values(hasil)
    .filter((x) => x.jumlah > 0)
    .sort((a, b) => b.jumlah - a.jumlah || b.penjualan - a.penjualan)
    .slice(0, MAKS_TERLARIS)
}

// Kehadiran hari ini dari data Absensi. Freelance nggak dihitung "belum absen" (datangnya nggak tiap hari) —
// cuma ikut kalau memang hadir.
function hitungKehadiran(staffList, daftarAbsensi, hariIni) {
  const absenHariIni = Object.fromEntries(daftarAbsensi.filter((a) => a.tanggal === hariIni).map((a) => [a.nama, a]))
  const aktif = staffList.filter(
    (s) => s.aktif && (!s.tanggalMulai || s.tanggalMulai <= hariIni) && (!s.tanggalKeluar || s.tanggalKeluar >= hariIni),
  )
  const hadir = []
  const izin = []
  const belum = []
  aktif.forEach((s) => {
    const a = absenHariIni[s.nama]
    if (!a) {
      if (s.jabatan !== 'Freelance') belum.push(s.nama)
    } else if (a.status === 'Izin' || a.status === 'Tanpa Keterangan') izin.push(`${s.nama} (${a.status})`)
    else hadir.push(a.jamDatang ? `${s.nama} ${a.jamDatang.slice(0, 5)}` : s.nama)
  })
  const wajib = aktif.filter((s) => s.jabatan !== 'Freelance' || absenHariIni[s.nama]).length
  return { hadir, izin, belum, wajib }
}

function Kehadiran({ data }) {
  if (data.wajib === 0) return <div style={{ color: '#888', fontSize: 13 }}>Belum ada data staf aktif.</div>
  const baris = (ikon, judul, isi, warna) =>
    isi.length > 0 && (
      <div style={{ fontSize: 13, marginBottom: 4 }}>
        {ikon} <b style={{ color: warna }}>{judul} ({isi.length}):</b> {isi.join(', ')}
      </div>
    )
  return (
    <div>
      {baris('✅', 'Hadir', data.hadir, '#15803d')}
      {baris('⏳', 'Belum absen', data.belum, '#c2410c')}
      {baris('🟡', 'Tidak masuk', data.izin, '#a16207')}
    </div>
  )
}

// Jumlah transaksi hari ini per mekanik (satu transaksi dikerjakan berdua → dihitung untuk masing-masing).
function hitungKerjaMekanik(transaksiHariIni) {
  const hitung = {}
  transaksiHariIni.forEach((r) => {
    const nama = r.mekanikItems?.length
      ? r.mekanikItems.map((m) => m.nama)
      : (r.namaMekanik || '').split(',').map((x) => x.trim())
    new Set(nama.filter((x) => x && x !== '-')).forEach((n) => { hitung[n] = (hitung[n] || 0) + 1 })
  })
  return Object.entries(hitung)
    .map(([nama, jumlah]) => ({ nama, jumlah }))
    .sort((a, b) => b.jumlah - a.jumlah || a.nama.localeCompare(b.nama))
}

const fmtLaju = (v) => v.toLocaleString('id-ID', { maximumFractionDigits: v < 1 ? 1 : 0 })

// Barang yang diperkirakan habis ≤ HARI_TAMPIL hari lagi, urut dari yang paling cepat habis.
//   laju/hari  = jumlah terjual 30 hari terakhir ÷ 30 (barang baru: ÷ umur barang, min. 7 hari)
//   sisa hari  = (stok + pesanan yang belum datang) ÷ laju/hari
//   saran beli = laju × 14 hari − (stok + pesanan)
// Barang yang 30 hari terakhir nggak laku sama sekali nggak ikut (walau stoknya 0 — nggak mendesak).
// Sisa hari sama (mis. sama-sama Habis = 0 hari) → yang paling laku dulu: makin laku, makin banyak
// pembeli yang kecewa tiap hari barangnya kosong. (Dulu pakai laba/hari → barang mahal yang jarang
// laku bisa nyalip barang laris yang untungnya tipis, mis. minuman.)
function hitungPerluRestock(barang, riwayat, pembelian, hariIniIso) {
  const hariIni = new Date(hariIniIso + 'T00:00:00')
  const batasAwal = new Date(hariIni)
  batasAwal.setDate(batasAwal.getDate() - (HARI_DATA_JUAL - 1))

  const kodeDariNama = Object.fromEntries(barang.map((b) => [b.nama, b.kode])) // transaksi lama tanpa kode
  const terjual = {}
  riwayat.forEach((r) => {
    const t = ambilTanggalDariTeks(r.tgl)
    if (!t || t < batasAwal) return
    ;(r.items || []).forEach((it) => {
      const kode = it.kode || kodeDariNama[it.nama]
      if (kode) terjual[kode] = (terjual[kode] || 0) + (Number(it.jumlah) || 0)
    })
  })

  const dipesan = {}
  pembelian
    .filter((p) => p.statusBarang === 'Dipesan')
    .forEach((p) => p.items.forEach((it) => { dipesan[it.kode] = (dipesan[it.kode] || 0) + (Number(it.jumlah) || 0) }))

  return barang
    .map((b) => {
      const qty = terjual[b.kode] || 0
      if (qty <= 0) return null
      const mulai = ambilTanggalDariTeks(b.tanggalStokAwal)
      const umur = mulai ? Math.floor((hariIni - mulai) / 86400000) + 1 : HARI_DATA_JUAL
      const laju = qty / Math.min(HARI_DATA_JUAL, Math.max(HARI_MIN_DATA, umur))
      const stok = Math.max(0, b.stok || 0)
      const efektif = stok + (dipesan[b.kode] || 0)
      const sisaHari = efektif / laju
      if (sisaHari > HARI_TAMPIL) return null
      return {
        kode: b.kode,
        nama: b.nama,
        satuan: b.satuan || 'pcs',
        stok,
        dipesan: dipesan[b.kode] || 0,
        laju,
        sisaHari,
        saranBeli: Math.max(1, Math.ceil(laju * HARI_TARGET_BELI - efektif)),
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.sisaHari - b.sisaHari || b.laju - a.laju || a.nama.localeCompare(b.nama))
}

function warnaSisa(x) {
  if (x.stok <= 0 && x.dipesan <= 0) return { bg: '#fee2e2', fg: '#b91c1c', teks: '🔴 Habis' }
  if (x.sisaHari <= 2) return { bg: '#fee2e2', fg: '#b91c1c', teks: `🔴 ±${Math.max(1, Math.round(x.sisaHari))} hari` }
  if (x.sisaHari <= 4) return { bg: '#ffedd5', fg: '#c2410c', teks: `🟠 ±${Math.round(x.sisaHari)} hari` }
  return { bg: '#fef9c3', fg: '#a16207', teks: `🟡 ±${Math.round(x.sisaHari)} hari` }
}

function DaftarPerluRestock({ data }) {
  if (data.length === 0) return <div style={{ color: '#15803d' }}>✅ Aman — nggak ada barang laku yang mau habis dalam {HARI_TAMPIL} hari.</div>
  return <DaftarPerluRestockIsi data={data} />
}

function DaftarPerluRestockIsi({ data }) {
  const [semua, setSemua] = useState(false)
  const tampil = semua ? data : data.slice(0, MAKS_TAMPIL)
  return (
    <div>
      {tampil.map((x, i) => {
        const w = warnaSisa(x)
        return (
          <div key={x.kode} style={{ padding: '8px 0', borderBottom: '1px dashed #ddd' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
              <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                {i + 1}. <b>{x.nama}</b>
              </span>
              <span className="badge" style={{ background: w.bg, color: w.fg, whiteSpace: 'nowrap', flexShrink: 0 }}>{w.teks}</span>
            </div>
            <div style={{ fontSize: 12, color: '#555', marginTop: 2, paddingLeft: 16 }}>
              Sisa {x.stok} · laku ±{fmtLaju(x.laju)}/hari
              {x.dipesan > 0 && <span style={{ color: '#6d28d9' }}> · ⏳ +{x.dipesan} dipesan</span>}
              {' · '}
              <b style={{ color: '#1d4ed8' }}>saran beli {x.saranBeli} {x.satuan}</b>
            </div>
          </div>
        )
      })}
      {data.length > MAKS_TAMPIL && (
        <button type="button" className="btn btn-sm" style={{ marginTop: 8, background: '#e5e7eb', color: '#333' }} onClick={() => setSemua((x) => !x)}>
          {semua ? '▲ Tampilkan lebih sedikit' : `▼ Lihat semua (${data.length})`}
        </button>
      )}
    </div>
  )
}

function DaftarTerlaris({ data, pemilik }) {
  const [semua, setSemua] = useState(false)
  const tampil = semua ? data : data.slice(0, MAKS_TAMPIL)
  return (
    <div>
      {tampil.map((x, i) => (
        <div key={x.kunci} style={{ padding: '6px 0', borderBottom: '1px dashed #ddd', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            {i + 1}. {x.nama}
            {x.stok !== null && (
              <small style={{ display: 'block', paddingLeft: 16, color: x.stok <= 0 ? '#b91c1c' : '#888', fontWeight: x.stok <= 0 ? 700 : 400 }}>
                {x.stok <= 0 ? '❌ Stok habis' : `Sisa stok ${x.stok}${x.satuan ? ' ' + x.satuan : ''}`}
              </small>
            )}
          </span>
          <span style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
            <strong>× {x.jumlah}</strong>
            {pemilik && <small style={{ display: 'block', color: '#888' }}>{formatRupiah(x.penjualan)}</small>}
          </span>
        </div>
      ))}
      {data.length > MAKS_TAMPIL && (
        <button type="button" className="btn btn-sm" style={{ marginTop: 8, background: '#e5e7eb', color: '#333' }} onClick={() => setSemua((x) => !x)}>
          {semua ? '▲ Tampilkan lebih sedikit' : `▼ Lihat ${data.length} teratas`}
        </button>
      )}
    </div>
  )
}

// Ganti oli mesin = transaksi yang ada barang oli (kode berisi "OLI" / nama berisi OLI/OIL, kecuali oli
// gardan/gear) atau jasa "Ganti Oli". Dikelompokkan per pelanggan (nomor HP + plat), ambil yang terakhir.
const RE_OLI = /\b(OLI|OIL)\b/
const RE_BUKAN_OLI_MESIN = /GARDAN|GEAR|TRANSMISI|REM|BRAKE|SHOCK|FORK/
function transaksiGantiOli(r) {
  const barangOli = (r.items || []).some((it) => {
    const teks = `${it.kode || ''} ${it.nama || ''}`.toUpperCase()
    return (/(^|-)OLI(-|$)/.test((it.kode || '').toUpperCase()) || RE_OLI.test(teks)) && !RE_BUKAN_OLI_MESIN.test(teks)
  })
  const jasaOli = [...(r.jasaItems || []).map((j) => j.nama), r.namaJasa || ''].some((n) => /GANTI OLI/.test((n || '').toUpperCase()))
  return barangOli || jasaOli
}

function hitungWaktunyaGantiOli(riwayat, hariIniIso) {
  const hariIni = new Date(hariIniIso + 'T00:00:00')
  const terakhir = {} // kunci → transaksi ganti oli terakhir
  riwayat.forEach((r) => {
    const hp = (r.nomorHP || '').replace(/\D/g, '')
    if (hp.length < 8 || !transaksiGantiOli(r)) return
    const t = ambilTanggalDariTeks(r.tgl)
    if (!t) return
    const plat = (r.platKendaraan || '').replace(/\s+/g, '').toUpperCase()
    const kunci = `${hp}|${plat}`
    if (!terakhir[kunci] || t > terakhir[kunci].t) terakhir[kunci] = { r, t, kunci }
  })
  return Object.values(terakhir)
    .map(({ r, t, kunci }) => ({ r, kunci, hari: Math.floor((hariIni - t) / 86400000) }))
    .filter((x) => x.hari >= HARI_GANTI_OLI && x.hari <= HARI_MAKS_INGATKAN)
    .sort((a, b) => a.hari - b.hari) // yang baru jatuh tempo dulu — paling mungkin balik
}

function pesanGantiOli(r, hari) {
  const nama = (r.namaPelanggan || '').trim()
  const sapaan = !nama || ['-', 'UMUM', 'UNKNOWN'].includes(nama.toUpperCase()) ? 'Kak' : `Kak ${nama}`
  const plat = r.platKendaraan && r.platKendaraan !== '-' ? ` ${r.platKendaraan}` : ''
  const tanggal = (r.tgl || '').split(' ')[0]
  return (
    `Halo ${sapaan}, salam dari ${SHOP.nama} 🙏\n` +
    `Motor${plat} terakhir ganti oli di tempat kami tanggal ${tanggal} (±${hari} hari lalu). ` +
    `Sudah waktunya ganti oli lagi biar mesin tetap awet & enak dipakai 🏍️\n` +
    `Ditunggu mampir ya, Kak. Terima kasih 🙏`
  )
}

function DaftarGantiOli({ data, sudahDiingatkan, onKirim }) {
  const [semua, setSemua] = useState(false)
  if (data.length === 0) return <div style={{ color: '#888', fontSize: 13 }}>Belum ada pelanggan yang jatuh tempo ganti oli.</div>
  const belum = data.filter((x) => !sudahDiingatkan[x.kunci])
  const urut = [...belum, ...data.filter((x) => sudahDiingatkan[x.kunci])] // yang sudah diingatkan ke bawah
  const tampil = semua ? urut : urut.slice(0, MAKS_TAMPIL)
  return (
    <div>
      <div style={{ fontSize: 12, color: '#555', marginBottom: 4 }}>
        {belum.length} belum diingatkan · {data.length - belum.length} sudah
      </div>
      {tampil.map(({ r, kunci, hari }) => {
        const tglIngat = sudahDiingatkan[kunci]
        const wa = linkWhatsApp(r.nomorHP, pesanGantiOli(r, hari))
        const nama = (r.namaPelanggan || '').trim()
        return (
          <div key={kunci} style={{ padding: '8px 0', borderBottom: '1px dashed #ddd', display: 'flex', gap: 8, alignItems: 'center', opacity: tglIngat ? 0.55 : 1 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <b style={{ overflowWrap: 'anywhere' }}>{!nama || nama === '-' || nama.toUpperCase() === 'UMUM' ? r.nomorHP : nama}</b>
              {r.platKendaraan && r.platKendaraan !== '-' && <span style={{ color: '#555' }}> · {r.platKendaraan}</span>}
              <div style={{ fontSize: 12, color: '#888' }}>
                Ganti oli {hari} hari lalu ({(r.tgl || '').split(' ')[0]}){tglIngat ? ` · ✅ diingatkan ${tglIngat}` : ''}
              </div>
            </div>
            {wa && (
              <a
                className="btn btn-sm"
                href={wa}
                target="_blank"
                rel="noreferrer"
                onClick={() => onKirim(kunci)}
                style={{ background: '#25d366', textDecoration: 'none', flexShrink: 0 }}
              >
                💬 WA
              </a>
            )}
          </div>
        )
      })}
      {urut.length > MAKS_TAMPIL && (
        <button type="button" className="btn btn-sm" style={{ marginTop: 8, background: '#e5e7eb', color: '#333' }} onClick={() => setSemua((x) => !x)}>
          {semua ? '▲ Tampilkan lebih sedikit' : `▼ Lihat semua (${urut.length})`}
        </button>
      )}
    </div>
  )
}

function ambilTanggalDariTeks(tgl) {
  if (!tgl) return null
  const p = tgl.split(' ')[0].split('/')
  if (p.length !== 3) return null
  return new Date(p[2], p[1] - 1, p[0])
}
