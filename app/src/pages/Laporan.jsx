import { useEffect, useMemo, useRef, useState } from 'react'
import Chart from 'chart.js/auto'
import { useRiwayatQuery } from '../hooks/useRiwayat'
import { usePengaturanQuery, usePengaturanMutations } from '../hooks/usePengaturan'
import { usePengeluaranQuery, usePengeluaranMutations } from '../hooks/usePengeluaran'
import { useHutangSupplierQuery, useHutangSupplierPembayaranQuery, useHutangSupplierMutations } from '../hooks/useHutangSupplier'
import { useStaffQuery } from '../hooks/useStaff'
import { useAbsensiQuery } from '../hooks/useAbsensi'
import { useLemburQuery, useLemburMutations } from '../hooks/useLembur'
import { useInvestorQuery, useInvestorMutations } from '../hooks/useInvestor'
import { useBarangQuery } from '../hooks/useBarang'
import { usePembelianQuery } from '../hooks/usePembelian'
import { KATEGORI_BELANJA_STOK, cariBarangCocok, hariIniLokal, siapkanNormBarang, urutTerbaru } from '../lib/belanjaStok'
import { useUI } from '../contexts/UIContext'
import { useAuth } from '../contexts/AuthContext'
import { formatRupiah, waktuSekarang } from '../lib/format'
import { cetakSlipGaji } from '../lib/cetakSlipGaji'
import { cetakSlipInvestor } from '../lib/cetakSlipInvestor'
import { cetakKwitansiSupplier } from '../lib/cetakKwitansiSupplier'
import Modal from '../components/common/Modal'
import PilihBulan, { bulanIniISO } from '../components/common/PilihBulan'
import { SHOP } from '../lib/shopInfo'

const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

function ambilTanggalDariTeks(tgl) {
  if (!tgl) return null
  const p = tgl.split(' ')[0].split('/')
  if (p.length !== 3) return null
  return new Date(p[2], p[1] - 1, p[0])
}

export default function LaporanPage({ onBukaPembelian }) {
  const { data: pengaturan } = usePengaturanQuery(true)
  const { data: riwayat = [] } = useRiwayatQuery(true)
  const { simpanPengaturan } = usePengaturanMutations()
  const { profil } = useAuth()

  if (profil?.peran !== 'pemilik') {
    return (
      <div>
        <h1>💰 Laporan &amp; Pembagian Hasil (Pemilik)</h1>
        <div className="card" style={{ background: '#fff3cd', textAlign: 'center' }}>
          <h3>🔒 Bagian Khusus Pemilik</h3>
          <p>Halaman ini cuma bisa diakses oleh akun pemilik.</p>
        </div>
      </div>
    )
  }

  return <LaporanIsi pengaturan={pengaturan} riwayat={riwayat} simpanPengaturan={simpanPengaturan} onBukaPembelian={onBukaPembelian} />
}

// 'Belanja Stok' = belanja barang dagangan (bukan biaya → TIDAK dipotong dari Laba Bersih; modalnya
// sudah terpotong lewat Laba Barang waktu barangnya terjual). Belanja baru sebaiknya lewat 🛒 Pembelian.
const KATEGORI_PENGELUARAN = ['Operasional', 'Maintenance', KATEGORI_BELANJA_STOK]
// Form tambah pengeluaran: TANPA Belanja Stok — belanja barang dagangan wajib lewat 🛒 Pembelian
// (biar stok & harga pokok ikut ter-update). Belanja Stok cuma muncul di filter & ubah kategori
// di tabel, buat merapikan catatan lama.
const KATEGORI_INPUT_PENGELUARAN = ['Operasional', 'Maintenance']
// Mulai tanggal ini belanja stok dicatat lewat 🛒 Pembelian. Catatan Pengeluaran SEBELUMNYA masih
// boleh dipindah ke Belanja Stok (merapikan data lama); yang sesudahnya tidak — harus lewat Pembelian.
const TANGGAL_MULAI_PEMBELIAN = '2026-11-23'
// Baris 🛒 Pembelian ikut ditampilkan (read-only) di tabel Pengeluaran biar semua uang keluar
// kelihatan di satu tempat — supaya nggak dicatat dua kali.
const LABEL_PEMBELIAN = '🛒 Pembelian'

function uraianPembelian(p) {
  return p.items.map((it) => `${it.nama} ×${it.jumlah}`).join(', ')
}

function LaporanIsi({ pengaturan, riwayat, simpanPengaturan, onBukaPembelian }) {
  const { notify, confirm } = useUI()
  const { data: pengeluaran = [] } = usePengeluaranQuery(true)
  const { tambahPengeluaran, ubahKategoriPengeluaran, hapusPengeluaran } = usePengeluaranMutations()
  const { data: barang = [] } = useBarangQuery(true)
  const { data: pembelian = [] } = usePembelianQuery(true)
  const { data: hutangSupplier = [] } = useHutangSupplierQuery(true)
  const { data: pembayaranSupplier = [] } = useHutangSupplierPembayaranQuery(true)
  const { tambahHutangSupplier, hapusHutangSupplier, tambahPembayaranSupplier, hapusPembayaranSupplier } = useHutangSupplierMutations()
  const { data: staffList = [] } = useStaffQuery(true)
  const { data: daftarAbsensi = [] } = useAbsensiQuery(true)
  const { data: lembur = [] } = useLemburQuery(true)
  const { simpanLembur } = useLemburMutations()
  const { data: investorList = [] } = useInvestorQuery(true)
  const { tambahInvestor, ubahInvestor, hapusInvestor } = useInvestorMutations()

  const [jenisGrafik, setJenisGrafik] = useState('harian') // 'harian' | 'jam' | 'tahunan'
  const [pengSetting, setPengSetting] = useState({
    persenPemilik: pengaturan?.persenPemilik ?? 60,
    persenCadangan: pengaturan?.persenCadangan ?? 15,
    jamMasukStandar: pengaturan?.jamMasukStandar || '09:00',
  })

  // `pengaturan` datang dari fetch async (undefined saat render pertama), jadi useState di atas
  // cuma sempat pakai nilai default. Begitu data asli dari server datang (atau berubah dari
  // realtime sync), sinkronkan ke sini — kalau tidak, hasil simpan sebelumnya tidak akan pernah
  // kelihatan lagi setelah reload.
  useEffect(() => {
    if (!pengaturan) return
    setPengSetting({
      persenPemilik: pengaturan.persenPemilik,
      persenCadangan: pengaturan.persenCadangan,
      jamMasukStandar: pengaturan.jamMasukStandar,
    })
  }, [pengaturan])

  const [formPengeluaran, setFormPengeluaran] = useState({
    tanggal: hariIniLokal(),
    kategori: 'Operasional',
    deskripsi: '',
    nominal: '',
  })
  const [savingPengeluaran, setSavingPengeluaran] = useState(false)
  const [ubahKategoriId, setUbahKategoriId] = useState(null)
  const [saranDeskripsiAktif, setSaranDeskripsiAktif] = useState(false)
  const inputDeskripsiRef = useRef(null)
  const [nominalTerakhir, setNominalTerakhir] = useState(null) // petunjuk di kolom Nominal setelah pilih saran

  const [formHutangSupplier, setFormHutangSupplier] = useState({
    namaSupplier: '',
    tanggal: hariIniLokal(),
    deskripsi: '',
    nominal: '',
  })
  const [savingHutangSupplier, setSavingHutangSupplier] = useState(false)
  const [detailHutangId, setDetailHutangId] = useState(null)
  const [bukaBelumDibayar, setBukaBelumDibayar] = useState(false)
  const [formPembayaran, setFormPembayaran] = useState({ tanggal: hariIniLokal(), nominal: '' })
  const [savingPembayaran, setSavingPembayaran] = useState(false)

  // Bulan yang ditampilkan di SELURUH halaman Laporan (grafik, kartu, pengeluaran s/d pembagian
  // laba bersih) — bawaannya bulan berjalan, bisa digeser ke bulan-bulan sebelumnya.
  const [bulanDipilih, setBulanDipilih] = useState(bulanIniISO())
  const [thnDipilih, blnDipilih] = bulanDipilih.split('-')
  const labelBulanIni = `${NAMA_BULAN[parseInt(blnDipilih, 10) - 1]} ${thnDipilih}`

  const pembelianBulanIni = useMemo(() => pembelian.filter((p) => p.bulan === bulanDipilih), [pembelian, bulanDipilih])

  // Saran "📦 Cocok dengan katalog" buat catatan Operasional yang deskripsinya mirip nama barang
  // — kemungkinan itu belanja barang dagangan yang salah kategori.
  const normBarang = useMemo(() => siapkanNormBarang(barang), [barang])

  // Saran deskripsi Pengeluaran dari catatan Operasional/Maintenance sebelumnya (semua bulan).
  // Belanja Stok, 🛒 Pembelian, dan deskripsi yang cocok dengan barang di Katalog SENGAJA tidak ikut —
  // biar autocomplete nggak malah memudahkan belanja stok dicatat di sini lagi.
  const kumpulanSaranDeskripsi = useMemo(() => {
    const per = new Map()
    pengeluaran.forEach((p) => {
      if (!KATEGORI_INPUT_PENGELUARAN.includes(p.kategori)) return
      const teks = (p.deskripsi || '').trim()
      if (!teks || cariBarangCocok(teks, normBarang)) return
      const kunci = teks.toUpperCase().replace(/\s+/g, ' ')
      const ada = per.get(kunci)
      if (!ada) per.set(kunci, { deskripsi: teks, kategori: p.kategori, nominal: p.nominal, tanggal: p.tanggal, kali: 1 })
      else {
        ada.kali += 1
        if (p.tanggal > ada.tanggal) Object.assign(ada, { deskripsi: teks, kategori: p.kategori, nominal: p.nominal, tanggal: p.tanggal })
      }
    })
    return [...per.values()].sort((a, b) => b.kali - a.kali || b.tanggal.localeCompare(a.tanggal))
  }, [pengeluaran, normBarang])

  const saranDeskripsi = useMemo(() => {
    const kata = formPengeluaran.deskripsi.trim().toUpperCase()
    if (!kata) return []
    return kumpulanSaranDeskripsi
      .filter((x) => x.deskripsi.toUpperCase().includes(kata) && x.deskripsi.toUpperCase() !== kata)
      .slice(0, 8)
  }, [kumpulanSaranDeskripsi, formPengeluaran.deskripsi])

  // Pilih saran → deskripsi & kategori terisi. Nominal SENGAJA tidak diisi (mis. token listrik tiap kali
  // beda) — nominal terakhir cuma jadi petunjuk di kolom Nominal.
  function pilihSaranDeskripsi(x) {
    setFormPengeluaran((f) => ({ ...f, deskripsi: x.deskripsi, kategori: x.kategori }))
    setNominalTerakhir(x.nominal)
    setSaranDeskripsiAktif(false)
  }

  const pengeluaranBulanIni = useMemo(
    () => pengeluaran.filter((p) => p.bulan === bulanDipilih).sort(urutTerbaru),
    [pengeluaran, bulanDipilih],
  )

  // Pencarian/filter di tabel Pengeluaran & Hutang Supplier CUMA buat tampilan — total
  // Operasional/Maintenance, Laba Bersih, dan Total Belum Lunas tetap dihitung dari data lengkap.
  const [cariPengeluaran, setCariPengeluaran] = useState('')
  const [filterKategoriPengeluaran, setFilterKategoriPengeluaran] = useState('')
  const [cariHutang, setCariHutang] = useState('')
  const [filterStatusHutang, setFilterStatusHutang] = useState('')

  const pengeluaranTampil = useMemo(() => {
    const q = cariPengeluaran.trim().toLowerCase()
    const barisPembelian = pembelianBulanIni.map((p) => ({
      id: 'pb-' + p.id,
      tanggal: p.tanggal,
      kategori: LABEL_PEMBELIAN,
      deskripsi: uraianPembelian(p) + (p.namaSupplier ? ` · ${p.namaSupplier}` : ''),
      nominal: p.total,
      dibuatPada: p.dibuatPada,
      pembelian: p,
    }))
    return [...pengeluaranBulanIni, ...barisPembelian]
      .filter(
        (p) =>
          (!filterKategoriPengeluaran || p.kategori === filterKategoriPengeluaran) &&
          (!q || (p.deskripsi || '').toLowerCase().includes(q) || (p.kategori || '').toLowerCase().includes(q)),
      )
      // sama dengan urutan di 🛒 Pembelian: tanggal ↓, lalu waktu dicatat ↓
      .sort(urutTerbaru)
  }, [pengeluaranBulanIni, pembelianBulanIni, cariPengeluaran, filterKategoriPengeluaran])
  const pengeluaranDifilter = !!(cariPengeluaran.trim() || filterKategoriPengeluaran)

  // Beda dari Pengeluaran: hutang belum lunas TIDAK reset tiap bulan, tetap tampil sampai dilunasi.
  // Belum Lunas ditaruh di atas (terbaru dulu), baru Lunas di bawahnya. Status/sisa DIHITUNG dari
  // total pembayaran di ledger hutang_supplier_pembayaran (bisa dicicil beberapa kali), bukan dari
  // toggle manual — supaya konsisten dengan kwitansi yang dicetak per pembayaran.
  const hutangSupplierUrut = useMemo(() => {
    const dengan = hutangSupplier.map((h) => {
      const pembayaran = pembayaranSupplier
        .filter((p) => p.hutangSupplierId === h.id)
        .sort((a, b) => (a.tanggal || '').localeCompare(b.tanggal || ''))
      const totalDibayar = pembayaran.reduce((s, p) => s + (p.nominal || 0), 0)
      const sisa = Math.max(0, (h.nominal || 0) - totalDibayar)
      return { ...h, pembayaran, totalDibayar, sisa, lunas: sisa <= 0 }
    })
    return dengan.sort((a, b) => {
      if (a.lunas !== b.lunas) return a.lunas ? 1 : -1
      return (b.tanggal || '').localeCompare(a.tanggal || '')
    })
  }, [hutangSupplier, pembayaranSupplier])

  const totalHutangBelumLunas = useMemo(
    () => hutangSupplierUrut.filter((h) => !h.lunas).reduce((s, h) => s + h.sisa, 0),
    [hutangSupplierUrut],
  )

  const hutangTampil = useMemo(() => {
    const q = cariHutang.trim().toLowerCase()
    return hutangSupplierUrut.filter(
      (h) =>
        (!filterStatusHutang || (filterStatusHutang === 'lunas' ? h.lunas : !h.lunas)) &&
        (!q || (h.namaSupplier || '').toLowerCase().includes(q) || (h.deskripsi || '').toLowerCase().includes(q)),
    )
  }, [hutangSupplierUrut, cariHutang, filterStatusHutang])
  const hutangDifilter = !!(cariHutang.trim() || filterStatusHutang)
  const detailHutang = detailHutangId ? hutangSupplierUrut.find((h) => h.id === detailHutangId) : null

  const dataBulanIni = useMemo(
    () =>
      riwayat.filter((r) => {
        const t = ambilTanggalDariTeks(r.tgl)
        if (!t) return false
        const iso = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0')
        return iso === bulanDipilih
      }),
    [riwayat, bulanDipilih],
  )

  const daftarGajiStaf = useMemo(
    () => hitungDaftarGajiStaf(staffList, daftarAbsensi, riwayat, lembur, bulanDipilih, pengSetting.jamMasukStandar),
    [staffList, daftarAbsensi, riwayat, lembur, bulanDipilih, pengSetting.jamMasukStandar],
  )
  const daftarUangSakuMagang = useMemo(
    () => hitungDaftarUangSakuMagang(staffList, daftarAbsensi, lembur, bulanDipilih, pengSetting.jamMasukStandar),
    [staffList, daftarAbsensi, lembur, bulanDipilih, pengSetting.jamMasukStandar],
  )
  const totalGajiStaf = useMemo(() => daftarGajiStaf.reduce((s, x) => s + Math.max(0, x.total), 0), [daftarGajiStaf])
  const totalUangSakuMagang = useMemo(() => daftarUangSakuMagang.reduce((s, x) => s + Math.max(0, x.total), 0), [daftarUangSakuMagang])

  // Pembanding buat kartu atas: bulan sebelumnya. Kalau yang dipilih bulan berjalan (belum
  // selesai), dibandingkan dengan tanggal yang sama di bulan lalu (1–N), biar adil.
  const perbandingan = useMemo(() => {
    const [y, m] = bulanDipilih.split('-').map(Number)
    const awalLalu = new Date(y, m - 2, 1)
    const hariTerakhirLalu = new Date(y, m - 1, 0).getDate()
    const batasHari = bulanDipilih === bulanIniISO() ? Math.min(new Date().getDate(), hariTerakhirLalu) : hariTerakhirLalu
    const data = riwayat.filter((r) => {
      const t = ambilTanggalDariTeks(r.tgl)
      return t && t.getFullYear() === awalLalu.getFullYear() && t.getMonth() === awalLalu.getMonth() && t.getDate() <= batasHari
    })
    const namaBlnLalu = NAMA_BULAN[awalLalu.getMonth()]
    return {
      label: batasHari < hariTerakhirLalu ? `${batasHari > 1 ? '1–' : ''}${batasHari} ${namaBlnLalu.slice(0, 3)}` : `${namaBlnLalu} ${awalLalu.getFullYear()}`,
      totalOmset: data.reduce((s, r) => s + (r.totalBayar || 0), 0),
      labaKotor: data.reduce((s, r) => s + (r.labaBarang || 0) + (r.biayaJasa || 0), 0),
      transaksi: data.length,
    }
  }, [riwayat, bulanDipilih])

  // Kartu "Ringkasan Bulan Ini" — ikut bulanDipilih (bisa bulan lalu).
  const ringkasanBulanIni = useMemo(() => {
    const omset = dataBulanIni.reduce((s, r) => s + (r.totalBarang || 0), 0) // barang saja
    // Total tagihan (barang + jasa − diskon poin) — sama dengan "Total Semua Bayar" di Transaksi
    const totalOmset = dataBulanIni.reduce((s, r) => s + (r.totalBayar || 0), 0)
    const totalJasa = dataBulanIni.reduce((s, r) => s + (r.biayaJasa || 0), 0)
    const labaBarang = dataBulanIni.reduce((s, r) => s + (r.labaBarang || 0), 0)
    const labaKotor = labaBarang + totalJasa
    const biayaOp = pengeluaranBulanIni.filter((p) => p.kategori === 'Operasional').reduce((s, p) => s + (p.nominal || 0), 0)
    const biayaMt = pengeluaranBulanIni.filter((p) => p.kategori === 'Maintenance').reduce((s, p) => s + (p.nominal || 0), 0)
    // Potongan harga dari tukar poin: uang yang betul-betul nggak diterima (Laba Barang & Jasa
    // dihitung dari harga penuh), jadi dikurangkan di sini.
    const diskonPoin = dataBulanIni.reduce((s, r) => s + (r.diskonPoin || 0), 0)
    const labaBersih = labaKotor - diskonPoin - biayaOp - biayaMt - totalGajiStaf - totalUangSakuMagang

    // Info saja (tidak mengubah Laba Bersih):
    // - belanja stok: barang yang dibeli bulan ini = uang berubah jadi barang di rak, bukan biaya
    const belanjaStokPembelian = pembelianBulanIni.reduce((s, p) => s + (p.total || 0), 0)
    const belanjaStokCatatan = pengeluaranBulanIni.filter((p) => p.kategori === KATEGORI_BELANJA_STOK).reduce((s, p) => s + (p.nominal || 0), 0)
    // - transaksi bulan ini yang belum dibayar penuh pelanggan (sudah termasuk di Laba di atas)
    const belumDibayar = dataBulanIni.reduce((s, r) => s + Math.max(0, r.sisaBayar || 0), 0)
    const jumlahBelumDibayar = dataBulanIni.filter((r) => (r.sisaBayar || 0) > 0).length
    return {
      omset, totalOmset, totalJasa, labaBarang, labaKotor, diskonPoin, biayaOp, biayaMt, totalGajiStaf, totalUangSakuMagang, labaBersih,
      belanjaStok: belanjaStokPembelian + belanjaStokCatatan, belanjaStokPembelian, belanjaStokCatatan, belumDibayar, jumlahBelumDibayar,
    }
  }, [dataBulanIni, pengeluaranBulanIni, pembelianBulanIni, totalGajiStaf, totalUangSakuMagang])

  // Transaksi yang belum dibayar penuh (sisa_bayar > 0) — bulan terpilih & bulan-bulan lain
  // (piutang bulan lalu yang belum lunas nggak kelihatan di angka bulan ini, jadi ditampilkan terpisah).
  const piutang = useMemo(() => {
    const semua = riwayat
      .filter((r) => (r.sisaBayar || 0) > 0)
      .map((r) => {
        const t = ambilTanggalDariTeks(r.tgl)
        const bulan = t ? t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') : ''
        return { ...r, _waktu: t ? t.getTime() : 0, _bulan: bulan }
      })
      .sort((a, b) => a._waktu - b._waktu) // paling lama dulu = paling perlu ditagih
    const bulanIni = semua.filter((r) => r._bulan === bulanDipilih)
    const lain = semua.filter((r) => r._bulan !== bulanDipilih)
    return { bulanIni, lain, totalLain: lain.reduce((s, r) => s + r.sisaBayar, 0) }
  }, [riwayat, bulanDipilih])

  // Pesanan stok yang sudah dibayar/hutang tapi barangnya belum datang (dari bulan mana pun)
  // Stok yang dimasukkan sebagai "📦 Stok lama" (tanpa catatan belanja) di bulan terpilih — biar kelihatan
  // kalau ternyata dipakai buat barang yang sebenarnya baru dibeli.
  const stokLamaBulanIni = useMemo(() => {
    const [thn, bln] = bulanDipilih.split('-')
    const daftar = []
    barang.forEach((b) =>
      (b.riwayatRestock || []).forEach((r) => {
        const [, m, y] = (r.tanggal || '').split(' ')[0].split('/')
        if (r.stok_lama && m === bln && y === thn) daftar.push({ nama: b.nama, jumlah: r.jumlah, nilai: (r.jumlah || 0) * (b.hargaPokok || 0) })
      }),
    )
    return daftar
  }, [barang, bulanDipilih])

  const pesananBelumDatang = useMemo(() => {
    const daftar = pembelian.filter((p) => p.statusBarang === 'Dipesan')
    return { jumlah: daftar.length, total: daftar.reduce((s, p) => s + p.total, 0) }
  }, [pembelian])

  // Nilai modal barang yang masih ada di rak SAAT INI (bukan per bulan): Σ stok × harga pokok.
  const nilaiStok = useMemo(() => barang.reduce((s, b) => s + Math.max(0, b.stok || 0) * (b.hargaPokok || 0), 0), [barang])

  async function simpanSetting() {
    try {
      await simpanPengaturan(pengSetting)
      notify('✅ Pengaturan disimpan!')
    } catch (err) {
      notify('❌ Gagal menyimpan pengaturan: ' + err.message, 'error')
    }
  }

  async function submitPengeluaran(e) {
    e.preventDefault()
    const nominal = parseInt(formPengeluaran.nominal, 10) || 0
    if (!formPengeluaran.deskripsi.trim()) {
      notify('⚠️ Isi deskripsi pengeluaran!', 'error')
      return
    }
    if (nominal <= 0) {
      notify('⚠️ Isi nominal yang benar!', 'error')
      return
    }

    // Cegah belanja stok dicatat (lagi) di sini: (1) sudah ada 🛒 Pembelian di tanggal yang sama
    // dengan nominal mirip, atau (2) deskripsinya cocok dengan barang di Katalog.
    const deskripsi = formPengeluaran.deskripsi.trim()
    const kembar = pembelian.find(
      (p) => p.tanggal === formPengeluaran.tanggal && Math.abs(p.total - nominal) <= Math.max(1000, nominal * 0.02),
    )
    const cocok = cariBarangCocok(deskripsi, normBarang)
    if (kembar || cocok) {
      const ok = await confirm(
        (kembar
          ? `⚠️ Sepertinya ini sudah tercatat di 🛒 Pembelian:\n• ${uraianPembelian(kembar)} · ${formatRupiah(kembar.total)}\n\nNggak perlu dicatat lagi di sini — Pembelian sudah otomatis masuk laporan.`
          : `⚠️ "${deskripsi}" sepertinya barang dagangan di Katalog (${cocok.nama}).\n\nBelanja barang dicatat lewat tombol 🛒 Catat Pembelian Stok, supaya stok & harga pokok ikut ter-update.`) +
          `\n\nTetap simpan sebagai ${formPengeluaran.kategori}?`,
      )
      if (!ok) return
    }

    setSavingPengeluaran(true)
    try {
      await tambahPengeluaran({
        tanggal: formPengeluaran.tanggal,
        kategori: formPengeluaran.kategori,
        deskripsi,
        nominal,
      })
      notify('✅ Pengeluaran dicatat!')
      setFormPengeluaran((f) => ({ ...f, deskripsi: '', nominal: '' }))
      setNominalTerakhir(null)
    } catch (err) {
      notify('❌ Gagal menyimpan ke cloud: ' + err.message, 'error')
    } finally {
      setSavingPengeluaran(false)
    }
  }

  async function ubahKategoriBaris(p, kategori) {
    if (kategori === p.kategori) return
    setUbahKategoriId(p.id)
    try {
      await ubahKategoriPengeluaran(p.id, kategori)
      notify(`✅ "${p.deskripsi}" → ${kategori}`)
    } catch (err) {
      notify('❌ Gagal mengubah kategori: ' + err.message, 'error')
    } finally {
      setUbahKategoriId(null)
    }
  }

  async function hapusPengeluaranBaris(p) {
    const ok = await confirm(`⚠️ Hapus pengeluaran "${p.deskripsi}" (${formatRupiah(p.nominal)})?`)
    if (!ok) return
    try {
      await hapusPengeluaran(p.id)
    } catch (err) {
      notify('❌ Gagal menghapus di cloud: ' + err.message, 'error')
    }
  }

  async function submitHutangSupplier(e) {
    e.preventDefault()
    const nominal = parseInt(formHutangSupplier.nominal, 10) || 0
    if (!formHutangSupplier.namaSupplier.trim()) {
      notify('⚠️ Isi nama supplier!', 'error')
      return
    }
    if (!formHutangSupplier.deskripsi.trim()) {
      notify('⚠️ Isi deskripsi barang!', 'error')
      return
    }
    if (nominal <= 0) {
      notify('⚠️ Isi nominal yang benar!', 'error')
      return
    }
    setSavingHutangSupplier(true)
    try {
      await tambahHutangSupplier({
        namaSupplier: formHutangSupplier.namaSupplier.trim(),
        tanggal: formHutangSupplier.tanggal,
        deskripsi: formHutangSupplier.deskripsi.trim(),
        nominal,
      })
      notify('✅ Hutang supplier dicatat!')
      setFormHutangSupplier((f) => ({ ...f, namaSupplier: '', deskripsi: '', nominal: '' }))
    } catch (err) {
      notify('❌ Gagal menyimpan ke cloud: ' + err.message, 'error')
    } finally {
      setSavingHutangSupplier(false)
    }
  }

  async function submitPembayaran(e) {
    e.preventDefault()
    if (!detailHutang) return
    const nominal = parseInt(formPembayaran.nominal, 10) || 0
    if (nominal <= 0) {
      notify('⚠️ Isi nominal yang benar!', 'error')
      return
    }
    if (nominal > detailHutang.sisa) {
      notify(`⚠️ Nominal melebihi sisa tagihan! Sisa: ${formatRupiah(detailHutang.sisa)}`, 'error')
      return
    }
    setSavingPembayaran(true)
    try {
      await tambahPembayaranSupplier({ hutangSupplierId: detailHutang.id, tanggal: formPembayaran.tanggal, nominal })
      notify('✅ Pembayaran dicatat!')
      setFormPembayaran((f) => ({ ...f, nominal: '' }))
    } catch (err) {
      notify('❌ Gagal menyimpan ke cloud: ' + err.message, 'error')
    } finally {
      setSavingPembayaran(false)
    }
  }

  async function hapusPembayaranBaris(p) {
    const ok = await confirm(`⚠️ Hapus pembayaran ${formatRupiah(p.nominal)} (${p.tanggal})?`)
    if (!ok) return
    try {
      await hapusPembayaranSupplier(p.id)
    } catch (err) {
      notify('❌ Gagal menghapus di cloud: ' + err.message, 'error')
    }
  }

  function cetakKwitansiBaris(h, p, sisaSetelah) {
    cetakKwitansiSupplier({
      namaSupplier: h.namaSupplier,
      deskripsi: h.deskripsi,
      tanggal: p.tanggal,
      nominal: p.nominal,
      totalTagihan: h.nominal,
      sisaTagihan: sisaSetelah,
    })
  }

  async function hapusHutangSupplierBaris(h) {
    const ok = await confirm(`⚠️ Hapus catatan hutang "${h.namaSupplier}" (${formatRupiah(h.nominal)})?`)
    if (!ok) return
    try {
      await hapusHutangSupplier(h.id)
    } catch (err) {
      notify('❌ Gagal menghapus di cloud: ' + err.message, 'error')
    }
  }

  // semua = true → seluruh transaksi (backup lengkap); false → cuma bulan yang dipilih.
  function backupExcel(semua) {
    let isi = 'Tanggal\tPelanggan\tPlat\tNomor HP\tUraian\tTotal Bayar\tPembayaran\tUang Dibayarkan\tSisa Bayar\tMekanik\n'
    ;(semua ? riwayat : dataBulanIni).forEach((r) => {
      const uraian = (r.items || []).map((x) => `${x.nama}×${x.jumlah}`).join(', ') || r.namaJasa || 'Jasa'
      isi += `${r.tgl}\t${r.namaPelanggan}\t${r.platKendaraan}\t${r.nomorHP || '-'}\t${uraian}\t${r.totalBayar || 0}\t${r.caraBayar || 'Tunai'}\t${r.uangdibayarkan || 0}\t${r.sisaBayar || 0}\t${r.namaMekanik || '-'}\n`
    })
    const blob = new Blob([isi], { type: 'text/tab-separated-values;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'LaporanPenjualan_' + (semua ? 'Semua_' : bulanDipilih + '_') + waktuSekarang().replace(/\//g, '-').replace(/ /g, '_') + '.xls'
    a.click()
  }

  return (
    <div>
      <KotakPilihBulan bulan={bulanDipilih} onChange={setBulanDipilih} />
      <h1>💰 Laporan &amp; Pembagian Hasil (Pemilik)</h1>

      <div className="card">
        <h2>📈 Penjualan — {labelBulanIni}</h2>

        <div className="summary-grid">
          <KartuKpi
            label="Total Omset"
            nilai={formatRupiah(ringkasanBulanIni.totalOmset)}
            sekarang={ringkasanBulanIni.totalOmset}
            lalu={perbandingan.totalOmset}
            bg="#e8f5e9" fg="#1b5e20"
          />
          <KartuKpi
            label="Laba Kotor"
            nilai={formatRupiah(ringkasanBulanIni.labaKotor)}
            sekarang={ringkasanBulanIni.labaKotor}
            lalu={perbandingan.labaKotor}
            bg="#f3e5f5" fg="#4a148c"
          />
          <KartuKpi
            label="Laba Bersih"
            nilai={(ringkasanBulanIni.labaBersih < 0 ? '− ' : '') + formatRupiah(Math.abs(ringkasanBulanIni.labaBersih))}
            sub="setelah gaji & biaya"
            bg={ringkasanBulanIni.labaBersih < 0 ? '#fee2e2' : '#e0f2fe'}
            fg={ringkasanBulanIni.labaBersih < 0 ? '#b91c1c' : '#075985'}
          />
          <KartuKpi
            label="Transaksi"
            nilai={`${dataBulanIni.length}×`}
            sekarang={dataBulanIni.length}
            lalu={perbandingan.transaksi}
            bg="#fff3e0" fg="#e65100"
          />
        </div>
        <p style={{ fontSize: 11, color: '#888', margin: '-8px 0 12px' }}>
          ▲▼ dibanding {perbandingan.label}
          {bulanDipilih === bulanIniISO() && ' (tanggal yang sama, biar adil — bulan ini belum selesai)'}
        </p>

        <div className="row" style={{ gap: 6, marginBottom: 8 }}>
          {[['harian', '📈 Harian'], ['jam', '⏰ Jam Ramai'], ['tahunan', '📅 12 Bulan']].map(([v, label]) => (
            <button
              key={v}
              className="btn btn-sm"
              style={{ background: jenisGrafik === v ? '#2563eb' : '#ddd', color: jenisGrafik === v ? 'white' : '#333' }}
              onClick={() => setJenisGrafik(v)}
            >
              {label}
            </button>
          ))}
        </div>

        <GrafikPenjualan key={jenisGrafik + bulanDipilih} riwayat={riwayat} dataBulan={dataBulanIni} jenis={jenisGrafik} bulan={bulanDipilih} />

        {/* Jarang dipakai → dilipat, cuma tautan kecil sampai diketuk */}
        <details style={{ marginTop: 10, textAlign: 'right' }}>
          <summary className="tanpa-penanda" style={{ fontSize: 12, color: '#888', cursor: 'pointer', listStyle: 'none', display: 'inline-block', padding: '4px 0' }}>
            📥 Backup Excel ▾
          </summary>
          <div className="row" style={{ gap: 6, marginTop: 6, justifyContent: 'flex-end' }}>
            <button className="btn btn-sm" style={{ background: '#e5e7eb', color: '#333' }} onClick={() => backupExcel(false)}>{labelBulanIni}</button>
            <button className="btn btn-sm" style={{ background: '#e5e7eb', color: '#333' }} onClick={() => backupExcel(true)}>Semua data</button>
          </div>
        </details>
        <div style={{ margin: '15px 0', padding: 15, background: '#fdf2f8', borderRadius: 6, border: '1px solid #fbcfe8' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <h3 style={{ margin: 0 }}>💸 Pengeluaran Bulan Ini — {labelBulanIni}</h3>
            {onBukaPembelian && (
              <button type="button" className="btn btn-sm btn-blue" onClick={onBukaPembelian}>
                🛒 Catat Pembelian Stok
              </button>
            )}
          </div>
          <p style={{ fontSize: 12, color: '#888', margin: '0 0 8px' }}>
            ⓘ Belanja barang dagangan dicatat di 🛒 Pembelian dan otomatis muncul di tabel ini (baris abu-abu) — nggak perlu dicatat lagi di sini.
          </p>
          <form onSubmit={submitPengeluaran} className="row" style={{ alignItems: 'flex-end' }}>
            <div className="field" style={{ flex: '1 1 140px' }}>
              <label>Kategori</label>
              <select value={formPengeluaran.kategori} onChange={(e) => setFormPengeluaran((f) => ({ ...f, kategori: e.target.value }))}>
                {KATEGORI_INPUT_PENGELUARAN.map((k) => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
            </div>
            <div className="field" style={{ flex: '2 1 200px' }}>
              <label>Deskripsi</label>
              <div style={{ position: 'relative' }}>
                <input
                  ref={inputDeskripsiRef}
                  value={formPengeluaran.deskripsi}
                  style={{ paddingRight: 36 }}
                  onChange={(e) => {
                    setFormPengeluaran((f) => ({ ...f, deskripsi: e.target.value }))
                    setSaranDeskripsiAktif(true)
                    setNominalTerakhir(null)
                  }}
                  onFocus={() => setSaranDeskripsiAktif(true)}
                  onBlur={() => setTimeout(() => setSaranDeskripsiAktif(false), 150)}
                  placeholder="Listrik, sewa, sabun… (belanja barang dagangan → 🛒 Pembelian)"
                  autoComplete="off"
                />
                {formPengeluaran.deskripsi && (
                  <button
                    type="button"
                    aria-label="Hapus deskripsi"
                    title="Hapus"
                    onMouseDown={(e) => e.preventDefault()} // jangan sampai input kehilangan fokus
                    onClick={() => {
                      setFormPengeluaran((f) => ({ ...f, deskripsi: '' }))
                      setNominalTerakhir(null)
                      inputDeskripsiRef.current?.focus()
                    }}
                    style={{
                      position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
                      width: 26, height: 26, minHeight: 0, padding: 0, border: 'none', borderRadius: '50%',
                      background: '#e5e7eb', color: '#555', fontSize: 13, lineHeight: '26px', cursor: 'pointer',
                    }}
                  >
                    ✕
                  </button>
                )}
                {saranDeskripsiAktif && saranDeskripsi.length > 0 && (
                  <div style={{ position: 'absolute', zIndex: 5, background: 'white', border: '1px solid #ddd', borderRadius: 8, width: '100%', marginTop: 4, boxShadow: '0 4px 10px rgba(0,0,0,0.1)', maxHeight: 280, overflowY: 'auto' }}>
                    {saranDeskripsi.map((x) => (
                      <div
                        key={x.deskripsi}
                        style={{ padding: '8px 10px', cursor: 'pointer', borderBottom: '1px solid #f0f0f0' }}
                        onMouseDown={() => pilihSaranDeskripsi(x)}
                      >
                        {x.deskripsi}
                        <small style={{ display: 'block', color: '#888' }}>
                          {x.kategori} · terakhir {formatRupiah(x.nominal)} ({x.tanggal}){x.kali > 1 ? ` · ${x.kali}×` : ''}
                        </small>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="field" style={{ flex: '1 1 140px' }}>
              <label>Nominal (Rp)</label>
              <input
                type="number"
                min="0"
                value={formPengeluaran.nominal}
                onChange={(e) => setFormPengeluaran((f) => ({ ...f, nominal: e.target.value }))}
                placeholder={nominalTerakhir != null ? `terakhir: ${formatRupiah(nominalTerakhir)}` : '0'}
              />
            </div>
            <div className="field" style={{ flex: '1 1 140px' }}>
              <label>Tanggal</label>
              <input
                type="date"
                value={formPengeluaran.tanggal}
                onChange={(e) => setFormPengeluaran((f) => ({ ...f, tanggal: e.target.value }))}
              />
            </div>
            <button className="btn btn-sm" type="submit" disabled={savingPengeluaran} style={{ marginBottom: 12 }}>
              {savingPengeluaran ? 'Menyimpan…' : '➕ Tambah'}
            </button>
          </form>

          <div className="row" style={{ gap: 8, margin: '4px 0 8px' }}>
            <input
              value={cariPengeluaran}
              onChange={(e) => setCariPengeluaran(e.target.value)}
              placeholder="🔍 Cari deskripsi / kategori…"
              style={{ flex: '2 1 200px' }}
            />
            <select
              value={filterKategoriPengeluaran}
              onChange={(e) => setFilterKategoriPengeluaran(e.target.value)}
              style={{ flex: '1 1 140px' }}
            >
              <option value="">Semua Kategori</option>
              {[...KATEGORI_PENGELUARAN, LABEL_PEMBELIAN].map((k) => (
                <option key={k} value={k}>{k}</option>
              ))}
            </select>
            {pengeluaranDifilter && (
              <button className="btn btn-sm" type="button" onClick={() => { setCariPengeluaran(''); setFilterKategoriPengeluaran('') }}>
                ✖ Reset
              </button>
            )}
          </div>
          {pengeluaranDifilter && (
            <p style={{ fontSize: 12, color: '#555', margin: '0 0 6px' }}>
              Hasil: {pengeluaranTampil.length} dari {pengeluaranBulanIni.length + pembelianBulanIni.length} catatan · Jumlah: {formatRupiah(pengeluaranTampil.reduce((s, p) => s + (p.nominal || 0), 0))}
            </p>
          )}

          <p style={{ fontSize: 11, color: '#999', margin: '0 0 4px' }}>
            {LABEL_PEMBELIAN} · 🚚 Hutang · ⏳ Belum datang · 📥 Data lama — baris abu-abu dikelola di 🗂️ Katalog → 🛒 Pembelian
          </p>
          <div className="table-scroll" style={{ border: '1px solid #f3d4e4', borderRadius: 8, background: 'white' }}>
            {pengeluaranTampil.length === 0 && (
              <p style={{ padding: 12, margin: 0, color: '#888', textAlign: 'center' }}>
                {pengeluaranDifilter ? '🔍 Tidak ada yang cocok' : '📭 Belum ada pengeluaran bulan ini'}
              </p>
            )}
            {pengeluaranTampil.map((p) => {
              if (p.pembelian) {
                const pb = p.pembelian
                return (
                  <KartuPengeluaran
                    key={p.id}
                    abu
                    deskripsi={p.deskripsi}
                    nominal={p.nominal}
                    info={
                      <>
                        {tglPendek(p.tanggal)} · <Chip warna="#dbeafe" teks="#1e40af">{LABEL_PEMBELIAN}</Chip>
                        {pb.statusBayar === 'Hutang' && <Chip warna="#ffedd5" teks="#c2410c">🚚 Hutang</Chip>}
                        {pb.statusBarang === 'Dipesan' && <Chip warna="#ede9fe" teks="#6d28d9">⏳ Belum datang</Chip>}
                        {pb.dataLama && <Chip warna="#e2e8f0" teks="#64748b">📥 Lama</Chip>}
                      </>
                    }
                    aksi={<span style={{ color: '#bbb', fontSize: 15 }} title="Dikelola di 🗂️ Katalog → 🛒 Pembelian">🔒</span>}
                  />
                )
              }
              const lama = p.tanggal < TANGGAL_MULAI_PEMBELIAN
              const cocok = p.kategori === 'Operasional' ? cariBarangCocok(p.deskripsi, normBarang) : null
              // Belanja Stok cuma bisa dipilih buat catatan lama (atau yang memang sudah Belanja Stok)
              const pilihan = KATEGORI_PENGELUARAN.filter((k) => k !== KATEGORI_BELANJA_STOK || lama || p.kategori === k)
              return (
                <KartuPengeluaran
                  key={p.id}
                  deskripsi={p.deskripsi}
                  nominal={p.nominal}
                  info={
                    <>
                      {tglPendek(p.tanggal)} ·{' '}
                      <PilihKategoriChip
                        nilai={p.kategori}
                        pilihan={pilihan.includes(p.kategori) ? pilihan : [p.kategori, ...pilihan]}
                        disabled={ubahKategoriId === p.id}
                        onUbah={(k) => ubahKategoriBaris(p, k)}
                      />
                    </>
                  }
                  aksi={
                    <button className="btn btn-red btn-sm" style={{ padding: '4px 8px', minHeight: 30 }} onClick={() => hapusPengeluaranBaris(p)} title="Hapus">
                      🗑️
                    </button>
                  }
                  catatan={
                    <>
                      {cocok && !lama && (
                        <button
                          type="button"
                          className="badge"
                          onClick={onBukaPembelian}
                          title="Barang dagangan dicatat di 🛒 Pembelian supaya stok & harga pokok ikut ter-update"
                          style={{ display: 'block', marginTop: 4, border: 'none', cursor: 'pointer', background: '#fef3c7', color: '#92400e', whiteSpace: 'normal', textAlign: 'left' }}
                        >
                          ⚠️ Barang dagangan ({cocok.nama})? Catat di 🛒 Pembelian, lalu hapus baris ini
                        </button>
                      )}
                      {cocok && lama && (
                        <button
                          type="button"
                          className="badge"
                          onClick={() => ubahKategoriBaris(p, KATEGORI_BELANJA_STOK)}
                          title={`Mirip barang "${cocok.nama}" di katalog — ketuk buat pindah ke ${KATEGORI_BELANJA_STOK}`}
                          style={{ display: 'block', marginTop: 4, border: 'none', cursor: 'pointer', whiteSpace: 'normal', textAlign: 'left', background: cocok.jenis === 'persis' ? '#dbeafe' : '#f1f5f9', color: '#1e40af' }}
                        >
                          📦 Cocok dengan katalog{cocok.jenis === 'mirip' ? ` (${cocok.nama}?)` : ''} → {KATEGORI_BELANJA_STOK}
                        </button>
                      )}
                    </>
                  }
                />
              )
            })}
          </div>

          <p style={{ marginTop: 10, fontWeight: 700 }}>
            Total Operasional: {formatRupiah(ringkasanBulanIni.biayaOp)} &nbsp;|&nbsp; Total Maintenance: {formatRupiah(ringkasanBulanIni.biayaMt)}
            {ringkasanBulanIni.belanjaStokCatatan > 0 && <> &nbsp;|&nbsp; {KATEGORI_BELANJA_STOK}: {formatRupiah(ringkasanBulanIni.belanjaStokCatatan)}</>}
            {ringkasanBulanIni.belanjaStokPembelian > 0 && <> &nbsp;|&nbsp; {LABEL_PEMBELIAN}: {formatRupiah(ringkasanBulanIni.belanjaStokPembelian)}</>}
          </p>
          {ringkasanBulanIni.belanjaStok > 0 && (
            <p style={{ fontSize: 12, color: '#888', marginTop: -6 }}>
              ⓘ {KATEGORI_BELANJA_STOK} &amp; {LABEL_PEMBELIAN} tidak dipotong dari Laba Bersih (modal barang dipotong waktu barangnya terjual).
            </p>
          )}
        </div>

        <div style={{ margin: '15px 0', padding: 15, background: '#fff7ed', borderRadius: 6, border: '1px solid #fed7aa' }}>
          <h3>🚚 Hutang Supplier</h3>
          <p style={{ fontSize: 12, color: '#888', marginTop: -6, marginBottom: 10 }}>
            ⓘ Catat tagihan dari supplier/distributor barang. Beda dari Pengeluaran, catatan Belum Lunas di sini tidak reset tiap bulan — tetap tampil sampai lunas. Bisa dibayar bertahap (dicicil); klik "💰 Bayar" buat catat tiap pembayaran & cetak kwitansi untuk supplier.
          </p>
          <form onSubmit={submitHutangSupplier} className="row" style={{ alignItems: 'flex-end' }}>
            <div className="field" style={{ flex: '1 1 160px' }}>
              <label>Nama Supplier</label>
              <input
                value={formHutangSupplier.namaSupplier}
                onChange={(e) => setFormHutangSupplier((f) => ({ ...f, namaSupplier: e.target.value }))}
                placeholder="Contoh: CV Sumber Jaya"
              />
            </div>
            <div className="field" style={{ flex: '2 1 200px' }}>
              <label>Deskripsi Barang</label>
              <input
                value={formHutangSupplier.deskripsi}
                onChange={(e) => setFormHutangSupplier((f) => ({ ...f, deskripsi: e.target.value }))}
                placeholder="Contoh: Oli Castrol 20 botol, Ban 5 set"
              />
            </div>
            <div className="field" style={{ flex: '1 1 140px' }}>
              <label>Nominal (Rp)</label>
              <input
                type="number"
                min="0"
                value={formHutangSupplier.nominal}
                onChange={(e) => setFormHutangSupplier((f) => ({ ...f, nominal: e.target.value }))}
                placeholder="0"
              />
            </div>
            <div className="field" style={{ flex: '1 1 140px' }}>
              <label>Tanggal</label>
              <input
                type="date"
                value={formHutangSupplier.tanggal}
                onChange={(e) => setFormHutangSupplier((f) => ({ ...f, tanggal: e.target.value }))}
              />
            </div>
            <button className="btn btn-sm" type="submit" disabled={savingHutangSupplier} style={{ marginBottom: 12 }}>
              {savingHutangSupplier ? 'Menyimpan…' : '➕ Tambah'}
            </button>
          </form>

          <div className="row" style={{ gap: 8, margin: '4px 0 8px' }}>
            <input
              value={cariHutang}
              onChange={(e) => setCariHutang(e.target.value)}
              placeholder="🔍 Cari supplier / deskripsi…"
              style={{ flex: '2 1 200px' }}
            />
            <select value={filterStatusHutang} onChange={(e) => setFilterStatusHutang(e.target.value)} style={{ flex: '1 1 140px' }}>
              <option value="">Semua Status</option>
              <option value="belum">🔴 Belum Lunas</option>
              <option value="lunas">✅ Lunas</option>
            </select>
            {hutangDifilter && (
              <button className="btn btn-sm" type="button" onClick={() => { setCariHutang(''); setFilterStatusHutang('') }}>
                ✖ Reset
              </button>
            )}
          </div>
          {hutangDifilter && (
            <p style={{ fontSize: 12, color: '#555', margin: '0 0 6px' }}>
              Hasil: {hutangTampil.length} dari {hutangSupplierUrut.length} catatan · Sisa belum lunas: {formatRupiah(hutangTampil.filter((h) => !h.lunas).reduce((s, h) => s + h.sisa, 0))}
            </p>
          )}

          <div className="table-wrap table-scroll">
            <table style={{ fontSize: 13 }}>
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Supplier</th>
                  <th>Deskripsi</th>
                  <th className="angka">Nominal</th>
                  <th className="tengah">Status</th>
                  <th className="tengah">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {hutangTampil.length === 0 && (
                  <tr>
                    <td colSpan={6} className="tengah" style={{ padding: 10, color: '#888' }}>
                      {hutangDifilter ? '🔍 Tidak ada yang cocok' : '📭 Belum ada catatan hutang supplier'}
                    </td>
                  </tr>
                )}
                {hutangTampil.map((h) => (
                  <tr key={h.id} className={!h.lunas ? 'baris-merah' : ''}>
                    <td>{h.tanggal}</td>
                    <td>{h.namaSupplier}</td>
                    <td>{h.deskripsi}</td>
                    <td className="angka">{formatRupiah(h.nominal)}</td>
                    <td className="tengah">
                      {h.lunas ? (
                        '✅ Lunas'
                      ) : (
                        <>
                          🔴 Belum Lunas
                          {h.totalDibayar > 0 && <><br /><small>Sisa: {formatRupiah(h.sisa)}</small></>}
                        </>
                      )}
                    </td>
                    <td className="tengah">
                      <div className="row" style={{ flexWrap: 'nowrap', gap: 4, justifyContent: 'center' }}>
                        <button className="btn btn-blue btn-sm" onClick={() => setDetailHutangId(h.id)}>
                          💰 {h.lunas ? 'Riwayat' : 'Bayar'}
                        </button>
                        <button className="btn btn-red btn-sm" onClick={() => hapusHutangSupplierBaris(h)}>
                          🗑️
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p style={{ marginTop: 10, fontWeight: 700 }}>Total Belum Lunas: {formatRupiah(totalHutangBelumLunas)}</p>
        </div>

        <div style={{ margin: '15px 0 0', padding: 10, background: '#fff', borderRadius: 6, border: '1px solid #e5e7eb', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <label style={{ fontWeight: 700, fontSize: 13 }}>⏰ Jam Masuk Standar:</label>
          <input
            type="time"
            value={pengSetting.jamMasukStandar}
            onChange={(e) => setPengSetting((s) => ({ ...s, jamMasukStandar: e.target.value }))}
            onBlur={simpanSetting}
            style={{ width: 110 }}
          />
          <span style={{ fontSize: 12, color: '#888' }}>
            ⓘ Dipakai untuk hitung potongan telat di tabel Gaji Staf &amp; Uang Saku Magang di bawah.
          </span>
        </div>

        <TabelGajiStaf
          daftar={daftarGajiStaf}
          labelBulanIni={labelBulanIni}
          simpanLembur={simpanLembur}
          bulanIni={bulanDipilih}
        />

        <TabelUangSakuMagang
          daftar={daftarUangSakuMagang}
          labelBulanIni={labelBulanIni}
          simpanLembur={simpanLembur}
          bulanIni={bulanDipilih}
        />

        <div style={{ margin: '15px 0', padding: 15, background: '#fff8e1', borderRadius: 6 }}>
          <h3>📈 Ringkasan Bulan Ini — {labelBulanIni}</h3>
          <p style={{ fontSize: 12, color: '#888', marginTop: -8, marginBottom: 10 }}>
            ⓘ Semua angka di kartu ini untuk bulan yang dipilih di atas. Total Omset = Total Semua Bayar di 🛒 Transaksi (bulan itu).
          </p>
          {(() => {
            const r = ringkasanBulanIni
            // Modal = penjualan − laba barang (bukan jumlah modal_keluar tersimpan), supaya
            // susunan angka di bawah selalu pas dijumlah walau ada transaksi lama yang diedit.
            const modalTerjual = r.omset - r.labaBarang
            const totalPotongan = r.diskonPoin + r.totalGajiStaf + r.totalUangSakuMagang + r.biayaOp + r.biayaMt
            return (
              <table className="tabel-ringkas">
                <tbody>
                  <JudulSeksi>🧾 Penjualan</JudulSeksi>
                  <BarisRingkas label="Total Omset" sub="barang + jasa, sudah dipotong diskon poin" nilai={r.totalOmset} tebal />
                  <BarisRingkas tanda="·" label="Penjualan Barang" nilai={r.omset} />
                  <BarisRingkas tanda="·" label="Jasa" nilai={r.totalJasa} />

                  <JudulSeksi>📊 Laba Kotor</JudulSeksi>
                  <BarisRingkas label="Penjualan Barang" nilai={r.omset} />
                  <BarisRingkas tanda="−" label="Modal barang terjual" sub="harga pokok × jumlah terjual" nilai={modalTerjual} merah />
                  <BarisRingkas tanda="=" label="Laba Barang" nilai={r.labaBarang} subtotal />
                  <BarisRingkas tanda="+" label="Jasa" nilai={r.totalJasa} />
                  <BarisRingkas tanda="=" label="Laba Kotor" nilai={r.labaKotor} subtotal tebal />

                  <JudulSeksi>➖ Potongan Bulan Ini</JudulSeksi>
                  <BarisRingkas label="Diskon Tukar Poin" nilai={r.diskonPoin} merah />
                  <BarisRingkas label="Gaji Staf" sub="termasuk bagi hasil mekanik" nilai={r.totalGajiStaf} merah />
                  <BarisRingkas label="Uang Saku Magang" nilai={r.totalUangSakuMagang} merah />
                  <BarisRingkas label="Biaya Operasional" nilai={r.biayaOp} merah />
                  <BarisRingkas label="Biaya Maintenance" nilai={r.biayaMt} merah />
                  <BarisRingkas tanda="=" label="Total Potongan" nilai={totalPotongan} subtotal tebal merah />

                  <tr style={{ fontWeight: 700, borderTop: '3px double #bbb', fontSize: 16 }}>
                    <td>
                      ✅ Laba Bersih
                      <small style={{ display: 'block', fontWeight: 400, color: '#888', fontSize: 12 }}>
                        <span style={{ whiteSpace: 'nowrap' }}>{formatRupiah(r.labaKotor)}</span> − <span style={{ whiteSpace: 'nowrap' }}>{formatRupiah(totalPotongan)}</span>
                      </small>
                    </td>
                    <td className={`angka ${r.labaBersih < 0 ? 'merah' : 'hijau'}`}>
                      {r.labaBersih < 0 ? '− ' : ''}{formatRupiah(Math.abs(r.labaBersih))}
                    </td>
                  </tr>
                </tbody>
              </table>
            )
          })()}
          {ringkasanBulanIni.labaBersih < 0 && (
            <p style={{ fontSize: 12, color: '#dc2626', marginTop: 6 }}>⚠️ Bulan ini rugi — Pembagian Laba Bersih di bawah jadi Rp 0.</p>
          )}

          <p style={{ fontWeight: 600, margin: '14px 0 4px' }}>ℹ️ Info lain (tidak mengubah Laba Bersih)</p>
          <table className="tabel-ringkas">
            <tbody>
              <tr onClick={() => setBukaBelumDibayar(true)} style={{ cursor: 'pointer' }} title="Lihat rincian">
                <td>
                  ⏳ <span style={{ textDecoration: 'underline dotted', textUnderlineOffset: 3 }}>Belum dibayar pelanggan</span>
                  {ringkasanBulanIni.jumlahBelumDibayar > 0 && <small style={{ color: '#888' }}> ({ringkasanBulanIni.jumlahBelumDibayar} transaksi)</small>}
                  {piutang.lain.length > 0 && (
                    <small style={{ display: 'block', color: '#c2410c' }}>+ bulan lain: {piutang.lain.length} transaksi · <span style={{ whiteSpace: 'nowrap' }}>{formatRupiah(piutang.totalLain)}</span></small>
                  )}
                </td>
                <td className={`angka ${ringkasanBulanIni.belumDibayar > 0 ? 'merah' : ''}`}>{formatRupiah(ringkasanBulanIni.belumDibayar)} ›</td>
              </tr>
              <tr><td>📦 Belanja Stok bulan ini</td><td className="angka">{formatRupiah(ringkasanBulanIni.belanjaStok)}</td></tr>
              <tr><td>🏪 Nilai stok di rak saat ini</td><td className="angka">{formatRupiah(nilaiStok)}</td></tr>
              {stokLamaBulanIni.length > 0 && (
                <tr>
                  <td>
                    📦 Stok lama (tanpa catatan belanja)
                    <small style={{ display: 'block', color: '#b45309' }}>
                      {stokLamaBulanIni.map((x) => `${x.nama} ×${x.jumlah}`).join(', ')} — kalau ini sebenarnya baru dibeli, belanjanya belum tercatat
                    </small>
                  </td>
                  <td className="angka" style={{ color: '#b45309' }}>{formatRupiah(stokLamaBulanIni.reduce((s, x) => s + x.nilai, 0))}</td>
                </tr>
              )}
              {pesananBelumDatang.jumlah > 0 && (
                <tr onClick={onBukaPembelian} style={{ cursor: onBukaPembelian ? 'pointer' : undefined }} title="Buka 🛒 Pembelian">
                  <td>
                    ⏳ <span style={{ textDecoration: 'underline dotted', textUnderlineOffset: 3 }}>Pesanan belum datang</span>
                    <small style={{ color: '#888' }}> ({pesananBelumDatang.jumlah} nota — sudah dibayar/hutang, belum masuk stok)</small>
                  </td>
                  <td className="angka" style={{ color: '#6d28d9' }}>{formatRupiah(pesananBelumDatang.total)} ›</td>
                </tr>
              )}
            </tbody>
          </table>
          <p style={{ fontSize: 12, color: '#888', marginTop: 8 }}>
            ⓘ Laba Bersih sudah termasuk transaksi yang belum dibayar penuh — uangnya belum tentu sudah di tangan. Belanja Stok bukan biaya: uangnya
            berubah jadi barang di rak (lihat Nilai stok), modalnya dipotong waktu barangnya terjual.
          </p>
        </div>

        <PembagianLabaBersih
          labaBersih={Math.max(0, ringkasanBulanIni.labaBersih)}
          labelBulanIni={labelBulanIni}
          persenPemilik={pengSetting.persenPemilik}
          persenCadangan={pengSetting.persenCadangan}
          onUbahPersenPemilik={(v) => setPengSetting((s) => ({ ...s, persenPemilik: v }))}
          onUbahPersenCadangan={(v) => setPengSetting((s) => ({ ...s, persenCadangan: v }))}
          onSimpanSetting={simpanSetting}
          investorList={investorList}
          tambahInvestor={tambahInvestor}
          ubahInvestor={ubahInvestor}
          hapusInvestor={hapusInvestor}
        />

        {bukaBelumDibayar && (
          <ModalBelumDibayar piutang={piutang} labelBulanIni={labelBulanIni} onClose={() => setBukaBelumDibayar(false)} />
        )}

        {detailHutang && (
          <ModalPembayaranSupplier
            h={detailHutang}
            formPembayaran={formPembayaran}
            setFormPembayaran={setFormPembayaran}
            savingPembayaran={savingPembayaran}
            onSubmit={submitPembayaran}
            onHapusPembayaran={hapusPembayaranBaris}
            onCetak={cetakKwitansiBaris}
            onClose={() => setDetailHutangId(null)}
          />
        )}
      </div>
    </div>
  )
}

const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
function tglPendek(iso) {
  const [, m, d] = (iso || '').split('-')
  return m ? `${parseInt(d, 10)} ${BULAN_PENDEK[parseInt(m, 10) - 1]}` : iso
}

function Chip({ warna, teks, children }) {
  return (
    <span className="badge" style={{ background: warna, color: teks, fontSize: 11, padding: '2px 7px', marginRight: 4 }}>
      {children}
    </span>
  )
}

// Kategori dalam bentuk chip kecil. <select> asli ditaruh transparan di atasnya (font 16px) — supaya
// di HP tetap buka pemilih bawaan, dan iOS nggak nge-zoom layar (zoom terjadi kalau font < 16px).
function PilihKategoriChip({ nilai, pilihan, disabled, onUbah }) {
  return (
    <span style={{ position: 'relative', display: 'inline-block' }}>
      <span className="badge" style={{ background: '#fce7f3', color: '#9d174d', fontSize: 11, padding: '2px 8px', opacity: disabled ? 0.5 : 1 }}>
        {nilai} ▾
      </span>
      <select
        value={nilai}
        disabled={disabled}
        onChange={(e) => onUbah(e.target.value)}
        aria-label="Ubah kategori"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', minHeight: 0, padding: 0, opacity: 0, fontSize: 16, cursor: 'pointer' }}
      >
        {pilihan.map((k) => (
          <option key={k} value={k}>{k}</option>
        ))}
      </select>
    </span>
  )
}

// Satu catatan Pengeluaran / 🛒 Pembelian sebagai kartu 2–3 baris (pengganti tabel 5 kolom yang harus
// di-scroll ke samping di HP): baris 1 deskripsi + nominal, baris 2 tanggal/kategori + aksi, baris 3 catatan.
function KartuPengeluaran({ deskripsi, nominal, info, aksi, catatan, abu }) {
  return (
    <div style={{ padding: '8px 10px', borderBottom: '1px solid #f3e8ee', background: abu ? '#f1f5f9' : undefined }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
        <span style={{ fontWeight: 600, fontSize: 14, overflowWrap: 'anywhere', minWidth: 0 }}>{deskripsi}</span>
        <b style={{ whiteSpace: 'nowrap', fontSize: 14 }}>{formatRupiah(nominal)}</b>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', marginTop: 4 }}>
        <span style={{ fontSize: 12, color: '#666', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}>{info}</span>
        {aksi}
      </div>
      {catatan}
    </div>
  )
}

// Baris tabel Ringkasan Bulan Ini. tanda: '+', '−', '=' (kolom kecil di kiri biar alur hitungnya
// kebaca). Potongan yang nilainya 0 dibuat abu-abu biar yang penting menonjol.
function JudulSeksi({ children }) {
  return (
    <tr>
      <td colSpan={2} style={{ paddingTop: 16, paddingBottom: 4, fontWeight: 700, fontSize: 13, color: '#6b7280', letterSpacing: 0.5, textTransform: 'uppercase', borderBottom: '1px solid #e5d9a8' }}>
        {children}
      </td>
    </tr>
  )
}

function BarisRingkas({ tanda = '', label, sub, nilai, tebal, subtotal, merah }) {
  const nol = !nilai
  const warna = nol && merah && !subtotal ? '#bbb' : undefined
  return (
    <tr style={{ fontWeight: tebal ? 700 : 400, borderTop: subtotal ? '2px solid #ccc' : undefined, color: warna }}>
      <td>
        <span style={{ display: 'inline-block', width: 16, fontWeight: 700, color: warna || '#666' }}>{tanda}</span>
        {label}
        {sub && <small style={{ display: 'block', fontWeight: 400, color: '#999', fontSize: 11, paddingLeft: 16 }}>{sub}</small>}
      </td>
      <td className={`angka ${merah && !nol ? 'merah' : ''}`}>{formatRupiah(nilai)}</td>
    </tr>
  )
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

function ModalBelumDibayar({ piutang, labelBulanIni, onClose }) {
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

function ModalPembayaranSupplier({ h, formPembayaran, setFormPembayaran, savingPembayaran, onSubmit, onHapusPembayaran, onCetak, onClose }) {
  // Dipakai buat hitung "sisa tagihan setelah pembayaran ini" per baris riwayat, karena kwitansi
  // butuh angka itu (h.pembayaran sudah terurut tanggal naik).
  let kumulatif = 0
  const denganSisa = h.pembayaran.map((p) => {
    kumulatif += p.nominal || 0
    return { ...p, sisaSetelah: Math.max(0, h.nominal - kumulatif) }
  })

  return (
    <Modal title={`💰 Pembayaran — ${h.namaSupplier}`} onClose={onClose}>
      <p style={{ marginBottom: 4 }}>{h.deskripsi}</p>
      <p style={{ fontSize: 13 }}>
        Total Tagihan: <strong>{formatRupiah(h.nominal)}</strong> &nbsp;|&nbsp;
        Sudah Dibayar: <strong>{formatRupiah(h.totalDibayar)}</strong> &nbsp;|&nbsp;
        Sisa: <strong className={h.sisa > 0 ? 'merah' : 'hijau'}>{formatRupiah(h.sisa)}</strong>
      </p>

      {denganSisa.length > 0 && (
        <div className="table-wrap" style={{ marginTop: 10 }}>
          <table style={{ fontSize: 12 }}>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th className="angka">Nominal</th>
                <th className="tengah">Cetak</th>
                <th className="tengah">Hapus</th>
              </tr>
            </thead>
            <tbody>
              {denganSisa.map((p) => (
                <tr key={p.id}>
                  <td>{p.tanggal}</td>
                  <td className="angka">{formatRupiah(p.nominal)}</td>
                  <td className="tengah">
                    <button className="btn btn-blue btn-sm" onClick={() => onCetak(h, p, p.sisaSetelah)}>🖨️</button>
                  </td>
                  <td className="tengah">
                    <button className="btn btn-red btn-sm" onClick={() => onHapusPembayaran(p)}>🗑️</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {h.sisa > 0 && (
        <form onSubmit={onSubmit} className="row" style={{ alignItems: 'flex-end', marginTop: 14 }}>
          <div className="field" style={{ flex: '1 1 140px' }}>
            <label>Tanggal Bayar</label>
            <input
              type="date"
              value={formPembayaran.tanggal}
              onChange={(e) => setFormPembayaran((f) => ({ ...f, tanggal: e.target.value }))}
            />
          </div>
          <div className="field" style={{ flex: '1 1 140px' }}>
            <label>Nominal (Rp)</label>
            <input
              type="number"
              min="0"
              max={h.sisa}
              value={formPembayaran.nominal}
              onChange={(e) => setFormPembayaran((f) => ({ ...f, nominal: e.target.value }))}
              placeholder="0"
            />
          </div>
          <button className="btn btn-sm" type="submit" disabled={savingPembayaran} style={{ marginBottom: 12 }}>
            {savingPembayaran ? 'Menyimpan…' : '➕ Catat Pembayaran'}
          </button>
        </form>
      )}
    </Modal>
  )
}

function hitungRekapAbsensi(daftarAbsensi, bulan, nama) {
  const data = daftarAbsensi.filter((a) => a.bulan === bulan && a.nama === nama)
  return {
    hadir: data.filter((a) => a.status === 'Hadir').length,
    setengah: data.filter((a) => a.status === 'Setengah Hari').length,
    izin: data.filter((a) => a.status === 'Izin').length,
    tanpaKabar: data.filter((a) => a.status === 'Tanpa Keterangan').length,
  }
}

function hitungTanggalMangkir(daftarAbsensi, bulan, nama) {
  return daftarAbsensi
    .filter((a) => a.bulan === bulan && a.nama === nama && a.status === 'Tanpa Keterangan')
    .map((a) => a.tanggal)
    .sort()
}

// Menit terlambat & potongannya bulan ini — cuma dihitung dari hari berstatus "Hadir" yang jam datangnya
// lewat dari jam masuk standar. Setengah Hari/Izin/Tanpa Keterangan tidak dihitung di sini.
// Potongan telat PER HARI dibatasi maksimal sebesar denda mangkir staf itu sendiri, supaya telat
// ekstrem (mis. 50+ menit) tidak lebih mahal daripada mangkir seharian penuh.
// rincian = daftar per-hari (tanggal, menit, potongan) supaya bisa ditampilkan detail saat diklik.
function hitungPotonganTerlambat(daftarAbsensi, bulan, nama, jamMasukStandar, nominalTelatPerMenit, nominalMangkir) {
  const [jamStd, menitStd] = (jamMasukStandar || '09:00').split(':').map(Number)
  const standarMenit = jamStd * 60 + menitStd
  const rincian = daftarAbsensi
    .filter((a) => a.bulan === bulan && a.nama === nama && a.status === 'Hadir' && a.jamDatang)
    .map((a) => {
      const [j, m] = a.jamDatang.split(':').map(Number)
      if (Number.isNaN(j) || Number.isNaN(m)) return null
      const menit = Math.max(0, j * 60 + m - standarMenit)
      if (menit === 0) return null
      const potongan = Math.min(menit * nominalTelatPerMenit, nominalMangkir)
      return { tanggal: a.tanggal, jamDatang: a.jamDatang, menit, potongan }
    })
    .filter(Boolean)
    .sort((a, b) => (a.tanggal || '').localeCompare(b.tanggal || ''))
  return {
    menitTerlambat: rincian.reduce((s, r) => s + r.menit, 0),
    potonganTerlambat: rincian.reduce((s, r) => s + r.potongan, 0),
    rincianTerlambat: rincian,
  }
}

// Bagi hasil jasa bulan ini buat satu mekanik, dihitung dari transaksi yang mengikutsertakan
// dia di mekanikItems (transaksi baru, multi-mekanik) atau namaMekanik (transaksi lama, single
// mekanik — sebelum fitur multi-mekanik ada). Untuk transaksi baru, % yang dipakai adalah %
// yang DIKUNCI di transaksi itu sendiri (mekanikItems[].persen), bukan % staf saat ini — supaya
// transaksi lama tidak berubah kalau % staf diubah belakangan. Transaksi lama (tanpa mekanikItems)
// tetap pakai % staf saat ini seperti perilaku lama, karena memang tidak ada % yang dikunci dulu.
// "Solo" = cuma 1 mekanik di transaksi itu, "Bersama" = 2 mekanik atau lebih.
function hitungBagiHasilBulanIni(riwayat, bulan, namaMekanik, persenBagiHasilStaffSaatIni) {
  const [thn, bln] = bulan.split('-').map(Number)
  const hasil = { jumlahJasa: 0, nilaiJasa: 0, bagiHasilSolo: 0, bagiHasilBersama: 0, jumlahSolo: 0, jumlahBersama: 0, rincian: [] }

  riwayat.forEach((r) => {
    const t = ambilTanggalDariTeks(r.tgl)
    if (!t || t.getFullYear() !== thn || t.getMonth() + 1 !== bln) return

    const items = r.mekanikItems
    if (items && items.length > 0) {
      const entry = items.find((m) => m.nama === namaMekanik)
      if (!entry) return
      const kontribusi = Math.round(((r.biayaJasa || 0) * entry.persen) / 100)
      hasil.jumlahJasa += 1
      hasil.nilaiJasa += r.biayaJasa || 0
      hasil.rincian.push({
        tgl: r.tgl,
        biayaJasa: r.biayaJasa || 0,
        persen: entry.persen,
        kontribusi,
        rekanKerja: items.filter((m) => m.nama !== namaMekanik).map((m) => m.nama),
      })
      if (items.length > 1) {
        hasil.bagiHasilBersama += kontribusi
        hasil.jumlahBersama += 1
      } else {
        hasil.bagiHasilSolo += kontribusi
        hasil.jumlahSolo += 1
      }
    } else if (r.namaMekanik === namaMekanik) {
      const persen = persenBagiHasilStaffSaatIni ?? 8
      const kontribusi = Math.round(((r.biayaJasa || 0) * persen) / 100)
      hasil.jumlahJasa += 1
      hasil.nilaiJasa += r.biayaJasa || 0
      hasil.rincian.push({ tgl: r.tgl, biayaJasa: r.biayaJasa || 0, persen, kontribusi, rekanKerja: [] })
      hasil.bagiHasilSolo += kontribusi
      hasil.jumlahSolo += 1
    }
  })

  hasil.rincian.sort((a, b) => (a.tgl || '').localeCompare(b.tgl || ''))
  hasil.bagiHasilTotal = hasil.bagiHasilSolo + hasil.bagiHasilBersama
  return hasil
}

function hitungDaftarGajiStaf(staffList, daftarAbsensi, riwayat, lembur, bulanIni, jamMasukStandar) {
  return staffList
    .filter((s) => s.aktif && s.jabatan !== 'Magang')
    .map((s) => {
      const rekap = hitungRekapAbsensi(daftarAbsensi, bulanIni, s.nama)
      // Kasir tidak melayani jasa servis, jadi jasa/bagi hasil tidak berlaku buat jabatan ini.
      const bagiHasilInfo =
        s.jabatan === 'Kasir'
          ? { jumlahJasa: 0, nilaiJasa: 0, bagiHasilSolo: 0, bagiHasilBersama: 0, bagiHasilTotal: 0, jumlahSolo: 0, jumlahBersama: 0, rincian: [] }
          : hitungBagiHasilBulanIni(riwayat, bulanIni, s.nama, s.persenBagiHasil ?? 8)
      const jamLembur = lembur.find((l) => l.staffKode === s.kode && l.bulan === bulanIni)?.jam || 0
      const bagiHasil = bagiHasilInfo.bagiHasilTotal
      const lemburNominal = Math.round((s.uangLemburPerJam || 10000) * jamLembur)

      // Freelance dikecualikan dari potongan telat/mangkir — dia sudah otomatis "kena" lewat
      // gajiPokok x hari hadir di bawah (hari mangkir memang tidak dibayar sama sekali), jadi
      // denda tambahan di sini cuma akan jadi penalti ganda.
      const { menitTerlambat, potonganTerlambat, rincianTerlambat } =
        s.jabatan === 'Freelance'
          ? { menitTerlambat: 0, potonganTerlambat: 0, rincianTerlambat: [] }
          : hitungPotonganTerlambat(daftarAbsensi, bulanIni, s.nama, jamMasukStandar, s.nominalTelatPerMenit ?? 1000, s.nominalMangkir ?? 50000)
      const rincianMangkir = s.jabatan === 'Freelance' ? [] : hitungTanggalMangkir(daftarAbsensi, bulanIni, s.nama)
      const potonganMangkir = s.jabatan === 'Freelance' ? 0 : (s.nominalMangkir ?? 50000) * rekap.tanpaKabar
      const potongan = potonganTerlambat + potonganMangkir

      let total
      if (s.jabatan === 'Freelance') {
        // Freelance dibayar per hari hadir (harian penuh + setengah hari), bukan gaji bulanan tetap.
        const totalHarian = Math.round((s.gajiPokok || 0) * rekap.hadir + (s.gajiPokok || 0) * 0.5 * rekap.setengah)
        total = totalHarian - potongan + bagiHasil + lemburNominal
      } else {
        total = (s.gajiPokok || 0) - potongan + bagiHasil + lemburNominal
      }
      return {
        ...s, rekap, bagiHasilInfo, jamLembur, bagiHasil, lemburNominal,
        menitTerlambat, potonganTerlambat, rincianTerlambat, potonganMangkir, rincianMangkir, potongan, total,
      }
    })
}

function hitungDaftarUangSakuMagang(staffList, daftarAbsensi, lembur, bulanIni, jamMasukStandar) {
  return staffList
    .filter((s) => s.aktif && s.jabatan === 'Magang')
    .map((s) => {
      const rekap = hitungRekapAbsensi(daftarAbsensi, bulanIni, s.nama)
      const jamLembur = lembur.find((l) => l.staffKode === s.kode && l.bulan === bulanIni)?.jam || 0
      const lemburNominal = Math.round((s.uangLemburPerJam || 10000) * jamLembur)

      const { menitTerlambat, potonganTerlambat, rincianTerlambat } = hitungPotonganTerlambat(
        daftarAbsensi, bulanIni, s.nama, jamMasukStandar, s.nominalTelatPerMenit ?? 1000, s.nominalMangkir ?? 50000,
      )
      const rincianMangkir = hitungTanggalMangkir(daftarAbsensi, bulanIni, s.nama)
      const potonganMangkir = (s.nominalMangkir ?? 50000) * rekap.tanpaKabar
      const potongan = potonganTerlambat + potonganMangkir

      const total = (s.uangMakan || 0) + (s.uangBensin || 0) - potongan + lemburNominal
      return {
        ...s, rekap, jamLembur, lemburNominal,
        menitTerlambat, potonganTerlambat, rincianTerlambat, potonganMangkir, rincianMangkir, potongan, total,
      }
    })
}

function InputLembur({ nilaiAwal, onSimpan }) {
  const [nilai, setNilai] = useState(nilaiAwal)

  useEffect(() => {
    setNilai(nilaiAwal)
  }, [nilaiAwal])

  return (
    <input
      type="number"
      min="0"
      value={nilai}
      onChange={(e) => setNilai(e.target.value)}
      onBlur={() => onSimpan(parseFloat(nilai) || 0)}
      style={{ width: 60, padding: 4, minHeight: 'auto', textAlign: 'right' }}
    />
  )
}

function ModalDetailPotongan({ s, onClose }) {
  return (
    <Modal title={`📋 Detail Potongan — ${s.nama}`} onClose={onClose}>
      <h4 style={{ margin: '4px 0' }}>⏰ Telat ({s.rincianTerlambat.length} hari)</h4>
      {s.rincianTerlambat.length === 0 ? (
        <p style={{ color: '#888', fontSize: 13 }}>Tidak ada keterlambatan bulan ini.</p>
      ) : (
        <div className="table-wrap">
          <table style={{ fontSize: 12 }}>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th className="tengah">Jam Datang</th>
                <th className="tengah">Telat</th>
                <th className="angka">Potongan</th>
              </tr>
            </thead>
            <tbody>
              {s.rincianTerlambat.map((r) => (
                <tr key={r.tanggal}>
                  <td>{r.tanggal}</td>
                  <td className="tengah">{r.jamDatang}</td>
                  <td className="tengah">{r.menit} menit</td>
                  <td className="angka merah">−{formatRupiah(r.potongan)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h4 style={{ margin: '15px 0 4px' }}>🚫 Mangkir ({s.rincianMangkir.length} hari)</h4>
      {s.rincianMangkir.length === 0 ? (
        <p style={{ color: '#888', fontSize: 13 }}>Tidak ada Tanpa Keterangan bulan ini.</p>
      ) : (
        <div className="table-wrap">
          <table style={{ fontSize: 12 }}>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th className="angka">Potongan</th>
              </tr>
            </thead>
            <tbody>
              {s.rincianMangkir.map((tgl) => (
                <tr key={tgl}>
                  <td>{tgl}</td>
                  <td className="angka merah">−{formatRupiah(s.nominalMangkir ?? 50000)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p style={{ marginTop: 12, fontWeight: 700, textAlign: 'right' }}>Total Potongan: {formatRupiah(s.potongan)}</p>
    </Modal>
  )
}

function ModalDetailBagiHasil({ s, onClose }) {
  return (
    <Modal title={`💼 Detail Bagi Hasil — ${s.nama}`} onClose={onClose}>
      {s.bagiHasilInfo.rincian.length === 0 ? (
        <p style={{ color: '#888', fontSize: 13 }}>Belum ada jasa yang dilayani bulan ini.</p>
      ) : (
        <div className="table-wrap">
          <table style={{ fontSize: 12 }}>
            <thead>
              <tr>
                <th>Tanggal</th>
                <th className="angka">Nilai Jasa</th>
                <th className="tengah">%</th>
                <th className="angka">Kontribusi</th>
                <th>Rekan Kerja</th>
              </tr>
            </thead>
            <tbody>
              {s.bagiHasilInfo.rincian.map((r, i) => (
                <tr key={i}>
                  <td>{r.tgl}</td>
                  <td className="angka">{formatRupiah(r.biayaJasa)}</td>
                  <td className="tengah">{r.persen}%</td>
                  <td className="angka hijau">{formatRupiah(r.kontribusi)}</td>
                  <td>{r.rekanKerja.length > 0 ? r.rekanKerja.join(', ') : <span style={{ color: '#888' }}>Solo</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p style={{ marginTop: 12, fontWeight: 700, textAlign: 'right' }}>Total Bagi Hasil: {formatRupiah(s.bagiHasil)}</p>
    </Modal>
  )
}

function TabelGajiStaf({ daftar, bulanIni, labelBulanIni, simpanLembur }) {
  const { notify } = useUI()
  const [detailPotongan, setDetailPotongan] = useState(null)
  const [detailBagiHasil, setDetailBagiHasil] = useState(null)

  async function ubahLembur(kode, nilai) {
    try {
      await simpanLembur(kode, bulanIni, nilai)
    } catch (err) {
      notify('❌ Gagal menyimpan jam lembur: ' + err.message, 'error')
    }
  }

  function cetak(s) {
    const potonganRincian = [
      ...(s.potonganTerlambat > 0 ? [{ label: `Potongan Telat (${s.menitTerlambat} menit)`, nilai: -s.potonganTerlambat }] : []),
      ...(s.potonganMangkir > 0 ? [{ label: `Potongan Mangkir (${s.rekap.tanpaKabar} hari)`, nilai: -s.potonganMangkir }] : []),
    ]
    const bagiHasilRincian = [
      ...(s.bagiHasilInfo.bagiHasilSolo > 0 ? [{ label: `Bagi Hasil Solo (${s.bagiHasilInfo.jumlahSolo}× jasa)`, nilai: s.bagiHasilInfo.bagiHasilSolo }] : []),
      ...(s.bagiHasilInfo.bagiHasilBersama > 0 ? [{ label: `Bagi Hasil Bersama (${s.bagiHasilInfo.jumlahBersama}× jasa)`, nilai: s.bagiHasilInfo.bagiHasilBersama }] : []),
    ]
    const rincian =
      s.jabatan === 'Freelance'
        ? [
            { label: `Gaji Harian × ${s.rekap.hadir} hari penuh`, nilai: Math.round((s.gajiPokok || 0) * s.rekap.hadir) },
            ...(s.rekap.setengah > 0
              ? [{ label: `Gaji Harian × ${s.rekap.setengah} setengah hari`, nilai: Math.round((s.gajiPokok || 0) * 0.5 * s.rekap.setengah) }]
              : []),
            ...potonganRincian,
            ...bagiHasilRincian,
            { label: `Uang Lembur (${s.jamLembur} jam × ${formatRupiah(s.uangLemburPerJam || 10000)})`, nilai: s.lemburNominal },
          ]
        : [
            { label: 'Gaji Pokok', nilai: s.gajiPokok || 0 },
            ...potonganRincian,
            ...bagiHasilRincian,
            { label: `Uang Lembur (${s.jamLembur} jam × ${formatRupiah(s.uangLemburPerJam || 10000)})`, nilai: s.lemburNominal },
          ]
    cetakSlipGaji({
      judul: 'SLIP GAJI & BAGI HASIL',
      nama: s.nama,
      jabatan: s.jabatan,
      labelPeriode: labelBulanIni,
      rekap: s.rekap,
      rincian,
      total: s.total,
    })
  }

  return (
    <div style={{ margin: '15px 0', padding: 15, background: '#eef2ff', borderRadius: 6, border: '1px solid #c7d2fe' }}>
      <h3>🔧 Gaji Staf (Mekanik/Kasir/Lainnya) — {labelBulanIni}</h3>
      <p style={{ fontSize: 12, color: '#888', marginTop: -6, marginBottom: 8 }}>
        ⓘ % Bagi Hasil Jasa di Staff cuma dipakai sebagai default saat mekanik kerja solo (maks. 40%). Kalau lebih dari satu mekanik mengerjakan satu transaksi, % masing-masing ditentukan langsung di Transaksi saat itu (total maks. 40% dari nilai jasa transaksi itu).
      </p>
      <div className="table-wrap">
        <table style={{ fontSize: 12 }}>
          <thead>
            <tr>
              <th className="tengah">Aksi</th>
              <th>Nama</th>
              <th>Jabatan</th>
              <th className="angka">Gaji Pokok</th>
              <th className="tengah">Jasa Dilayani</th>
              <th className="angka">Bagi Hasil</th>
              <th className="tengah">Jam Lembur</th>
              <th className="angka">Nominal Lembur</th>
              <th className="angka">Potongan</th>
              <th className="angka">Total Diterima</th>
            </tr>
          </thead>
          <tbody>
            {daftar.length === 0 && (
              <tr>
                <td colSpan={10} className="tengah" style={{ padding: 10, color: '#888' }}>
                  📭 Belum ada staf aktif (Mekanik/Kasir/Freelance/Lainnya)
                </td>
              </tr>
            )}
            {daftar.map((s) => (
              <tr key={s.kode}>
                <td className="tengah">
                  <button className="btn btn-blue btn-sm" onClick={() => cetak(s)}>
                    🖨️
                  </button>
                </td>
                <td>{s.nama}</td>
                <td>{s.jabatan}</td>
                <td className="angka">{formatRupiah(s.gajiPokok || 0)}</td>
                <td className="tengah">
                  {s.jabatan === 'Kasir' ? '−' : `${s.bagiHasilInfo.jumlahJasa}× (${formatRupiah(s.bagiHasilInfo.nilaiJasa)})`}
                </td>
                <td
                  className="angka"
                  style={(s.jabatan !== 'Kasir' && s.bagiHasilInfo.rincian.length > 0) ? { cursor: 'pointer', textDecoration: 'underline dotted' } : undefined}
                  title={(s.jabatan !== 'Kasir' && s.bagiHasilInfo.rincian.length > 0) ? 'Klik untuk lihat rincian' : undefined}
                  onClick={() => s.jabatan !== 'Kasir' && s.bagiHasilInfo.rincian.length > 0 && setDetailBagiHasil(s)}
                >
                  {s.jabatan === 'Kasir' ? (
                    '−'
                  ) : (
                    <>
                      {formatRupiah(s.bagiHasil)}
                      {(s.bagiHasilInfo.bagiHasilSolo > 0 || s.bagiHasilInfo.bagiHasilBersama > 0) && (
                        <div style={{ fontSize: 10, fontWeight: 400, color: '#888' }}>
                          {s.bagiHasilInfo.bagiHasilSolo > 0 && <div>Solo {s.bagiHasilInfo.jumlahSolo}×: {formatRupiah(s.bagiHasilInfo.bagiHasilSolo)}</div>}
                          {s.bagiHasilInfo.bagiHasilBersama > 0 && <div>Bersama {s.bagiHasilInfo.jumlahBersama}×: {formatRupiah(s.bagiHasilInfo.bagiHasilBersama)}</div>}
                        </div>
                      )}
                    </>
                  )}
                </td>
                <td className="tengah">
                  <InputLembur nilaiAwal={s.jamLembur} onSimpan={(v) => ubahLembur(s.kode, v)} />
                </td>
                <td className="angka">{formatRupiah(s.lemburNominal)}</td>
                <td
                  className="angka merah"
                  style={(s.potonganTerlambat > 0 || s.potonganMangkir > 0) ? { cursor: 'pointer', textDecoration: 'underline dotted' } : undefined}
                  title={(s.potonganTerlambat > 0 || s.potonganMangkir > 0) ? 'Klik untuk lihat rincian' : undefined}
                  onClick={() => (s.potonganTerlambat > 0 || s.potonganMangkir > 0) && setDetailPotongan(s)}
                >
                  {formatRupiah(s.potongan)}
                  {(s.potonganTerlambat > 0 || s.potonganMangkir > 0) && (
                    <div style={{ fontSize: 10, fontWeight: 400, color: '#888' }}>
                      {s.potonganTerlambat > 0 && <div>Telat {s.menitTerlambat}mnt: −{formatRupiah(s.potonganTerlambat)}</div>}
                      {s.potonganMangkir > 0 && <div>Mangkir {s.rekap.tanpaKabar}× : −{formatRupiah(s.potonganMangkir)}</div>}
                    </div>
                  )}
                </td>
                <td className="angka" style={{ fontWeight: 700 }}>
                  {formatRupiah(Math.max(0, s.total))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p style={{ fontSize: 12, color: '#888', marginTop: 8 }}>
        ⓘ "Jasa Dilayani" dihitung otomatis dari Transaksi bulan ini yang mengikutsertakan staf ini sebagai mekanik (tidak berlaku untuk Kasir). Transaksi tanpa mekanik dipilih belum ikut terhitung ke siapa pun.
        <br />
        ⓘ Freelance: kolom "Gaji Pokok" adalah gaji harian, Total dihitung dari jumlah hari hadir × gaji harian (bukan gaji bulanan tetap).
        <br />
        ⓘ Denda Telat/Mangkir diatur per staf di halaman Staff, dihitung dari "Jam Masuk Standar" di atas. Klik nominal Potongan untuk lihat rincian per hari. Freelance dikecualikan dari denda ini (lihat poin di atas).
        <br />
        ⓘ Klik nominal Bagi Hasil untuk lihat rincian jasa & pembagian per transaksi.
      </p>
      {detailPotongan && <ModalDetailPotongan s={detailPotongan} onClose={() => setDetailPotongan(null)} />}
      {detailBagiHasil && <ModalDetailBagiHasil s={detailBagiHasil} onClose={() => setDetailBagiHasil(null)} />}
    </div>
  )
}

function TabelUangSakuMagang({ daftar, bulanIni, labelBulanIni, simpanLembur }) {
  const { notify } = useUI()
  const [detailPotongan, setDetailPotongan] = useState(null)

  async function ubahLembur(kode, nilai) {
    try {
      await simpanLembur(kode, bulanIni, nilai)
    } catch (err) {
      notify('❌ Gagal menyimpan jam lembur: ' + err.message, 'error')
    }
  }

  function cetak(s) {
    cetakSlipGaji({
      judul: 'SLIP UANG SAKU MAGANG',
      nama: s.nama,
      jabatan: 'Magang',
      labelPeriode: labelBulanIni,
      rekap: s.rekap,
      rincian: [
        { label: 'Uang Makan', nilai: s.uangMakan || 0 },
        { label: 'Uang Bensin', nilai: s.uangBensin || 0 },
        ...(s.potonganTerlambat > 0 ? [{ label: `Potongan Telat (${s.menitTerlambat} menit)`, nilai: -s.potonganTerlambat }] : []),
        ...(s.potonganMangkir > 0 ? [{ label: `Potongan Mangkir (${s.rekap.tanpaKabar} hari)`, nilai: -s.potonganMangkir }] : []),
        { label: `Uang Lembur (${s.jamLembur} jam × ${formatRupiah(s.uangLemburPerJam || 10000)})`, nilai: s.lemburNominal },
      ],
      total: s.total,
    })
  }

  return (
    <div style={{ margin: '15px 0', padding: 15, background: '#f0fdf4', borderRadius: 6, border: '1px solid #bbf7d0' }}>
      <h3>🧑‍🎓 Uang Saku Magang — {labelBulanIni}</h3>
      <div className="table-wrap">
        <table style={{ fontSize: 12 }}>
          <thead>
            <tr>
              <th className="tengah">Aksi</th>
              <th>Nama</th>
              <th>Mulai</th>
              <th>Selesai</th>
              <th className="angka">Uang Makan</th>
              <th className="angka">Uang Bensin</th>
              <th className="tengah">Jam Lembur</th>
              <th className="angka">Nominal Lembur</th>
              <th className="angka">Potongan</th>
              <th className="angka">Total</th>
            </tr>
          </thead>
          <tbody>
            {daftar.length === 0 && (
              <tr>
                <td colSpan={10} className="tengah" style={{ padding: 10, color: '#888' }}>
                  📭 Belum ada staf magang aktif
                </td>
              </tr>
            )}
            {daftar.map((s) => (
              <tr key={s.kode}>
                <td className="tengah">
                  <button className="btn btn-blue btn-sm" onClick={() => cetak(s)}>
                    🖨️
                  </button>
                </td>
                <td>{s.nama}</td>
                <td>{s.tanggalMulai || '—'}</td>
                <td>{s.tanggalKeluar || '—'}</td>
                <td className="angka">{formatRupiah(s.uangMakan || 0)}</td>
                <td className="angka">{formatRupiah(s.uangBensin || 0)}</td>
                <td className="tengah">
                  <InputLembur nilaiAwal={s.jamLembur} onSimpan={(v) => ubahLembur(s.kode, v)} />
                </td>
                <td className="angka">{formatRupiah(s.lemburNominal)}</td>
                <td
                  className="angka merah"
                  style={(s.potonganTerlambat > 0 || s.potonganMangkir > 0) ? { cursor: 'pointer', textDecoration: 'underline dotted' } : undefined}
                  title={(s.potonganTerlambat > 0 || s.potonganMangkir > 0) ? 'Klik untuk lihat rincian' : undefined}
                  onClick={() => (s.potonganTerlambat > 0 || s.potonganMangkir > 0) && setDetailPotongan(s)}
                >
                  {formatRupiah(s.potongan)}
                  {(s.potonganTerlambat > 0 || s.potonganMangkir > 0) && (
                    <div style={{ fontSize: 10, fontWeight: 400, color: '#888' }}>
                      {s.potonganTerlambat > 0 && <div>Telat {s.menitTerlambat}mnt: −{formatRupiah(s.potonganTerlambat)}</div>}
                      {s.potonganMangkir > 0 && <div>Mangkir {s.rekap.tanpaKabar}× : −{formatRupiah(s.potonganMangkir)}</div>}
                    </div>
                  )}
                </td>
                <td className="angka" style={{ fontWeight: 700 }}>
                  {formatRupiah(Math.max(0, s.total))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {detailPotongan && <ModalDetailPotongan s={detailPotongan} onClose={() => setDetailPotongan(null)} />}
    </div>
  )
}

function InputInvestorNama({ nilaiAwal, onSimpan }) {
  const [nilai, setNilai] = useState(nilaiAwal)
  return (
    <input
      value={nilai}
      onChange={(e) => setNilai(e.target.value)}
      onBlur={() => { if (nilai.trim() && nilai !== nilaiAwal) onSimpan(nilai) }}
      placeholder="Nama Investor"
      style={{ minWidth: 120 }}
    />
  )
}

function InputInvestorPersen({ nilaiAwal, onSimpan }) {
  const [nilai, setNilai] = useState(nilaiAwal)
  return (
    <input
      type="number"
      min="0"
      max="100"
      value={nilai}
      onChange={(e) => setNilai(e.target.value)}
      onBlur={() => {
        const v = parseFloat(nilai) || 0
        if (v !== nilaiAwal) onSimpan(v)
      }}
      style={{ width: 70 }}
    />
  )
}

function PembagianLabaBersih({
  labaBersih,
  labelBulanIni,
  persenPemilik,
  persenCadangan,
  onUbahPersenPemilik,
  onUbahPersenCadangan,
  onSimpanSetting,
  investorList,
  tambahInvestor,
  ubahInvestor,
  hapusInvestor,
}) {
  const { notify, confirm } = useUI()
  const [namaBaru, setNamaBaru] = useState('')
  const [persenBaru, setPersenBaru] = useState('')
  const [saving, setSaving] = useState(false)

  const totalPersenInvestor = investorList.reduce((s, x) => s + (x.persen || 0), 0)
  const totalNominalInvestor = investorList.reduce((s, x) => s + Math.round((labaBersih * (x.persen || 0)) / 100), 0)
  const nominalPemilik = Math.round((labaBersih * persenPemilik) / 100)
  const nominalCadangan = Math.round((labaBersih * persenCadangan) / 100)
  const totalPersenSemua = persenPemilik + totalPersenInvestor + persenCadangan
  const seimbang = totalPersenSemua === 100

  async function submitTambah(e) {
    e.preventDefault()
    if (!namaBaru.trim()) {
      notify('⚠️ Isi nama investor!', 'error')
      return
    }
    setSaving(true)
    try {
      await tambahInvestor({ nama: namaBaru.trim(), persen: parseFloat(persenBaru) || 0 })
      setNamaBaru('')
      setPersenBaru('')
    } catch (err) {
      notify('❌ Gagal menyimpan ke cloud: ' + err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  async function ubahNama(inv, nama) {
    try {
      await ubahInvestor(inv.id, { nama, persen: inv.persen })
    } catch (err) {
      notify('❌ Gagal menyimpan ke cloud: ' + err.message, 'error')
    }
  }

  async function ubahPersen(inv, persen) {
    try {
      await ubahInvestor(inv.id, { nama: inv.nama, persen })
    } catch (err) {
      notify('❌ Gagal menyimpan ke cloud: ' + err.message, 'error')
    }
  }

  async function hapus(inv) {
    const ok = await confirm(`⚠️ Hapus investor "${inv.nama}"?`)
    if (!ok) return
    try {
      await hapusInvestor(inv.id)
    } catch (err) {
      notify('❌ Gagal menghapus di cloud: ' + err.message, 'error')
    }
  }

  function cetak(inv) {
    cetakSlipInvestor({
      nama: inv.nama,
      persen: inv.persen || 0,
      labaBersih,
      nominal: Math.round((labaBersih * (inv.persen || 0)) / 100),
      labelPeriode: labelBulanIni,
    })
  }

  return (
    <div style={{ margin: '15px 0', padding: 15, background: '#fefce8', borderRadius: 6, border: '1px solid #fde68a' }}>
      <h3>💰 Pembagian Laba Bersih — {labelBulanIni}</h3>
      <p style={{ fontSize: 12, color: '#888', marginTop: -6, marginBottom: 10 }}>
        ⓘ Dasar pembagian: Laba Bersih {formatRupiah(labaBersih)} (lihat "✅ Laba Bersih" di Ringkasan Bulan Ini).
      </p>

      <h4 style={{ margin: '8px 0' }}>👤 Bagian Pemilik</h4>
      <div className="row" style={{ alignItems: 'center' }}>
        <label>Persentase Pemilik:</label>
        <input
          type="number"
          min="0"
          max="100"
          value={persenPemilik}
          onChange={(e) => onUbahPersenPemilik(parseInt(e.target.value, 10) || 0)}
          onBlur={onSimpanSetting}
          style={{ width: 70 }}
        />
        <span>% — Nominal: <strong>{formatRupiah(nominalPemilik)}</strong></span>
      </div>

      <h4 style={{ margin: '15px 0 8px' }}>🤝 Daftar Investor</h4>
      <div className="table-wrap">
        <table style={{ fontSize: 12 }}>
          <thead>
            <tr>
              <th>Nama Investor</th>
              <th className="tengah">% Bagian</th>
              <th className="angka">Nominal</th>
              <th className="tengah">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {investorList.length === 0 && (
              <tr>
                <td colSpan={4} className="tengah" style={{ padding: 10, color: '#888' }}>
                  📭 Belum ada investor
                </td>
              </tr>
            )}
            {investorList.map((inv) => (
              <tr key={inv.id}>
                <td>
                  <InputInvestorNama nilaiAwal={inv.nama} onSimpan={(v) => ubahNama(inv, v)} />
                </td>
                <td className="tengah">
                  <InputInvestorPersen nilaiAwal={inv.persen || 0} onSimpan={(v) => ubahPersen(inv, v)} />
                </td>
                <td className="angka">{formatRupiah(Math.round((labaBersih * (inv.persen || 0)) / 100))}</td>
                <td className="tengah">
                  <div className="row" style={{ flexWrap: 'nowrap', gap: 4, justifyContent: 'center' }}>
                    <button className="btn btn-blue btn-sm" onClick={() => cetak(inv)} title="Cetak Slip A4">🖨️</button>
                    <button className="btn btn-red btn-sm" onClick={() => hapus(inv)}>🗑️</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot style={{ fontWeight: 700, background: '#f5f5f5' }}>
            <tr>
              <td>Total Investor</td>
              <td className="tengah">{totalPersenInvestor}%</td>
              <td className="angka">{formatRupiah(totalNominalInvestor)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>

      <form onSubmit={submitTambah} className="row" style={{ alignItems: 'flex-end' }}>
        <div className="field" style={{ flex: '2 1 160px' }}>
          <label>Nama Investor Baru</label>
          <input value={namaBaru} onChange={(e) => setNamaBaru(e.target.value)} placeholder="Nama Investor" />
        </div>
        <div className="field" style={{ flex: '1 1 100px' }}>
          <label>% Bagian</label>
          <input type="number" min="0" max="100" value={persenBaru} onChange={(e) => setPersenBaru(e.target.value)} placeholder="0" />
        </div>
        <button className="btn btn-sm" type="submit" disabled={saving} style={{ marginBottom: 12 }}>
          {saving ? 'Menyimpan…' : '➕ Tambah Investor'}
        </button>
      </form>

      <h4 style={{ margin: '15px 0 8px' }}>📦 Dana Cadangan / Lainnya</h4>
      <div className="row" style={{ alignItems: 'center' }}>
        <label>Persentase Dana Cadangan:</label>
        <input
          type="number"
          min="0"
          max="100"
          value={persenCadangan}
          onChange={(e) => onUbahPersenCadangan(parseInt(e.target.value, 10) || 0)}
          onBlur={onSimpanSetting}
          style={{ width: 70 }}
        />
        <span>% — Nominal: <strong>{formatRupiah(nominalCadangan)}</strong></span>
      </div>

      <div
        style={{
          marginTop: 15,
          padding: 10,
          background: seimbang ? '#e8f5e9' : '#fff3cd',
          borderRadius: 6,
          fontWeight: 700,
        }}
      >
        {seimbang ? '✅' : '⚠️'} Keseimbangan: Total {totalPersenSemua}% | Sisa {100 - totalPersenSemua}%
      </div>
    </div>
  )
}

// Pemilih bulan untuk seluruh halaman Laporan. Bar-nya NEMPEL di bawah header waktu di-scroll
// (halaman ini panjang — biar ganti bulan nggak perlu balik ke atas). Dibuat satu baris tipis
// supaya nggak makan layar HP; keterangannya di luar bar, ikut ter-scroll.
function KotakPilihBulan({ bulan, onChange }) {
  return (
    <>
      <div
        style={{
          position: 'sticky', top: 'var(--tinggi-header, 0px)', zIndex: 9,
          margin: '-14px -12px 0', padding: '8px 12px',
          background: 'rgba(255,255,255,0.97)', borderBottom: '1px solid #e5e7eb', boxShadow: '0 2px 6px rgba(0,0,0,0.06)',
          display: 'flex', justifyContent: 'center',
        }}
      >
        <PilihBulan bulan={bulan} onChange={onChange} ringkas />
      </div>
      <p style={{ fontSize: 12, color: '#888', margin: '6px 0 12px', textAlign: 'center' }}>
        ⓘ Semua angka di halaman ini (grafik, pengeluaran, gaji, laba bersih) ikut bulan yang dipilih di atas.
      </p>
    </>
  )
}

// Kartu angka utama + perubahan dibanding bulan lalu (▲/▼ %).
function KartuKpi({ label, nilai, sub, sekarang, lalu, bg, fg }) {
  let perubahan = null
  if (lalu != null && sekarang != null) {
    if (lalu > 0) {
      const pct = Math.round(((sekarang - lalu) / lalu) * 100)
      perubahan = { teks: `${pct > 0 ? '▲' : pct < 0 ? '▼' : '='} ${Math.abs(pct)}%`, warna: pct > 0 ? '#15803d' : pct < 0 ? '#b91c1c' : '#666' }
    } else if (sekarang > 0) {
      perubahan = { teks: '▲ baru', warna: '#15803d' }
    }
  }
  return (
    <div style={{ padding: 12, background: bg, borderRadius: 8, minWidth: 0 }}>
      <p style={{ fontSize: 12, color: fg, margin: 0 }}>{label}</p>
      <p style={{ fontSize: 17, fontWeight: 700, color: fg, margin: '2px 0', overflowWrap: 'anywhere' }}>{nilai}</p>
      {perubahan && <p style={{ fontSize: 12, fontWeight: 600, color: perubahan.warna, margin: 0 }}>{perubahan.teks}</p>}
      {sub && <p style={{ fontSize: 11, color: fg, opacity: 0.75, margin: 0 }}>{sub}</p>}
    </div>
  )
}

const NAMA_HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']

function isiKosong() {
  return { transaksi: 0, barang: 0, jasa: 0, diskon: 0, bayar: 0 }
}
function tambahkan(d, r) {
  d.transaksi += 1
  d.barang += r.totalBarang || 0
  d.jasa += r.biayaJasa || 0
  d.diskon += r.diskonPoin || 0
  d.bayar += r.totalBayar || 0
}

// Data grafik. Tiap titik: { pendek (label sumbu-X), panjang (judul rincian), ...isi }.
//  'harian'  → tiap tanggal di bulan terpilih (tanggal tanpa transaksi tetap ada, nilai 0)
//  'jam'     → total per jam dari semua hari di bulan terpilih (jam kosong di pinggir dibuang)
//  'tahunan' → 12 bulan, berakhir di bulan terpilih
function susunDataGrafik(riwayat, dataBulan, jenis, bulan) {
  const [y, m] = bulan.split('-').map(Number)
  if (jenis === 'jam') {
    const titik = Array.from({ length: 24 }, (_, j) => ({
      pendek: String(j).padStart(2, '0'),
      panjang: `Jam ${String(j).padStart(2, '0')}:00–${String(j).padStart(2, '0')}:59`,
      ...isiKosong(),
    }))
    dataBulan.forEach((r) => {
      const jam = parseInt((r.tgl || '').split(' ')[1]?.slice(0, 2), 10)
      if (jam >= 0 && jam < 24) tambahkan(titik[jam], r)
    })
    const pertama = titik.findIndex((t) => t.transaksi > 0)
    if (pertama < 0) return []
    const terakhir = titik.length - 1 - [...titik].reverse().findIndex((t) => t.transaksi > 0)
    return titik.slice(pertama, terakhir + 1)
  }
  if (jenis === 'tahunan') {
    const titik = []
    const indeks = {}
    for (let i = 11; i >= 0; i--) {
      const t = new Date(y, m - 1 - i, 1)
      indeks[`${t.getFullYear()}-${t.getMonth()}`] = titik.length
      titik.push({
        pendek: BULAN_PENDEK[t.getMonth()] + (t.getMonth() === 0 || i === 11 ? ` ${String(t.getFullYear()).slice(2)}` : ''),
        panjang: `${NAMA_BULAN[t.getMonth()]} ${t.getFullYear()}`,
        ...isiKosong(),
      })
    }
    riwayat.forEach((r) => {
      const t = ambilTanggalDariTeks(r.tgl)
      const i = t && indeks[`${t.getFullYear()}-${t.getMonth()}`]
      if (i != null) tambahkan(titik[i], r)
    })
    return titik
  }
  const jumlahHari = new Date(y, m, 0).getDate()
  const titik = Array.from({ length: jumlahHari }, (_, i) => {
    const t = new Date(y, m - 1, i + 1)
    return { pendek: String(i + 1), panjang: `${NAMA_HARI[t.getDay()]}, ${i + 1} ${BULAN_PENDEK[m - 1]} ${y}`, ...isiKosong() }
  })
  dataBulan.forEach((r) => {
    const t = ambilTanggalDariTeks(r.tgl)
    if (t) tambahkan(titik[t.getDate() - 1], r)
  })
  return titik
}

const WARNA_BARANG = '#22c55e'
const WARNA_JASA = '#3b82f6'
const WARNA_PUDAR_BARANG = '#bbf7d0'
const WARNA_PUDAR_JASA = '#bfdbfe'

function rpPendek(v) {
  if (!v) return 'Rp 0'
  if (Math.abs(v) >= 1000000) return `${(v / 1000000).toFixed(1).replace('.', ',').replace(',0', '')}jt`
  return `${Math.round(v / 1000)}rb`
}

// Grafik batang bertumpuk (Barang bawah + Jasa atas = total sehari). Ketuk batang → rincian di bawah
// grafik (lebih enak di HP daripada tooltip kecil).
function GrafikPenjualan({ riwayat, dataBulan, jenis, bulan }) {
  const canvasRef = useRef(null)
  const chartRef = useRef(null)
  const daftar = useMemo(() => susunDataGrafik(riwayat, dataBulan, jenis, bulan), [riwayat, dataBulan, jenis, bulan])
  const adaTransaksi = daftar.some((t) => t.transaksi > 0)

  // Pilihan awal: hari ini (Harian, bulan berjalan) atau bulan terpilih (12 Bulan). Komponen ini
  // di-remount (key) tiap ganti jenis/bulan, jadi pilihan ikut ter-reset.
  const [pilih, setPilih] = useState(() => {
    if (jenis === 'harian' && bulan === bulanIniISO()) return new Date().getDate() - 1
    if (jenis === 'tahunan') return 11
    return null
  })

  useEffect(() => {
    if (chartRef.current) chartRef.current.destroy()
    chartRef.current = null
    if (!canvasRef.current || !adaTransaksi) return
    chartRef.current = new Chart(canvasRef.current, {
      type: 'bar',
      data: {
        labels: daftar.map((t) => t.pendek),
        datasets: [
          { label: 'Barang', data: daftar.map((t) => t.barang), backgroundColor: WARNA_BARANG, stack: 'a', borderRadius: 2 },
          { label: 'Jasa', data: daftar.map((t) => t.jasa), backgroundColor: WARNA_JASA, stack: 'a', borderRadius: 2 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'index', intersect: false },
        onClick: (_e, el) => { if (el.length) setPilih(el[0].index) },
        // Geser jari ke kiri/kanan di atas grafik → batang terpilih ikut pindah (scrub). Mouse cuma
        // kalau tombolnya ditekan, biar di laptop pilihan nggak lompat-lompat waktu kursor lewat.
        onHover: (e, el) => {
          const n = e.native
          const geser = n?.type?.startsWith('touch') || (n?.type === 'mousemove' && n.buttons === 1)
          if (geser && el.length) setPilih(el[0].index)
        },
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: {
          x: {
            stacked: true,
            grid: { display: false },
            ticks: { autoSkip: true, maxRotation: 0, font: { size: 10 }, autoSkipPadding: 4 },
          },
          y: {
            stacked: true,
            beginAtZero: true,
            ticks: { maxTicksLimit: 5, font: { size: 10 }, callback: (v) => rpPendek(v) },
            grid: { color: '#f0f0f0' },
          },
        },
      },
    })
    return () => {
      chartRef.current?.destroy()
      chartRef.current = null
    }
  }, [daftar, adaTransaksi])

  // Batang terpilih tetap terang, yang lain dipudarkan.
  useEffect(() => {
    const c = chartRef.current
    if (!c) return
    const ada = pilih != null && pilih < daftar.length
    c.data.datasets[0].backgroundColor = daftar.map((_, i) => (!ada || i === pilih ? WARNA_BARANG : WARNA_PUDAR_BARANG))
    c.data.datasets[1].backgroundColor = daftar.map((_, i) => (!ada || i === pilih ? WARNA_JASA : WARNA_PUDAR_JASA))
    c.update('none')
  }, [pilih, daftar])

  // Ringkasan satu baris di atas grafik
  let ringkas = null
  if (adaTransaksi) {
    const terbaik = daftar.reduce((a, t) => (jenis === 'jam' ? t.transaksi > a.transaksi : t.bayar > a.bayar) ? t : a, daftar[0])
    if (jenis === 'harian') {
      const [y, m] = bulan.split('-').map(Number)
      const sekarang = bulanIniISO()
      const hariBerjalan = bulan === sekarang ? new Date().getDate() : bulan < sekarang ? new Date(y, m, 0).getDate() : 0
      const total = daftar.reduce((s, t) => s + t.bayar, 0)
      ringkas = hariBerjalan > 0 && total > 0
        ? <>Rata-rata/hari <b>{formatRupiah(Math.round(total / hariBerjalan))}</b> · Hari terbaik: <b>{terbaik.pendek} {BULAN_PENDEK[m - 1]}</b> ({rpPendek(terbaik.bayar)})</>
        : null
    } else if (jenis === 'jam') {
      ringkas = <>Paling ramai: <b>{terbaik.panjang.replace('Jam ', '')}</b> ({terbaik.transaksi} transaksi sebulan)</>
    } else {
      const adaIsi = daftar.filter((t) => t.transaksi > 0)
      ringkas = adaIsi.length
        ? <>Rata-rata/bulan <b>{formatRupiah(Math.round(adaIsi.reduce((s, t) => s + t.bayar, 0) / adaIsi.length))}</b> · Bulan terbaik: <b>{terbaik.panjang}</b></>
        : null
    }
  }

  const t = pilih != null ? daftar[pilih] : null
  return (
    <div>
      {ringkas && <p style={{ fontSize: 12, color: '#444', margin: '0 0 6px' }}>{ringkas}</p>}
      {adaTransaksi && (
        <div style={{ display: 'flex', gap: 12, fontSize: 11, color: '#555', marginBottom: 4 }}>
          <span><span style={{ display: 'inline-block', width: 10, height: 10, background: WARNA_BARANG, borderRadius: 2, marginRight: 4 }} />Barang</span>
          <span><span style={{ display: 'inline-block', width: 10, height: 10, background: WARNA_JASA, borderRadius: 2, marginRight: 4 }} />Jasa</span>
          <span style={{ marginLeft: 'auto', color: '#999' }}>👆 ketuk / geser buat rincian</span>
        </div>
      )}
      {adaTransaksi ? (
        <div style={{ position: 'relative', height: 220 }}>
          {/* pan-y: geser atas-bawah tetap scroll halaman, geser kiri-kanan dipakai grafik */}
          <canvas ref={canvasRef} style={{ touchAction: 'pan-y' }} />
        </div>
      ) : (
        <p style={{ padding: 30, textAlign: 'center', color: '#888', background: '#fafafa', borderRadius: 8, margin: 0 }}>📭 Belum ada transaksi {jenis === 'tahunan' ? 'di 12 bulan ini' : 'di bulan ini'}</p>
      )}
      {t && adaTransaksi && (
        <div style={{ marginTop: 8, padding: '8px 10px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <strong>📅 {t.panjang}</strong>
            <span style={{ color: '#666' }}>{t.transaksi} transaksi</span>
          </div>
          {t.transaksi > 0 ? (
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 4 }}>
              <span style={{ color: '#15803d' }}>Barang <b>{formatRupiah(t.barang)}</b></span>
              <span style={{ color: '#1d4ed8' }}>Jasa <b>{formatRupiah(t.jasa)}</b></span>
              {t.diskon > 0 && <span style={{ color: '#b91c1c' }}>Diskon poin −{formatRupiah(t.diskon)}</span>}
              <span>Total <b>{formatRupiah(t.bayar)}</b></span>
            </div>
          ) : (
            <div style={{ color: '#999', marginTop: 4 }}>Tidak ada transaksi</div>
          )}
        </div>
      )}
    </div>
  )
}
