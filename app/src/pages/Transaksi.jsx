import { useEffect, useMemo, useRef, useState } from 'react'
import { useBarangQuery } from '../hooks/useBarang'
import { useJasaQuery } from '../hooks/useJasa'
import { useRiwayatQuery, useRiwayatMutations } from '../hooks/useRiwayat'
import { useStaffQuery } from '../hooks/useStaff'
import { usePoinLedgerQuery, hitungSaldoPoin, hitungPoinDidapat, tambahMasaBerlaku, NILAI_RUPIAH_PER_POIN, MIN_POIN_PAKAI } from '../hooks/usePoin'
import { useUI } from '../contexts/UIContext'
import { useAuth } from '../contexts/AuthContext'
import { formatRupiah, kapitalNama, kapitalKode, waktuSekarang } from '../lib/format'
import { cetakNota } from '../lib/cetakNota'
import { linkWhatsApp, rapikanHP, teksSalamNota } from '../lib/whatsapp'
import { bagikanNota, buatFileNota, kirimNotaPDF, siapkanNotaPDF } from '../lib/notaPDF'
import { SHOP } from '../lib/shopInfo'
import { mulaiSesiSimpan } from '../lib/pantauTulis'
import Modal from '../components/common/Modal'
import AksiPemilik from '../components/common/AksiPemilik'
import FilterPeriode, { labelPeriode } from '../components/common/FilterPeriode'
import BarTab from '../components/common/BarTab'
import { CARA_BAYAR, ikonCaraBayar, FormPelunasan, useCatatPelunasan, pesanPelunasan } from '../components/common/Pelunasan'
import { linkTagihWA } from '../components/common/Piutang'
import InputHapus from '../components/common/InputHapus'

const FORM_KOSONG = {
  namaPelanggan: '',
  nomorHP: '',
  platKendaraan: '',
  jenisMotor: '',
  caraBayar: 'Tunai',
  uangdibayarkan: '0',
  // ✅ Lunas (toggle): selama nyala, uang dibayarkan = total bayar (ikut berubah kalau total berubah).
  // dpSebelumLunas = isi kolom sebelum Lunas dinyalakan → dikembalikan waktu dimatikan.
  lunasPenuh: false,
  dpSebelumLunas: '0',
}


// Pembeli cepat tanpa data pelanggan dicatat "Umum" (tombol 🚶 Pelanggan Umum). Data lama bisa
// tertulis "Unknown" (diketik manual) atau "-" (nama kosong) — semuanya diperlakukan sama: nggak
// muncul di saran nama & riwayat kunjungan, karena itu bukan satu orang yang sama.
const NAMA_UMUM = 'Umum'
function isPelangganUmum(nama) {
  const n = (nama || '').trim().toUpperCase()
  return !n || n === '-' || n === 'UMUM' || n === 'UNKNOWN'
}
function tanpaHP(hp) {
  return !hp || hp.trim() === '-' || !hp.trim()
}

// Klaim poin susulan (transaksi tanpa No. HP, pelanggan baru kasih nomornya belakangan) — cuma pemilik,
// & cuma buat transaksi yang umurnya ≤ batas ini, biar nggak bisa dipakai numpuk poin dari transaksi lama.
const BATAS_HARI_KLAIM_POIN = 7

const JUMLAH_BARANG_CEPAT = 5 // tombol barang paling laku di bagian Barang
const JUMLAH_JASA_CEPAT = 1 // tombol jasa paling sering di bagian Jasa (mis. Tambah Angin)

const MAX_PERSEN_MEKANIK = 40 // total % bagi hasil semua mekanik di satu transaksi, disepakati dengan pemilik

// Transaksi yang lagi diisi disimpan sementara di HP ini, supaya nggak hilang kalau pindah tab
// (mis. cek stok di Katalog) atau halaman ke-refresh. Dihapus begitu transaksi disimpan / dikosongkan.
const KUNCI_DRAFT = 'bengkel.draftTransaksi'
function bacaDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(KUNCI_DRAFT) || 'null')
    return d && typeof d === 'object' ? d : null
  } catch {
    return null
  }
}
function draftKosong(d) {
  if (!d) return true
  const f = d.form || {}
  return (
    !(d.keranjang || []).length && !(d.keranjangJasa || []).length && !(d.keranjangMekanik || []).length &&
    !f.namaPelanggan && !f.nomorHP && !f.platKendaraan && !f.jenisMotor
  )
}

function ambilTanggalDariTeks(tgl) {
  if (!tgl) return null
  const p = tgl.split(' ')[0].split('/')
  if (p.length !== 3) return null
  return new Date(p[2], p[1] - 1, p[0])
}

function tanggalISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function awalBulanIniISO() {
  const d = new Date()
  return tanggalISO(new Date(d.getFullYear(), d.getMonth(), 1))
}
function hariIniISO() {
  return tanggalISO(new Date())
}

export default function TransaksiPage({ awal = null }) {
  const { data: barang = [] } = useBarangQuery(true)
  const { data: jasaList = [] } = useJasaQuery(true)
  const { data: riwayat = [], isLoading } = useRiwayatQuery(true)
  const { data: staffList = [] } = useStaffQuery(true)
  const { data: poinLedger = [] } = usePoinLedgerQuery(true)
  const { simpanTransaksi, hapusTransaksi, klaimPoin, ubahRiwayat } = useRiwayatMutations()
  const catatPelunasan = useCatatPelunasan()
  const { notify, confirm } = useUI()
  const { profil } = useAuth()

  const [draftAwal] = useState(() => {
    const d = bacaDraft()
    return draftKosong(d) ? null : d
  })
  const [form, setForm] = useState(() => ({ ...FORM_KOSONG, ...(draftAwal?.form || {}) }))
  const [keranjang, setKeranjang] = useState(() => draftAwal?.keranjang || [])
  // Kotak 💳 Cara Pembayaran: selama belum kelihatan di layar, muncul bar total di bawah (BarBayar)
  const refBayar = useRef(null)
  const refDP = useRef(null)
  const [bayarTerlihat, setBayarTerlihat] = useState(false)
  const [kodeJual, setKodeJual] = useState('')
  const [keranjangJasa, setKeranjangJasa] = useState(() => draftAwal?.keranjangJasa || [])
  const [jasaCari, setJasaCari] = useState('')
  const [jasaHargaInput, setJasaHargaInput] = useState('')
  const [keranjangMekanik, setKeranjangMekanik] = useState(() => draftAwal?.keranjangMekanik || [])
  const [mekanikCari, setMekanikCari] = useState('')
  const [poinDigunakan, setPoinDigunakan] = useState(() => draftAwal?.poinDigunakan || '')
  const [infoDraft, setInfoDraft] = useState(() => (draftAwal ? draftAwal.disimpan || true : null)) // banner "dipulihkan"

  // Simpan draft tiap ada perubahan; draft kosong → hapus.
  useEffect(() => {
    const d = { form, keranjang, keranjangJasa, keranjangMekanik, poinDigunakan }
    try {
      if (draftKosong(d)) localStorage.removeItem(KUNCI_DRAFT)
      else localStorage.setItem(KUNCI_DRAFT, JSON.stringify({ ...d, disimpan: waktuSekarang() }))
    } catch {
      // private mode / penyimpanan penuh — draft cuma nggak tersimpan, transaksi tetap jalan
    }
  }, [form, keranjang, keranjangJasa, keranjangMekanik, poinDigunakan])
  const [saranAktif, setSaranAktif] = useState(null) // 'nama' | 'plat' | 'motor' | null
  const [saranBarangAktif, setSaranBarangAktif] = useState(false)
  const [saranJasaAktif, setSaranJasaAktif] = useState(false)
  const [saranMekanikAktif, setSaranMekanikAktif] = useState(false)
  const [saving, setSaving] = useState(false)
  // Percobaan simpan terakhir yang GAGAL: { sidik, id }. Kalau Simpan ditekan lagi dengan isian yang sama,
  // id yang sama dipakai ulang → kalau ternyata baris sudah masuk (koneksi putus setelah tersimpan),
  // database cuma mengembalikan yang sudah ada (stok & poin nggak diproses lagi) → nggak dobel.
  const percobaanSimpan = useRef(null)
  const [baruDisimpan, setBaruDisimpan] = useState(null) // transaksi yang barusan disimpan → tombol cetak / WA nota

  // Halaman dipecah 2 tab: input transaksi baru & riwayat. Tiap masuk Transaksi mulai dari Input.
  // Dibuka dari kartu Beranda: 'riwayat-hari-ini' → Riwayat periode hari ini;
  // 'riwayat-belum-lunas' → Riwayat dengan filter ⏳ Belum Lunas menyala.
  const dariKartuHariIni = awal === 'riwayat-hari-ini'
  const [tabTransaksi, setTabTransaksi] = useState(awal?.startsWith('riwayat') ? 'riwayat' : 'input') // 'input' | 'riwayat'
  useEffect(() => {
    const el = refBayar.current
    if (!el) return undefined
    const obs = new IntersectionObserver(([e]) => setBayarTerlihat(e.isIntersecting))
    obs.observe(el)
    return () => obs.disconnect()
  }, [tabTransaksi])
  function gantiTabTransaksi(t) {
    setTabTransaksi(t)
    window.scrollTo(0, 0)
  }
  const [cari, setCari] = useState('')
  const [bukaRincian, setBukaRincian] = useState(false)
  // ⏳ Belum Lunas: tampilkan cuma transaksi yang masih ada sisa bayar, dari SEMUA periode
  // (utang bulan lalu tetap harus ditagih). Bisa digabung dengan kata kunci cari.
  const [hanyaBelumLunas, setHanyaBelumLunas] = useState(awal === 'riwayat-belum-lunas')
  const [filterDari, setFilterDari] = useState(dariKartuHariIni ? hariIniISO() : awalBulanIniISO())
  const [filterSampai, setFilterSampai] = useState(hariIniISO())
  const [detailId, setDetailId] = useState(null)
  const [editId, setEditId] = useState(null)

  const mekanikAktif = staffList.filter((s) => s.aktif && s.jabatan === 'Mekanik')

  const saranMekanik = useMemo(() => {
    if (!saranMekanikAktif) return []
    const belumDipilih = mekanikAktif.filter((s) => !keranjangMekanik.some((m) => m.nama === s.nama))
    const kata = mekanikCari.trim().toUpperCase()
    if (!kata) return belumDipilih.slice(0, 8)
    return belumDipilih.filter((s) => s.nama.toUpperCase().includes(kata)).slice(0, 8)
  }, [saranMekanikAktif, mekanikCari, mekanikAktif, keranjangMekanik])

  const totalPersenMekanik = Math.round(keranjangMekanik.reduce((s, m) => s + (parseFloat(m.persen) || 0), 0) * 100) / 100
  const melebihiBatasMekanik = totalPersenMekanik > MAX_PERSEN_MEKANIK + 0.01
  const bolehUbahPersenMekanik = profil?.peran === 'pemilik'

  const totalBrgCart = keranjang.reduce((s, i) => s + i.subtotal, 0)
  const totalJasaCart = keranjangJasa.reduce((s, j) => s + (j.harga || 0), 0)
  const totalBayarCart = totalBrgCart + totalJasaCart

  const saldoPoin = hitungSaldoPoin(poinLedger, form.nomorHP.trim(), hariIniISO())
  const poinDigunakanNum = parseInt(poinDigunakan, 10) || 0
  const maksPoinBisaDipakai = Math.min(saldoPoin, Math.floor(totalBayarCart / NILAI_RUPIAH_PER_POIN))
  const poinDigunakanEfektif = Math.min(poinDigunakanNum, maksPoinBisaDipakai)
  const diskonPoin = poinDigunakanEfektif * NILAI_RUPIAH_PER_POIN
  const totalBayarBersih = Math.max(0, totalBayarCart - diskonPoin)
  const poinAkanDidapat = hitungPoinDidapat(totalBayarBersih)

  const dpNum = form.lunasPenuh ? totalBayarBersih : parseInt(form.uangdibayarkan, 10) || 0
  const sisaCart = Math.max(0, totalBayarBersih - dpNum)

  const daftarPelanggan = useMemo(() => {
    const daftar = []
    riwayat.forEach((r) => {
      if (!isPelangganUmum(r.namaPelanggan)) {
        const ada = daftar.find((x) => x.nama === r.namaPelanggan && x.plat === r.platKendaraan)
        // riwayat sudah terurut dari yang terbaru, jadi kecocokan pertama = kunjungan terakhir pelanggan ini.
        if (!ada) daftar.push({ nama: r.namaPelanggan || '', plat: r.platKendaraan || '', motor: r.jenisMotor || '', nomorHP: r.nomorHP, kunjunganTerakhir: r.tgl })
      }
    })
    return daftar
  }, [riwayat])

  // Saran di kolom NAMA: satu baris per pelanggan (No. HP sama = orang yang sama), motornya digabung.
  // Tanpa No. HP → nggak bisa tahu orangnya sama, jadi tetap per nama + plat (seperti dulu).
  const daftarPelangganPerOrang = useMemo(() => {
    const perKunci = new Map()
    riwayat.forEach((r) => {
      if (isPelangganUmum(r.namaPelanggan)) return
      const hp = rapikanHP(r.nomorHP)
      const plat = r.platKendaraan && r.platKendaraan !== '-' ? r.platKendaraan : ''
      const kunci = hp.length >= 8 ? 'hp:' + hp : 'np:' + (r.namaPelanggan || '') + '|' + kunciPlat(plat)
      let p = perKunci.get(kunci)
      // riwayat terurut dari yang terbaru → kecocokan pertama = data terbaru pelanggan ini.
      if (!p) {
        p = { kunci, nama: r.namaPelanggan || '', nomorHP: hp.length >= 8 ? r.nomorHP : '', semuaNama: new Set(), motor: [], kunjunganTerakhir: r.tgl }
        perKunci.set(kunci, p)
      }
      p.semuaNama.add((r.namaPelanggan || '').toUpperCase())
      if (plat && !p.motor.some((m) => kunciPlat(m.plat) === kunciPlat(plat))) {
        p.motor.push({ plat, motor: r.jenisMotor && r.jenisMotor !== '-' ? r.jenisMotor : '' })
      }
    })
    return [...perKunci.values()]
  }, [riwayat])

  // No. HP yang "sudah tenang" = isi kolom HP setelah berhenti mengetik sebentar (JEDA_KETIK_HP).
  // Semua yang muncul/berubah DI SEKITAR kolom HP (daftar saran, tombol motor, isi otomatis nama)
  // ikut nilai ini, bukan per ketukan: di iPhone, kalau tampilan di dekat kolom berubah tepat saat
  // tombol angka ditekan, keyboard bisa bingung → angka terakhir hilang & angka baru nggak masuk.
  const [hpTenang, setHpTenang] = useState(form.nomorHP)
  useEffect(() => {
    if (form.nomorHP === hpTenang) return undefined
    const t = setTimeout(() => setHpTenang(form.nomorHP), JEDA_KETIK_HP)
    return () => clearTimeout(t)
  }, [form.nomorHP, hpTenang])

  // Motor-motor milik pelanggan dengan No. HP ini (dari riwayat, terbaru dulu, satu per plat).
  // Ada motor tercatat → muncul tombol pilih motor (+ "Motor lain") di bawah No. HP.
  const motorPelanggan = useMemo(() => daftarMotorDariHP(riwayat, hpTenang), [riwayat, hpTenang])

  const riwayatPelangganAktif = useMemo(() => {
    const nama = form.namaPelanggan.trim()
    const plat = kunciPlat(form.platKendaraan)
    if (!nama || !plat || isPelangganUmum(nama)) return []
    // Plat dibandingkan tanpa spasi & huruf besar-kecil (data lama bisa "dk 1234ab")
    return riwayat.filter((r) => r.namaPelanggan === nama && kunciPlat(r.platKendaraan) === plat).slice(0, 3)
  }, [riwayat, form.namaPelanggan, form.platKendaraan])

  // Jenis motor yang pernah dicatat, paling sering dulu → saran di kolom Jenis Motor (biar penulisannya seragam).
  const daftarJenisMotor = useMemo(() => {
    const kali = {}
    riwayat.forEach((r) => {
      const m = (r.jenisMotor || '').trim().toUpperCase()
      if (m && m !== '-') kali[m] = (kali[m] || 0) + 1
    })
    return Object.keys(kali).sort((a, b) => kali[b] - kali[a])
  }, [riwayat])

  const saranMotor = useMemo(() => {
    if (saranAktif !== 'motor') return []
    const kata = form.jenisMotor.trim().toUpperCase()
    if (!kata) return []
    return daftarJenisMotor.filter((m) => m.includes(kata) && m !== kata).slice(0, 6)
  }, [saranAktif, form.jenisMotor, daftarJenisMotor])

  // Saran di kolom PLAT = cari pelanggan lewat plat — cuma kalau pelanggannya belum diisi (nama & HP kosong).
  // Pelanggan sudah ada → yang diketik itu motornya, jangan tawarkan pelanggan lain (bisa tertimpa).
  const saranList = useMemo(() => {
    if (saranAktif !== 'plat' || form.namaPelanggan.trim() || form.nomorHP.trim()) return []
    const kata = form.platKendaraan.trim().toUpperCase()
    if (kata.length < 2) return []
    return daftarPelanggan.filter((p) => p.plat.toUpperCase().includes(kata))
  }, [saranAktif, form.platKendaraan, form.namaPelanggan, form.nomorHP, daftarPelanggan])

  // Saran di kolom NO. HP: pelanggan yang nomornya memuat angka yang diketik (min. 4 angka).
  // Nomornya sudah persis cocok → nggak perlu daftar lagi (sudah terisi otomatis).
  const saranHP = useMemo(() => {
    if (saranAktif !== 'hp') return []
    const angka = hpTenang.replace(/\D/g, '')
    if (angka.length < 4) return []
    const baku = rapikanHP(hpTenang)
    if (daftarPelangganPerOrang.some((p) => p.kunci === 'hp:' + baku)) return []
    return daftarPelangganPerOrang
      .filter((p) => {
        if (!p.nomorHP) return false
        const n = rapikanHP(p.nomorHP)
        return n.includes(angka) || n.includes(baku)
      })
      .slice(0, 8)
  }, [saranAktif, hpTenang, daftarPelangganPerOrang])

  const saranNama = useMemo(() => {
    if (saranAktif !== 'nama') return []
    const kata = form.namaPelanggan.trim().toUpperCase()
    if (kata.length < 2) return []
    return daftarPelangganPerOrang.filter((p) => [...p.semuaNama].some((n) => n.includes(kata)))
  }, [saranAktif, form.namaPelanggan, daftarPelangganPerOrang])

  const saranBarang = useMemo(() => {
    if (!saranBarangAktif) return []
    const kata = kodeJual.trim().toUpperCase()
    if (!kata) return barang.slice(0, 8)
    return barang.filter((b) => b.kode.toUpperCase().includes(kata) || b.nama.toUpperCase().includes(kata)).slice(0, 8)
  }, [saranBarangAktif, kodeJual, barang])

  // Barang paling laku 30 hari terakhir → tombol cepat di atas kolom cari barang.
  const barangCepat = useMemo(() => {
    const batas = new Date()
    batas.setHours(0, 0, 0, 0)
    batas.setDate(batas.getDate() - 29)
    const kodeDariNama = Object.fromEntries(barang.map((b) => [b.nama, b.kode]))
    const qty = {}
    riwayat.forEach((r) => {
      const t = ambilTanggalDariTeks(r.tgl)
      if (!t || t < batas) return
      ;(r.items || []).forEach((it) => {
        const k = it.kode || kodeDariNama[it.nama]
        if (k) qty[k] = (qty[k] || 0) + (Number(it.jumlah) || 0)
      })
    })
    const perKode = Object.fromEntries(barang.map((b) => [b.kode, b]))
    return Object.entries(qty)
      .filter(([k, n]) => n > 0 && perKode[k])
      .sort((a, b) => b[1] - a[1])
      .slice(0, JUMLAH_BARANG_CEPAT)
      .map(([k]) => perKode[k])
  }, [riwayat, barang])

  // Ketuk barang (dari saran / tombol cepat) → langsung masuk keranjang ×1. Sudah ada → +1.
  function pilihBarang(b) {
    tambahBarang(b, 1)
    setKodeJual('')
    setSaranBarangAktif(false)
  }

  const saranJasa = useMemo(() => {
    if (!saranJasaAktif) return []
    const kata = jasaCari.trim().toUpperCase()
    if (!kata) return jasaList.slice(0, 8)
    return jasaList.filter((j) => j.nama.toUpperCase().includes(kata)).slice(0, 8)
  }, [saranJasaAktif, jasaCari, jasaList])

  // Pilih dari saran NAMA: isi nama + No. HP. Motor: 1 → langsung terisi; 2+ → dipilih lewat tombol motor.
  function pilihPelangganOrang(p) {
    const satu = p.motor.length === 1 ? p.motor[0] : null
    setForm((f) => ({
      ...f,
      namaPelanggan: p.nama,
      nomorHP: p.nomorHP || f.nomorHP,
      platKendaraan: satu ? satu.plat : p.motor.length > 1 ? '' : f.platKendaraan,
      jenisMotor: satu ? satu.motor : p.motor.length > 1 ? '' : f.jenisMotor,
    }))
    if (p.nomorHP) setHpTenang(p.nomorHP) // dipilih, bukan diketik → tombol motor langsung muncul
    setSaranAktif(null)
  }

  function pilihPelanggan(p) {
    setForm((f) => ({
      ...f,
      namaPelanggan: p.nama,
      platKendaraan: p.plat,
      jenisMotor: p.motor,
      nomorHP: p.nomorHP && p.nomorHP !== '-' ? p.nomorHP : f.nomorHP,
    }))
    if (p.nomorHP && p.nomorHP !== '-') setHpTenang(p.nomorHP)
    setSaranAktif(null)
  }

  // Ketik No. HP: per ketukan cuma menyimpan angkanya. Daftar saran (saranHP) & isi otomatis di bawah
  // menunggu hpTenang. Isi otomatis cuma kalau nomornya PERSIS sama dengan pelanggan yang tercatat
  // (4 angka awal "0812…" cocok ke banyak orang): nama (kalau masih kosong) + motornya kalau cuma satu.
  function isiDariHP(hp) {
    setForm((f) => ({ ...f, nomorHP: hp }))
  }

  useEffect(() => {
    const nomor = rapikanHP(hpTenang)
    if (nomor.length < 8) return
    const persis = daftarPelangganPerOrang.find((p) => p.kunci === 'hp:' + nomor)
    if (!persis) return
    const satu = persis.motor.length === 1 ? persis.motor[0] : null
    setForm((f) => {
      if (rapikanHP(f.nomorHP) !== nomor) return f // keburu diubah lagi
      const isiMotor = satu && !f.platKendaraan.trim()
      const nama = f.namaPelanggan.trim() ? f.namaPelanggan : persis.nama
      if (nama === f.namaPelanggan && !isiMotor) return f
      return { ...f, namaPelanggan: nama, platKendaraan: isiMotor ? satu.plat : f.platKendaraan, jenisMotor: isiMotor ? satu.motor : f.jenisMotor }
    })
    // Sengaja cuma saat nomornya berubah (bukan tiap riwayat dimuat ulang) — kalau nama/plat sudah
    // dihapus manual, jangan diisi lagi diam-diam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hpTenang])

  // Jasa paling sering 30 hari terakhir → tombol cepat di atas kolom cari jasa (cuma yang masih ada di katalog).
  const jasaCepat = useMemo(() => {
    const batas = new Date()
    batas.setHours(0, 0, 0, 0)
    batas.setDate(batas.getDate() - 29)
    const perNama = Object.fromEntries(jasaList.map((j) => [j.nama.trim().toUpperCase(), j]))
    const kali = {}
    riwayat.forEach((r) => {
      const t = ambilTanggalDariTeks(r.tgl)
      if (!t || t < batas) return
      ;(r.jasaItems || []).forEach((x) => {
        const n = (x.nama || '').trim().toUpperCase()
        if (perNama[n]) kali[n] = (kali[n] || 0) + 1
      })
    })
    return Object.entries(kali)
      .sort((a, b) => b[1] - a[1])
      .slice(0, JUMLAH_JASA_CEPAT)
      .map(([n]) => perNama[n])
  }, [riwayat, jasaList])

  // Ketuk tombol jasa cepat → langsung masuk keranjang dengan harga katalog (ketuk lagi = tambah lagi).
  function tambahJasaCepat(j) {
    setKeranjangJasa((prev) => [...prev, { id: Date.now() + Math.random(), nama: j.nama, harga: Number(j.harga) || 0 }])
  }

  function pilihJasa(j) {
    setJasaCari(j.nama)
    setJasaHargaInput(j.harga || '')
    setSaranJasaAktif(false)
  }

  function tambahJasaKeKeranjang() {
    const nama = jasaCari.trim()
    const harga = parseInt(jasaHargaInput, 10) || 0
    const jasaCocok = jasaList.find((j) => j.nama.toUpperCase() === nama.toUpperCase())
    if (!nama) { notify('⚠️ Pilih Jenis Jasa!', 'error'); return }
    if (!jasaCocok) { notify('⚠️ Jasa tidak ditemukan di katalog! Pilih dari daftar, atau pakai "Jasa Lainnya" untuk servis di luar daftar.', 'error'); return }
    setKeranjangJasa((prev) => [...prev, { id: Date.now() + Math.random(), nama: jasaCocok.nama, harga }])
    setJasaCari('')
    setJasaHargaInput('')
    setSaranJasaAktif(false)
  }

  function hapusJasaDariKeranjang(id) {
    setKeranjangJasa((prev) => prev.filter((j) => j.id !== id))
  }

  // Solo (1 mekanik) → % Solo staf itu dari halaman Staff.
  // Bersama (2+ mekanik) → % Bersama masing-masing dari halaman Staff; kalau totalnya melebihi
  // MAX_PERSEN_MEKANIK, semuanya diskalakan proporsional supaya total pas di batas.
  // Dipanggil ulang tiap kali roster berubah (tambah/hapus). Angka ini cuma bisa diubah manual
  // oleh pemilik (kasir melihatnya sebagai teks saja).
  function hitungUlangPersenMekanik(list) {
    if (list.length === 0) return list
    if (list.length === 1) {
      return [{ ...list[0], persen: list[0].persenSolo }]
    }
    const total = list.reduce((s, m) => s + m.persenBersama, 0)
    const skala = total > MAX_PERSEN_MEKANIK ? MAX_PERSEN_MEKANIK / total : 1
    return list.map((m) => ({ ...m, persen: Math.round(m.persenBersama * skala * 100) / 100 }))
  }

  function pilihMekanik(s) {
    setKeranjangMekanik((prev) =>
      hitungUlangPersenMekanik([
        ...prev,
        { nama: s.nama, persenSolo: s.persenBagiHasil ?? 8, persenBersama: s.persenBagiHasilBersama ?? 20, persen: 0 },
      ]),
    )
    setMekanikCari('')
    setSaranMekanikAktif(false)
  }

  function hapusMekanikDariKeranjang(nama) {
    setKeranjangMekanik((prev) => hitungUlangPersenMekanik(prev.filter((m) => m.nama !== nama)))
  }

  function ubahPersenMekanik(nama, persen) {
    setKeranjangMekanik((prev) => prev.map((m) => (m.nama === nama ? { ...m, persen } : m)))
  }

  // Tambah `jumlah` (boleh minus) barang b ke keranjang, dicek ke stok. Jumlah jadi 0 → dihapus.
  function tambahBarang(b, jumlah) {
    const sekarang = keranjang.find((x) => x.kode === b.kode)?.jumlah || 0
    const baru = sekarang + jumlah
    const stok = barang.find((x) => x.kode === b.kode)?.stok ?? b.stok ?? 0
    if (jumlah > 0 && baru > stok) {
      notify(`⚠️ Stok ${b.nama} nggak cukup! Sisa: ${stok} ${b.satuan || 'PCS'}`, 'error')
      return
    }
    setJumlahBarang(b, baru)
  }

  function setJumlahBarang(b, jumlah) {
    setKeranjang((prev) => {
      const idx = prev.findIndex((x) => x.kode === b.kode)
      if (jumlah <= 0) return idx >= 0 ? prev.filter((_, i) => i !== idx) : prev
      if (idx >= 0) {
        const it = prev[idx]
        const baru = [...prev]
        baru[idx] = { ...it, jumlah, subtotal: jumlah * it.hargaJual, laba: jumlah * (it.hargaJual - it.hargaPokok) }
        return baru
      }
      return [
        ...prev,
        {
          kode: b.kode,
          nama: b.nama,
          satuan: b.satuan || 'PCS',
          jumlah,
          hargaPokok: b.hargaPokok,
          hargaJual: b.hargaJual,
          subtotal: jumlah * b.hargaJual,
          laba: jumlah * (b.hargaJual - b.hargaPokok),
        },
      ]
    })
  }

  // Ketik jumlah langsung di keranjang (mis. 12 botol oli) — dipakai waktu kolomnya selesai diisi.
  function ketikJumlahBarang(item, teks) {
    const n = parseInt(teks, 10)
    if (!(n >= 1)) return // kosong / 0 → tetap jumlah lama (hapus pakai 🗑️)
    const stok = barang.find((x) => x.kode === item.kode)?.stok ?? 0
    if (n > stok) {
      notify(`⚠️ Stok ${item.nama} nggak cukup! Sisa: ${stok} ${item.satuan}`, 'error')
      setJumlahBarang(item, Math.max(1, stok))
      return
    }
    setJumlahBarang(item, n)
  }

  // Enter di kolom cari: kode persis / satu-satunya hasil → langsung masuk keranjang.
  function enterCariBarang() {
    const kata = kodeJual.trim().toUpperCase()
    if (!kata) return
    const persis = barang.find((b) => b.kode.toUpperCase() === kata)
    const hasil = persis ? [persis] : barang.filter((b) => b.kode.toUpperCase().includes(kata) || b.nama.toUpperCase().includes(kata))
    if (hasil.length === 1) pilihBarang(hasil[0])
    else if (hasil.length === 0) notify('⚠️ Barang tidak ditemukan!', 'error')
  }

  function resetSemua() {
    setForm(FORM_KOSONG)
    setHpTenang('')
    setKeranjang([])
    setKodeJual('')
    setKeranjangJasa([])
    setJasaCari('')
    setJasaHargaInput('')
    setKeranjangMekanik([])
    setMekanikCari('')
    setPoinDigunakan('')
    setInfoDraft(null)
  }

  // Tombol 🗑️ Kosongkan (atas & bawah) — pakai konfirmasi, biar isian panjang nggak hilang karena kepencet.
  async function kosongkanDenganKonfirmasi() {
    if (await confirm('Kosongkan semua isian?\n(pelanggan, jasa, barang, mekanik)')) resetSemua()
  }

  async function selesaikanTransaksi() {
    const adaBarang = keranjang.length > 0
    const adaJasa = keranjangJasa.length > 0
    if (!adaBarang && !adaJasa) {
      notify('⚠️ Masukkan barang ATAU pilih jasa!', 'error')
      return
    }
    if (poinDigunakanNum > 0) {
      if (poinDigunakanNum < MIN_POIN_PAKAI) {
        notify(`⚠️ Pemakaian poin minimal ${MIN_POIN_PAKAI} poin!`, 'error')
        return
      }
      if (poinDigunakanNum > maksPoinBisaDipakai) {
        notify(`⚠️ Poin tidak cukup atau melebihi total tagihan! Maksimal bisa dipakai sekarang: ${maksPoinBisaDipakai} poin.`, 'error')
        return
      }
    }
    if (melebihiBatasMekanik) {
      notify(`⚠️ Total % Bagi Hasil Mekanik (${totalPersenMekanik}%) melebihi batas maksimal ${MAX_PERSEN_MEKANIK}%!`, 'error')
      return
    }
    // Pelanggan punya motor tercatat tapi plat kosong → biasanya lupa pilih motor. Tanya (bukan blokir:
    // beli barang tanpa bawa motor tetap boleh).
    // Pakai nomor yang sekarang (bukan hpTenang) — bisa saja Simpan ditekan sesaat setelah mengetik nomor.
    if (daftarMotorDariHP(riwayat, form.nomorHP).length > 0 && !form.platKendaraan.trim()) {
      const ok = await confirm('🏍️ Motor belum dipilih.\n\nSimpan tanpa plat motor?\n(Mau pilih motor dulu: tekan Batal.)')
      if (!ok) return
    }
    // Uang dibayarkan kurang → tanya dulu, biar nggak kesimpan "Belum Lunas" gara-gara lupa isi
    if (sisaCart > 0) {
      const ok = await confirm(
        `⚠️ Uang dibayarkan ${formatRupiah(dpNum)} — masih kurang ${formatRupiah(sisaCart)}.\n\n` +
          'Simpan sebagai BELUM LUNAS?\n(Kalau sudah dibayar penuh: tekan Batal, lalu ✅ Lunas.)',
      )
      if (!ok) return
    }

    setSaving(true)
    const totalModal = keranjang.reduce((s, i) => s + i.hargaPokok * i.jumlah, 0)
    const totalLabaBrg = keranjang.reduce((s, i) => s + i.laba, 0)
    const nomorHPBersih = rapikanHP(form.nomorHP) || '-' // bentuk baku (kunci poin) — lihat rapikanHP
    const isiRiwayat = {
      nama_pelanggan: form.namaPelanggan.trim() || '-',
      nomor_hp: nomorHPBersih,
      plat_kendaraan: form.platKendaraan.trim() || '-',
      jenis_motor: form.jenisMotor.trim().toUpperCase() || '-',
      nama_jasa: keranjangJasa.map((j) => j.nama).join(', '),
      nama_mekanik: keranjangMekanik.map((m) => m.nama).join(', ') || '-',
      mekanik_items: keranjangMekanik.map((m) => ({ nama: m.nama, persen: parseFloat(m.persen) || 0 })),
      biaya_jasa: totalJasaCart,
      jasa_items: JSON.parse(JSON.stringify(keranjangJasa)),
      items: JSON.parse(JSON.stringify(keranjang)),
      total_barang: totalBrgCart,
      modal_keluar: totalModal,
      laba_barang: totalLabaBrg,
      total_bayar: totalBayarBersih,
      cara_bayar: form.caraBayar,
      uangdibayarkan: dpNum,
      sisa_bayar: sisaCart,
      poin_didapat: poinAkanDidapat,
      poin_digunakan: poinDigunakanNum,
      diskon_poin: diskonPoin,
    }
    const sidik = JSON.stringify(isiRiwayat)
    if (percobaanSimpan.current?.sidik !== sidik) percobaanSimpan.current = { sidik, id: buatIdAcak() }

    // Satu langkah database: riwayat + stok + poin — semua tersimpan, atau tidak ada yang berubah
    // (sql/migrasi_transaksi_atomik.sql). Poin didapat & masa berlakunya dihitung di sini (aturan poin
    // cuma di usePoin); belum lunas → 0, poinnya masuk nanti saat pelunasan.
    const tglHariIni = hariIniISO()
    let hasilRiwayat
    try {
      hasilRiwayat = await simpanTransaksi(
        { id: percobaanSimpan.current.id, tgl: waktuSekarang(), ...isiRiwayat },
        {
          nomor_hp: nomorHPBersih,
          nama: isiRiwayat.nama_pelanggan,
          tanggal: tglHariIni,
          digunakan: poinDigunakanNum,
          didapat: sisaCart <= 0 ? hitungPoinDidapat(totalBayarBersih) : 0,
          kadaluarsa: tambahMasaBerlaku(tglHariIni),
        },
      )
    } catch (err) {
      // Id yang sama dipakai lagi kalau isian nggak diubah → aman ditekan Simpan lagi, nggak bakal dobel
      notify(
        gagalKoneksi(err)
          ? '❌ Gagal menyimpan — koneksi internet bermasalah. Cek internet, lalu tekan Simpan lagi (aman, nggak akan tersimpan dua kali).'
          : '❌ Transaksi TIDAK disimpan (belum ada yang berubah):\n' + err.message,
        'error',
        { lama: 8000 },
      )
      setSaving(false)
      return
    }

    percobaanSimpan.current = null
    setBaruDisimpan(hasilRiwayat)
    resetSemua()
    setSaving(false)
    // Balik ke atas: kotak hijau "✅ Tersimpan" (🖨️ Cetak / 📄 Kirim PDF) ada di paling atas form, dan
    // transaksi berikutnya juga mulai dari atas (nama pelanggan). Tanpa ini layar diam di tombol Simpan.
    window.scrollTo({ top: 0, behavior: 'smooth' })

    // Pesan sengaja pendek (1–2 baris, cepat hilang): rinciannya sudah ada di kotak hijau "✅ Tersimpan" di atas
    // form (lengkap dengan 🖨️ / 📄), jadi pesan ini nggak perlu lama-lama menutupi tab di atas.
    const poinTeks = [
      poinDigunakanNum > 0 ? `-${poinDigunakanNum}` : '',
      poinAkanDidapat > 0 ? `+${poinAkanDidapat}${sisaCart > 0 ? ' (setelah lunas)' : ''}` : '',
    ].filter(Boolean).join(' / ')
    notify(
      `✅ Tersimpan! ${formatRupiah(totalBayarBersih)} · ${sisaCart > 0 ? `Sisa ${formatRupiah(sisaCart)}` : 'Lunas'}` +
        (nomorHPBersih !== '-' && poinTeks ? `\n🎁 Poin ${poinTeks}` : ''),
      'success',
      { lama: 2500 },
    )
  }

  const dataTampil = useMemo(() => {
    let d = riwayat
    const kata = cari.trim().toUpperCase()
    if (kata) {
      const kataAngka = kata.replace(/\D/g, '')
      d = d.filter((r) => {
        const nama = (r.namaPelanggan || '').toUpperCase()
        const plat = (r.platKendaraan || '').toUpperCase()
        const hp = (r.nomorHP || '').replace(/\D/g, '')
        let uraian = (r.items || []).map((i) => i.nama).join(', ').toUpperCase()
        if (r.namaJasa) uraian += (uraian ? ' | ' : '') + r.namaJasa.toUpperCase()
        return nama.includes(kata) || plat.includes(kata) || (kataAngka.length >= 3 && hp.includes(kataAngka)) || uraian.includes(kata)
      })
    }
    // Lagi mencari (nama/plat/HP) → cari di SEMUA periode: biasanya yang dicari "pelanggan ini kapan
    // terakhir datang", dan kalau ikut dibatasi bulan ini, pelanggan bulan lalu kelihatan seperti nggak ada.
    // Filter tanggal yang dipilih tetap diingat, berlaku lagi begitu kata kunci dihapus.
    // Belum Lunas: yang PALING LAMA dulu (paling perlu ditagih), diurutkan dari tanggal transaksi
    if (hanyaBelumLunas) {
      const waktu = (r) => ambilTanggalDariTeks(r.tgl)?.getTime() ?? 0
      d = d.filter((r) => (r.sisaBayar || 0) > 0).reverse().sort((a, b) => waktu(a) - waktu(b))
    }
    if (!kata && !hanyaBelumLunas && (filterDari || filterSampai)) {
      // 'YYYY-MM-DD' tanpa jam dibaca JS sebagai UTC (jam 07:00/08:00 waktu Indonesia), jadi
      // transaksi di hari "Dari" sendiri ikut tersaring — tambah T00:00 biar dibaca waktu lokal.
      const tglDari = filterDari ? new Date(filterDari + 'T00:00:00') : new Date('2000-01-01T00:00:00')
      const tglSampai = filterSampai ? new Date(filterSampai + 'T00:00:00') : new Date()
      tglSampai.setHours(23, 59, 59)
      d = d.filter((r) => {
        const t = ambilTanggalDariTeks(r.tgl)
        if (!t) return true
        return t >= tglDari && t <= tglSampai
      })
    }
    return d
  }, [riwayat, cari, filterDari, filterSampai, hanyaBelumLunas])

  const jumlahBelumLunas = useMemo(() => riwayat.filter((r) => (r.sisaBayar || 0) > 0).length, [riwayat])

  // Ringkasan mengikuti persis baris yang tampil di tabel (hasil filter tanggal & pencarian).
  const ringkasan = useMemo(() => {
    let sisa = 0, total = 0, tunai = 0, qris = 0, transfer = 0, kartuDebit = 0, kartuKredit = 0
    dataTampil.forEach((r) => {
      const n = r.totalBayar || 0
      total += n
      sisa += r.sisaBayar || 0
      const c = (r.caraBayar || 'Tunai').toUpperCase() // kosong = Tunai (sama seperti yang ditampilkan di kartu)
      if (c.includes('TUNAI')) tunai += n
      else if (c.includes('QRIS')) qris += n
      else if (c.includes('TRANSFER')) transfer += n
      else if (c.includes('KREDIT')) kartuKredit += n
      else if (c.includes('DEBIT')) kartuDebit += n
    })
    return { jumlah: dataTampil.length, total, sisa, tunai, qris, transfer, kartuDebit, kartuKredit }
  }, [dataTampil])

  // Muat pembuat PDF di belakang layar sekali, biar tombol 📄 langsung membuka menu Bagikan
  useEffect(() => {
    const id = setTimeout(siapkanNotaPDF, 1500)
    return () => clearTimeout(id)
  }, [])

  const sedangBuatPDF = useRef(false)
  // 📄 Kirim nota PDF. WhatsApp nggak bisa dikirimi file langsung ke nomor tertentu, jadi kalau ada No. HP:
  // 1) buka chat WA ke nomor pelanggan dengan salam singkat (pelanggan baru pun nggak perlu disimpan di kontak),
  // 2) setelah balik ke app → "Lanjut kirim PDF?" → menu Bagikan, pelanggan sudah di paling atas (chat terbaru).
  // Tanpa No. HP → langsung menu Bagikan.
  async function kirimPDF(r, saldo) {
    if (sedangBuatPDF.current) return // ketukan dobel
    sedangBuatPDF.current = true
    try {
      const wa = linkWhatsApp(r.nomorHP, teksSalamNota(r, SHOP.nama))
      let hasil
      if (!wa) {
        hasil = await kirimNotaPDF(r, saldo, profil?.nama, confirm)
      } else {
        // Harus dibuka SEBELUM menunggu apa pun (masih dalam ketukan), kalau nggak diblokir browser
        window.open(wa, '_blank', 'noopener')
        const fileJanji = buatFileNota(r, saldo, profil?.nama) // dibuat selagi pengguna di WhatsApp
        fileJanji.catch(() => {})
        const nama = isPelangganUmum(r.namaPelanggan) ? 'pelanggan' : r.namaPelanggan
        const lanjut = await confirm(
          `💬 Chat WhatsApp ${nama} sudah dibuka — kirim salamnya dulu, lalu kembali ke sini.\n\n` +
            `📄 Lanjut kirim nota PDF?\n(Di daftar WhatsApp, pilih ${nama} — ada di paling atas)`,
        )
        if (!lanjut) return
        hasil = await bagikanNota(await fileJanji, confirm)
      }
      if (hasil === 'diunduh') notify('📄 Nota PDF sudah diunduh — kirim lewat WhatsApp dari file unduhan.')
    } catch (err) {
      notify('❌ Gagal membuat / membagikan nota PDF: ' + err.message, 'error')
    } finally {
      sedangBuatPDF.current = false
    }
  }

  async function hapus(r) {
    const items = r.items || []
    const ok = await confirm(
      items.length > 0
        ? '⚠️ Hapus riwayat ini?\nStok barang di transaksi ini akan dikembalikan & angka Terjual dikurangi.'
        : '⚠️ Hapus riwayat ini?',
    )
    if (!ok) return
    // Bar "Menyimpan…" & penghalang ketukan sejak awal
    const selesai = mulaiSesiSimpan()
    try {
      await hapusLangkah(r, items)
    } finally {
      selesai()
    }
  }

  async function hapusLangkah(r, items) {
    // Satu langkah database: poin dibatalkan + riwayat dihapus + stok dikembalikan (semua atau tidak sama sekali)
    const tglHariIni = hariIniISO()
    let hasil
    try {
      hasil = await hapusTransaksi(r.id, tglHariIni, tambahMasaBerlaku(tglHariIni))
    } catch (err) {
      notify(
        gagalKoneksi(err)
          ? '❌ Gagal menghapus — koneksi internet bermasalah. Cek internet, lalu coba lagi.'
          : '❌ Transaksi TIDAK dihapus (belum ada yang berubah):\n' + err.message,
        'error',
        { lama: 8000 },
      )
      return
    }
    if (!hasil?.terhapus) {
      notify('ⓘ Transaksi ini sudah terhapus sebelumnya.')
      return
    }
    const terlewat = hasil.barang_terlewat || []
    const dikembalikan = items.filter((i) => !terlewat.includes(i.nama))
    let pesan = '✅ Riwayat dihapus'
    if (dikembalikan.length > 0) pesan += ` & stok dikembalikan:\n${dikembalikan.map((i) => `- ${i.nama} +${i.jumlah} ${i.satuan || ''}`).join('\n')}`
    if (terlewat.length > 0) pesan += `\n\nⓘ Sudah tidak ada di Katalog (stok nggak dikembalikan):\n- ${terlewat.join('\n- ')}`
    notify(pesan, 'success', { lama: terlewat.length > 0 ? 8000 : 3500 })
  }

  // Pakai id (bukan urutan baris) — urutan bisa bergeser kalau ada transaksi baru masuk dari HP lain.
  const detailRiwayat = detailId != null ? riwayat.find((r) => r.id === detailId) || null : null
  const editRiwayat = editId != null ? riwayat.find((r) => r.id === editId) || null : null

  // Tanda "masih ada transaksi yang lagi diisi" di tab Input (kelihatan waktu lagi buka Riwayat).
  const jumlahIsiDraft = keranjang.length + keranjangJasa.length
  const adaDraft = !draftKosong({ form, keranjang, keranjangJasa, keranjangMekanik })

  return (
    <div>
      <BarTab
        daftar={[
          // Lagi di Riwayat tapi masih ada transaksi yang diisi → tanda di tab Input biar nggak lupa.
          { kunci: 'input', label: '🛒 Input Baru', tanda: tabTransaksi !== 'input' && adaDraft ? (jumlahIsiDraft || '•') : null },
          { kunci: 'riwayat', label: '📝 Riwayat' },
        ]}
        aktif={tabTransaksi}
        onPilih={gantiTabTransaksi}
      />

      {tabTransaksi === 'input' && (
      <div className="card">
        {baruDisimpan && (() => {
          const saldo = hitungSaldoPoin(poinLedger, baruDisimpan.nomorHP, hariIniISO())
          return (
            <div style={{ margin: '0 0 12px', padding: '8px 10px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, fontSize: 13, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ flex: '1 1 180px' }}>
                ✅ Tersimpan: <b>{isPelangganUmum(baruDisimpan.namaPelanggan) ? 'Umum' : baruDisimpan.namaPelanggan}</b> · {formatRupiah(baruDisimpan.totalBayar || 0)}
              </span>
              <button type="button" className="btn btn-blue btn-sm" onClick={() => cetakNota(baruDisimpan, saldo, profil?.nama)}>🖨️ Cetak</button>
              <button type="button" className="btn btn-sm" style={{ background: '#25d366' }} onClick={() => kirimPDF(baruDisimpan, saldo)}>📄 Kirim PDF</button>
              <button type="button" className="btn btn-sm" style={{ background: '#e5e7eb', color: '#333' }} onClick={() => setBaruDisimpan(null)} aria-label="Tutup">✕</button>
            </div>
          )
        })()}
        {infoDraft && (
          <div style={{ margin: '0 0 12px', padding: '8px 10px', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, fontSize: 13, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ flex: '1 1 200px' }}>
              📝 Transaksi yang belum selesai dilanjutkan{typeof infoDraft === 'string' ? ` (terakhir diisi ${infoDraft})` : ''}.
            </span>
            <button type="button" className="btn btn-sm" style={{ background: '#e5e7eb', color: '#333' }} onClick={() => setInfoDraft(null)}>OK</button>
            <button type="button" className="btn btn-sm btn-orange" onClick={resetSemua}>🗑️ Mulai baru</button>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 16 }}>
          <h3 style={{ fontSize: 15, margin: 0 }}>👤 Data Pelanggan</h3>
          {/* Salah isi di awal? Nggak perlu gulir ke bawah — cuma muncul kalau sudah ada isian */}
          {/* Selalu ada tapi disembunyikan waktu kosong (bukan ditambahkan saat huruf pertama diketik —
              perubahan tampilan tepat saat mengetik bisa bikin keyboard iPhone kehilangan huruf) */}
          <button
            className="btn btn-sm"
            type="button"
            style={{ background: 'white', color: '#dc2626', border: '1px solid #fca5a5', fontSize: 12, padding: '4px 12px', minHeight: 32, visibility: adaDraft ? 'visible' : 'hidden' }}
            onClick={kosongkanDenganKonfirmasi}
            disabled={!adaDraft}
            aria-hidden={!adaDraft}
          >
            🗑️ Kosongkan
          </button>
        </div>
        <div className="field" style={{ position: 'relative' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <label style={{ margin: 0 }}>Nama Pelanggan</label>
            <button
              type="button"
              className="btn btn-sm"
              style={{
                padding: '4px 12px', minHeight: 32, fontSize: 12, borderRadius: 999,
                background: form.namaPelanggan === NAMA_UMUM ? '#2563eb' : '#eef2f7', color: form.namaPelanggan === NAMA_UMUM ? 'white' : '#334155',
              }}
              onClick={() => setForm((f) => ({ ...f, namaPelanggan: NAMA_UMUM }))}
            >
              🚶 Pelanggan Umum
            </button>
          </div>
          <InputHapus
            value={form.namaPelanggan}
            onChange={(e) => { setForm((f) => ({ ...f, namaPelanggan: kapitalNama(e.target.value) })); setSaranAktif('nama') }}
            onBlur={() => setTimeout(() => setSaranAktif(null), 150)}
            placeholder="Nama Pelanggan"
          />
          {saranNama.length > 0 && <SaranPelanggan daftar={saranNama} onPilih={pilihPelangganOrang} />}
        </div>
        <div className="field" style={{ position: 'relative' }}>
          <label>Nomor HP</label>
          {/* Pelanggan buru-buru? Cukup Nomor HP — poin tetap tercatat walau nama kosong */}
          <InputHapus
            value={form.nomorHP}
            onChange={(e) => { isiDariHP(e.target.value); setSaranAktif('hp') }}
            onBlur={() => setTimeout(() => setSaranAktif(null), 150)}
            placeholder="📱 No. HP / cari 4 angka"
            inputMode="tel"
            // Autofill browser (nomor HP milik sendiri yang tersimpan di HP) bisa ikut campur & bikin
            // angka yang diketik hilang — daftar saran pelanggan sudah kita sediakan sendiri.
            autoComplete="off"
          />
          {saranHP.length > 0 && <SaranPelanggan daftar={saranHP} onPilih={pilihPelangganOrang} />}
        </div>
        {motorPelanggan.length > 0 && (
          <PilihMotor
            key={rapikanHP(hpTenang)}
            daftar={motorPelanggan}
            platSekarang={form.platKendaraan}
            onPilih={(m) => setForm((f) => ({ ...f, platKendaraan: m ? m.plat : '', jenisMotor: m ? m.motor : '' }))}
          />
        )}
        {/* Plat & motor pendek → sebaris */}
        <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="field" style={{ position: 'relative', flex: '1 1 130px' }}>
          <label>Nomor Plat</label>
          <InputHapus
            value={form.platKendaraan}
            onChange={(e) => { setForm((f) => ({ ...f, platKendaraan: e.target.value.toUpperCase() })); setSaranAktif('plat') }}
            onBlur={() => setTimeout(() => setSaranAktif(null), 150)}
            // Pelanggan belum diisi → kolom plat = cari pelanggan (cukup angkanya). Sudah diisi → contoh format.
            placeholder={form.namaPelanggan.trim() || form.nomorHP.trim() ? 'DK 1234 AB' : '🔍 Cari 1234'}
            autoCapitalize="characters" autoCorrect="off" spellCheck={false}
          />
          {saranAktif === 'plat' && saranList.length > 0 && (
            <SaranBox saranList={saranList} onPilih={pilihPelanggan} />
          )}
        </div>
        <div className="field" style={{ position: 'relative', flex: '1 1 130px' }}>
          <label>Jenis Motor</label>
          <InputHapus
            value={form.jenisMotor}
            onChange={(e) => { setForm((f) => ({ ...f, jenisMotor: e.target.value.toUpperCase() })); setSaranAktif('motor') }}
            onBlur={() => setTimeout(() => setSaranAktif(null), 150)}
            placeholder="HONDA BEAT"
            autoCapitalize="characters" autoCorrect="off" spellCheck={false}
          />
          {saranMotor.length > 0 && (
            <div style={{ position: 'absolute', zIndex: 5, background: 'white', border: '1px solid #ddd', borderRadius: 8, width: '100%', marginTop: 4, boxShadow: '0 4px 10px rgba(0,0,0,0.1)', maxHeight: TINGGI_SARAN, overflowY: 'auto' }}>
              {saranMotor.map((m) => (
                <div
                  key={m}
                  style={{ padding: '8px 10px', cursor: 'pointer', borderBottom: '1px solid #f0f0f0' }}
                  onMouseDown={() => { setForm((f) => ({ ...f, jenisMotor: m })); setSaranAktif(null) }}
                >
                  {m}
                </div>
              ))}
            </div>
          )}
        </div>
        </div>

        {riwayatPelangganAktif.length > 0 && (
          <div style={{ margin: '0 0 12px', padding: 10, background: '#fff8e1', borderRadius: 6, fontSize: 12 }}>
            {form.nomorHP.trim() && (
              <div style={{ marginBottom: 6, fontWeight: 700 }}>
                🎁 Saldo poin pelanggan: {saldoPoin} <span style={{ fontWeight: 400, color: '#78716c' }}>(semua motor)</span>
              </div>
            )}
            <strong>🕐 Kunjungan terakhir motor {form.platKendaraan.trim().toUpperCase()}:</strong>
            {riwayatPelangganAktif.map((r) => {
              const uraian = [...(r.items || []).map((x) => `${x.nama}×${x.jumlah}`), ...(r.jasaItems || []).map((x) => x.nama)].join(', ') || r.namaJasa || 'Jasa'
              return (
                <div key={r.id} style={{ marginTop: 4 }}>
                  📅 {r.tgl} — {uraian} ({formatRupiah(r.totalBayar || 0)})
                </div>
              )
            })}
          </div>
        )}

        <h3 style={{ fontSize: 15 }}>
          🔧 Jasa Service <small style={{ fontWeight: 400, color: '#888', fontSize: 12 }}>· boleh lebih dari satu</small>
        </h3>
        {jasaCepat.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 6px', marginBottom: 8, paddingTop: 6 }}>
            {jasaCepat.map((j) => {
              const diKeranjang = keranjangJasa.filter((x) => x.nama === j.nama).length
              return (
                <button
                  key={j.nama}
                  type="button"
                  onClick={() => tambahJasaCepat(j)}
                  title="Ketuk buat tambah (harga katalog)"
                  style={{
                    position: 'relative', border: '1px solid ' + (diKeranjang ? '#2563eb' : '#d1d5db'), borderRadius: 999, padding: '6px 12px', minHeight: 36,
                    background: diKeranjang ? '#dbeafe' : 'white', color: '#1e293b', fontSize: 13, cursor: 'pointer', maxWidth: '100%',
                  }}
                >
                  <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    ＋ {j.nama} <span style={{ color: '#64748b' }}>· {formatRupiah(Number(j.harga) || 0)}</span>
                  </span>
                  {diKeranjang > 0 && (
                    <span
                      style={{
                        position: 'absolute', top: -7, right: -5, minWidth: 20, height: 20, padding: '0 5px', borderRadius: 999,
                        background: '#2563eb', color: 'white', fontSize: 11, fontWeight: 700, lineHeight: '20px', textAlign: 'center',
                        boxSizing: 'border-box', pointerEvents: 'none',
                      }}
                    >
                      {diKeranjang}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        )}
        <div className="row">
          <div style={{ flex: '2 1 160px', position: 'relative' }}>
            <InputHapus
              placeholder="🔍 Cari jasa…"
              value={jasaCari}
              onChange={(e) => { setJasaCari(e.target.value); setSaranJasaAktif(true) }}
              onFocus={() => setSaranJasaAktif(true)}
              onBlur={() => setTimeout(() => setSaranJasaAktif(false), 150)}
            />
            {saranJasaAktif && saranJasa.length > 0 && <SaranJasaBox saranJasa={saranJasa} onPilih={pilihJasa} />}
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <input
              type="number"
              min="0"
              placeholder="Harga (Rp)"
              value={jasaHargaInput}
              onChange={(e) => setJasaHargaInput(e.target.value)}
            />
          </div>
        </div>
        {/* Tombol bantu (masuk keranjang), bukan tombol utama → gaya garis biru, biar nggak mirip "✅ Selesai & Simpan" */}
        <button
          className="btn btn-sm"
          type="button"
          style={{ marginTop: 8, background: 'white', color: '#1d4ed8', border: '1.5px solid #93c5fd' }}
          onClick={tambahJasaKeKeranjang}
        >
          ➕ Tambah Jasa
        </button>

        {keranjangJasa.length > 0 && (
          <div style={DAFTAR_KERANJANG}>
            {keranjangJasa.map((j) => (
              <div key={j.id} style={BARIS_KERANJANG}>
                <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>🔧 {j.nama}</span>
                <b style={{ whiteSpace: 'nowrap' }}>{formatRupiah(j.harga)}</b>
                <button type="button" className="btn btn-red btn-sm" style={TOMBOL_HAPUS_KECIL} onClick={() => hapusJasaDariKeranjang(j.id)} aria-label="Hapus jasa">✕</button>
              </div>
            ))}
          </div>
        )}

        <h3 style={{ fontSize: 15, marginTop: 15 }}>
          👨‍🔧 Mekanik{' '}
          <small style={{ fontWeight: 400, color: '#888', fontSize: 12 }} title={`% Bagi Hasil terisi otomatis dari pengaturan Staff (Solo / Bersama).${bolehUbahPersenMekanik ? '' : ' Angka tidak bisa diubah kasir.'}`}>
            · boleh lebih dari satu · maks. {MAX_PERSEN_MEKANIK}%
          </small>
        </h3>
        {/* Semua mekanik aktif jadi tombol (ketuk = pilih, ketuk lagi = batal). Kolom cari cuma muncul
            kalau mekaniknya banyak (> BATAS_TOMBOL_MEKANIK) — kalau sedikit, tombolnya sudah kelihatan semua. */}
        {mekanikAktif.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
            {mekanikAktif.map((s) => {
              const dipilih = keranjangMekanik.some((m) => m.nama === s.nama)
              return (
                <button
                  key={s.nama}
                  type="button"
                  aria-pressed={dipilih}
                  onClick={() => (dipilih ? hapusMekanikDariKeranjang(s.nama) : pilihMekanik(s))}
                  style={{
                    border: '1px solid ' + (dipilih ? '#2563eb' : '#d1d5db'), borderRadius: 999, padding: '6px 12px', minHeight: 36,
                    background: dipilih ? '#dbeafe' : 'white', color: dipilih ? '#1d4ed8' : '#1e293b', fontSize: 13,
                    fontWeight: dipilih ? 700 : 500, cursor: 'pointer', maxWidth: '100%',
                  }}
                >
                  {dipilih ? '✓ ' : ''}{s.nama}
                </button>
              )
            })}
          </div>
        )}
        {mekanikAktif.length === 0 && (
          <p style={{ margin: '0 0 8px', fontSize: 13, color: '#888' }}>Belum ada mekanik aktif — atur di 👤 Staff.</p>
        )}
        {mekanikAktif.length > BATAS_TOMBOL_MEKANIK && (
          <div style={{ position: 'relative' }}>
            <InputHapus
              placeholder="🔍 Cari/Pilih Mekanik..."
              value={mekanikCari}
              onChange={(e) => { setMekanikCari(e.target.value); setSaranMekanikAktif(true) }}
              onFocus={() => setSaranMekanikAktif(true)}
              onBlur={() => setTimeout(() => setSaranMekanikAktif(false), 150)}
            />
            {saranMekanikAktif && saranMekanik.length > 0 && <SaranMekanikBox saranMekanik={saranMekanik} onPilih={pilihMekanik} />}
          </div>
        )}

        {keranjangMekanik.length > 0 && (
          <div style={DAFTAR_KERANJANG}>
            {keranjangMekanik.map((m) => (
              <div key={m.nama} style={BARIS_KERANJANG}>
                <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>👨‍🔧 {m.nama}</span>
                {bolehUbahPersenMekanik ? (
                  <span style={{ whiteSpace: 'nowrap' }}>
                    <input
                      type="number"
                      min="0"
                      max={MAX_PERSEN_MEKANIK}
                      step="0.1"
                      inputMode="decimal"
                      value={m.persen}
                      onChange={(e) => ubahPersenMekanik(m.nama, e.target.value)}
                      style={{ width: 64, textAlign: 'right', padding: '4px 6px', minHeight: 32 }}
                      aria-label={'% bagi hasil ' + m.nama}
                    />{' '}%
                  </span>
                ) : (
                  <b>{m.persen}%</b>
                )}
                <button type="button" className="btn btn-red btn-sm" style={TOMBOL_HAPUS_KECIL} onClick={() => hapusMekanikDariKeranjang(m.nama)} aria-label="Hapus mekanik">✕</button>
              </div>
            ))}
            {(keranjangMekanik.length > 1 || melebihiBatasMekanik) && (
              <div style={{ padding: '4px 10px', fontSize: 12, fontWeight: 700, color: melebihiBatasMekanik ? '#c00' : '#888', textAlign: 'right' }}>
                Total: {totalPersenMekanik}% {melebihiBatasMekanik && '⚠️ melebihi batas!'}
              </div>
            )}
          </div>
        )}

        <h3 style={{ fontSize: 15, marginTop: 15 }}>📦 Barang</h3>
        {barangCepat.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 6px', marginBottom: 8, paddingTop: 6 }}>
            {barangCepat.map((b) => {
              const habis = (b.stok || 0) <= 0
              const diKeranjang = keranjang.find((x) => x.kode === b.kode)?.jumlah || 0
              return (
                <button
                  key={b.kode}
                  type="button"
                  disabled={habis}
                  onClick={() => pilihBarang(b)}
                  title={habis ? 'Stok habis' : `Stok ${b.stok}`}
                  style={{
                    position: 'relative', border: '1px solid ' + (diKeranjang ? '#2563eb' : '#d1d5db'), borderRadius: 999, padding: '6px 12px', minHeight: 36,
                    background: habis ? '#f3f4f6' : diKeranjang ? '#dbeafe' : 'white', color: habis ? '#aaa' : '#1e293b',
                    fontSize: 13, cursor: habis ? 'not-allowed' : 'pointer', maxWidth: '100%',
                  }}
                >
                  <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {habis ? '❌' : '＋'} {b.nama}
                  </span>
                  {/* Jumlah di keranjang = badge di pojok, bukan teks tambahan → lebar tombol tetap, nggak bikin pindah baris */}
                  {diKeranjang > 0 && (
                    <span
                      style={{
                        position: 'absolute', top: -7, right: -5, minWidth: 20, height: 20, padding: '0 5px', borderRadius: 999,
                        background: '#2563eb', color: 'white', fontSize: 11, fontWeight: 700, lineHeight: '20px', textAlign: 'center',
                        boxSizing: 'border-box', pointerEvents: 'none',
                      }}
                    >
                      {diKeranjang}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        )}
        <div style={{ position: 'relative' }}>
          <InputHapus
            placeholder="🔍 Cari Kode / Nama Barang… (ketuk buat tambah)"
            value={kodeJual}
            onChange={(e) => { setKodeJual(e.target.value.toUpperCase()); setSaranBarangAktif(true) }}
            onFocus={() => setSaranBarangAktif(true)}
            onBlur={() => setTimeout(() => setSaranBarangAktif(false), 150)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); enterCariBarang() } }}
            enterKeyHint="done"
            autoComplete="off"
          />
          {saranBarangAktif && saranBarang.length > 0 && <SaranBarangBox saranBarang={saranBarang} onPilih={pilihBarang} keranjang={keranjang} />}
        </div>

        {keranjang.length > 0 && (
          <div style={{ marginTop: 10, border: '1px solid #e5e7eb', borderRadius: 8, background: 'white' }}>
            {keranjang.map((item) => (
              <div key={item.kode} style={{ padding: '8px 10px', borderBottom: '1px solid #f0f0f0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere', fontWeight: 600 }}>{item.nama}</span>
                  <b style={{ whiteSpace: 'nowrap' }}>{formatRupiah(item.subtotal)}</b>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                  <button type="button" className="btn btn-sm" style={TOMBOL_QTY} onClick={() => tambahBarang(item, -1)} aria-label="Kurangi">−</button>
                  <InputJumlah nilai={item.jumlah} onSelesai={(teks) => ketikJumlahBarang(item, teks)} />
                  <button type="button" className="btn btn-sm" style={TOMBOL_QTY} onClick={() => tambahBarang(item, 1)} aria-label="Tambah">＋</button>
                  <small style={{ color: '#888', flex: 1 }}>{item.satuan} × {formatRupiah(item.hargaJual)}</small>
                  <button type="button" className="btn btn-red btn-sm" style={{ padding: '4px 10px' }} onClick={() => setJumlahBarang(item, 0)} aria-label="Hapus">🗑️</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 💳 Pembayaran — total ada di sini (bar total di bawah layar hilang waktu kotak ini kelihatan) */}
        <div ref={refBayar} style={{ marginTop: 12, padding: 10, background: '#f0f8ff', borderRadius: 6, scrollMarginTop: 120 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 700, fontSize: 15 }}>💳 TOTAL BAYAR</span>
            <b style={{ fontSize: 20, whiteSpace: 'nowrap' }}>{formatRupiah(totalBayarBersih)}</b>
          </div>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
            Barang {formatRupiah(totalBrgCart)} · Jasa {formatRupiah(totalJasaCart)}
            {diskonPoin > 0 && <span style={{ color: '#dc2626' }}> · Diskon poin −{formatRupiah(diskonPoin)}</span>}
            {poinAkanDidapat > 0 && <> · 🎁 +{poinAkanDidapat} poin{sisaCart > 0 && ' (setelah lunas)'}</>}
          </div>
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', scrollbarWidth: 'none', margin: '10px -2px 0', padding: '0 2px' }}>
            {CARA_BAYAR.map((c) => {
              const dipilih = form.caraBayar === c
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={dipilih}
                  onClick={() => setForm((f) => ({ ...f, caraBayar: c }))}
                  style={{
                    flexShrink: 0, whiteSpace: 'nowrap', borderRadius: 999, padding: '6px 12px', minHeight: 36, fontSize: 13, cursor: 'pointer',
                    border: '1px solid ' + (dipilih ? '#2563eb' : '#cbd5e1'), background: dipilih ? '#2563eb' : 'white', color: dipilih ? 'white' : '#334155',
                    fontWeight: dipilih ? 700 : 400,
                  }}
                >
                  {ikonCaraBayar(c)} {c}
                </button>
              )
            })}
          </div>
          <div className="field" style={{ marginTop: 10 }}>
            <label>💰 Uang Dibayarkan (DP)</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="number"
                min="0"
                inputMode="numeric"
                ref={refDP}
                value={form.lunasPenuh ? String(totalBayarBersih) : form.uangdibayarkan}
                // Ketik sendiri (mis. bayar sebagian) → Lunas otomatis mati, angka yang diketik dipakai
                onChange={(e) => setForm((f) => ({ ...f, uangdibayarkan: e.target.value, lunasPenuh: false }))}
                onFocus={(e) => e.target.value === '0' && e.target.select()}
                style={{ flex: 1, minWidth: 0 }}
              />
              {/* Hampir semua transaksi dibayar penuh → sekali ketuk, nggak perlu ngetik totalnya */}
              <button
                type="button"
                className="btn btn-sm"
                aria-pressed={!!form.lunasPenuh}
                disabled={totalBayarBersih <= 0 && !form.lunasPenuh}
                style={{
                  flexShrink: 0, whiteSpace: 'nowrap',
                  background: form.lunasPenuh ? '#16a34a' : 'white',
                  color: form.lunasPenuh ? 'white' : '#15803d', border: '1.5px solid #16a34a',
                }}
                onClick={() => {
                  if (form.lunasPenuh) {
                    // Matikan → kembali ke angka sebelumnya & kursor ke kolom, siap diubah
                    setForm((f) => ({ ...f, lunasPenuh: false, uangdibayarkan: f.dpSebelumLunas ?? '0' }))
                    setTimeout(() => refDP.current?.select(), 0)
                  } else {
                    setForm((f) => ({ ...f, lunasPenuh: true, dpSebelumLunas: f.uangdibayarkan }))
                  }
                }}
              >
                {form.lunasPenuh ? '✅ Lunas' : '☐ Lunas'}
              </button>
            </div>
            <p style={{ marginTop: 6, fontWeight: 600, color: sisaCart > 0 ? '#c2410c' : '#15803d' }}>
              {sisaCart > 0 ? <>⚠️ Sisa {formatRupiah(sisaCart)} · Belum Lunas</> : totalBayarBersih > 0 ? '✅ Lunas' : null}
            </p>
          </div>
          {/* 🎁 Poin: kolomnya cuma muncul kalau pelanggan ini memang bisa pakai poin */}
          {saldoPoin >= MIN_POIN_PAKAI || poinDigunakan ? (
            <div className="field" style={{ marginTop: 10 }}>
              <label>🎁 Gunakan Poin <small style={{ fontWeight: 400, color: '#888' }}>(saldo {saldoPoin})</small></label>
              <input
                type="number"
                min="0"
                inputMode="numeric"
                value={poinDigunakan}
                onChange={(e) => setPoinDigunakan(e.target.value)}
                placeholder={`Min. ${MIN_POIN_PAKAI} poin · 1 poin = ${formatRupiah(NILAI_RUPIAH_PER_POIN)}`}
              />
            </div>
          ) : (
            form.nomorHP.trim() && (
              <p style={{ fontSize: 12, color: '#888', margin: '0 0 10px' }}>
                🎁 Saldo poin {saldoPoin} (min. {MIN_POIN_PAKAI} buat dipakai)
              </p>
            )
          )}
          {/* Kosongkan sengaja dibuat kecil & dijauhkan dari tombol Simpan, biar nggak kepencet */}
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
            <button className="btn" onClick={selesaikanTransaksi} disabled={saving}>{saving ? 'Menyimpan…' : '✅ Selesai & Simpan'}</button>
            <button
              className="btn btn-sm"
              type="button"
              style={{ marginLeft: 'auto', background: 'white', color: '#dc2626', border: '1px solid #fca5a5', fontSize: 13 }}
              onClick={kosongkanDenganKonfirmasi}
            >
              🗑️ Kosongkan
            </button>
          </div>
        </div>
      </div>
      )}

      {tabTransaksi === 'input' && jumlahIsiDraft > 0 && !bayarTerlihat && (
        <BarBayar
          jumlah={jumlahIsiDraft}
          total={totalBayarBersih}
          onBayar={() => refBayar.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        />
      )}

      {tabTransaksi === 'riwayat' && (
      <div className="card">
        <div style={{ marginBottom: 10, padding: 10, background: '#f0f7ff', borderRadius: 6 }}>
          <InputHapus
            placeholder="🔍 Ketik Nama / Plat / Nomor HP..."
            value={cari}
            onChange={(e) => setCari(e.target.value)}
            autoComplete="off"
          />
          {/* Selama mencari, filter tanggal nggak dipakai (cari di semua periode) → diredupkan */}
          {/* Selama ⏳ Belum Lunas aktif, periode juga nggak dipakai (semua periode) → diredupkan */}
          <div style={cari.trim() || hanyaBelumLunas ? { opacity: 0.35, pointerEvents: 'none' } : undefined} aria-disabled={!!cari.trim() || hanyaBelumLunas}>
            <FilterPeriode dari={filterDari} sampai={filterSampai} onChange={(d, s) => { setFilterDari(d); setFilterSampai(s) }} />
          </div>
          {(jumlahBelumLunas > 0 || hanyaBelumLunas) && (
            <button
              type="button"
              onClick={() => setHanyaBelumLunas((v) => !v)}
              aria-pressed={hanyaBelumLunas}
              style={{
                marginTop: 8, borderRadius: 999, padding: '6px 12px', minHeight: 34, fontSize: 13, cursor: 'pointer',
                border: '1.5px solid #f97316', fontWeight: 700,
                background: hanyaBelumLunas ? '#f97316' : '#fff7ed', color: hanyaBelumLunas ? 'white' : '#c2410c',
              }}
            >
              ⏳ Belum Lunas {jumlahBelumLunas}
            </button>
          )}
          {/* Satu baris ringkasan: periode/hasil cari + jumlah + total. Rincian per cara bayar dilipat. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 13, flexWrap: 'wrap' }}>
            <span style={{ flex: 1, minWidth: 0, color: cari.trim() ? '#1d4ed8' : '#334155', fontWeight: 600 }}>
              {hanyaBelumLunas ? '⏳ Belum Lunas' : cari.trim() ? '🔍 Semua periode' : `📅 ${labelPeriode(filterDari, filterSampai)}`}
              {' · '}{ringkasan.jumlah} transaksi · {hanyaBelumLunas
                ? <b style={{ whiteSpace: 'nowrap', color: '#c2410c' }}>Sisa {formatRupiah(ringkasan.sisa)}</b>
                : <b style={{ whiteSpace: 'nowrap' }}>{formatRupiah(ringkasan.total)}</b>}
            </span>
            {ringkasan.jumlah > 0 && !hanyaBelumLunas && (
              <button
                type="button"
                onClick={() => setBukaRincian((v) => !v)}
                style={{ border: 'none', background: 'none', padding: '4px 0', minHeight: 0, color: '#2563eb', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
              >
                Rincian {bukaRincian ? '▲' : '▾'}
              </button>
            )}
          </div>
          {bukaRincian && ringkasan.jumlah > 0 && !hanyaBelumLunas && (
            <div style={{ marginTop: 6, padding: '8px 10px', background: 'white', borderRadius: 6, fontSize: 13, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '2px 12px' }}>
              {[
                ['💵 Tunai', ringkasan.tunai],
                ['📱 QRIS', ringkasan.qris],
                ['🏦 Transfer', ringkasan.transfer],
                ['🏧 Kartu Debit', ringkasan.kartuDebit],
                ['💳 Kartu Kredit', ringkasan.kartuKredit],
              ].map(([label, n]) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 6, color: n ? '#1e293b' : '#aaa' }}>
                  <span>{label}</span>
                  <b>{formatRupiah(n)}</b>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Daftar ikut gulir halaman (bukan kotak gulir sendiri setinggi 60% layar): di HP, kotak gulir di dalam
            halaman bikin kartu terakhir nyangkut di balik menu bawah sampai halamannya ikut digulir. */}
        <div className="table-scroll" style={{ maxHeight: 'none', overflowY: 'visible' }}>
          {isLoading && <p style={{ padding: 12, margin: 0, color: '#888', textAlign: 'center' }}>Memuat...</p>}
          {!isLoading && dataTampil.length === 0 && (
            <p style={{ padding: 12, margin: 0, color: '#888', textAlign: 'center' }}>
              {hanyaBelumLunas ? '✅ Nggak ada transaksi belum lunas' : cari.trim() ? '🔍 Tidak ada transaksi yang cocok (semua periode)' : '📭 Belum ada transaksi'}
            </p>
          )}
          {dataTampil.map((r) => (
            <KartuRiwayat
              key={r.id}
              r={r}
              onDetail={() => setDetailId(r.id)}
              onUbah={() => setEditId(r.id)}
              onCetak={() =>
                cetakNota(
                  r,
                  r.id === riwayat[0]?.id ? hitungSaldoPoin(poinLedger, r.nomorHP, hariIniISO()) : undefined,
                  profil?.nama,
                )
              }
              onHapus={() => hapus(r)}
              // Filter ⏳ Belum Lunas → 💬 WA kirim pesan tagihan sisa bayar; selain itu 📄 kirim nota PDF
              linkTagih={hanyaBelumLunas && (r.sisaBayar || 0) > 0 ? linkTagihWA(r) : null}
              onKirimPDF={() => kirimPDF(r, r.id === riwayat[0]?.id ? hitungSaldoPoin(poinLedger, r.nomorHP, hariIniISO()) : undefined)}
            />
          ))}
        </div>

      </div>
      )}

      {detailRiwayat && (
        <Modal title="📋 Detail Transaksi" onClose={() => setDetailId(null)}>
          <DetailTransaksi r={detailRiwayat} poinLedger={poinLedger} />
        </Modal>
      )}

      {editRiwayat && (
        <EditRiwayatModal key={editRiwayat.id}
          data={editRiwayat}
          pemilik={profil?.peran === 'pemilik'}
          poinSudahMasuk={poinLedger.some((l) => l.riwayatId === editRiwayat.id && l.jenis === 'earn')}
          onClose={() => setEditId(null)}
          onKlaimPoin={async (hpMentah, namaBaru) => {
            const hpBaru = rapikanHP(hpMentah)
            const lunas = (editRiwayat.sisaBayar || 0) <= 0
            // Masa berlaku dihitung dari tanggal transaksi, bukan hari klaim.
            const tgl = tanggalISO(ambilTanggalDariTeks(editRiwayat.tgl) || new Date())
            const poin = hitungPoinDidapat(editRiwayat.totalBayar)
            try {
              // Satu langkah database: pasang No. HP (+ nama) dan, kalau sudah lunas, poinnya langsung masuk.
              // Belum lunas → cuma No. HP; poinnya nanti masuk sendiri pas pelunasan.
              const hasil = await klaimPoin(
                editRiwayat.id,
                hpBaru,
                namaBaru && isPelangganUmum(editRiwayat.namaPelanggan) ? namaBaru : null,
                { tanggal: tgl, didapat: poin, kadaluarsa: tambahMasaBerlaku(tgl) },
              )
              notify(
                hasil.sudah_ada
                  ? 'ⓘ Poin transaksi ini sudah masuk sebelumnya — tidak ada yang diubah.'
                  : lunas
                    ? `✅ Poin susulan masuk!\n📱 ${hpBaru}\n🎁 +${poin} poin`
                    : `✅ No. HP dipasang: ${hpBaru}\n🎁 ${poin} poin akan masuk setelah transaksi ini lunas.`,
              )
              setEditId(null)
            } catch (err) {
              notify('❌ Gagal menyimpan ke cloud: ' + err.message, 'error')
            }
          }}
          onSimpanPelanggan={async (kolomMentah) => {
            const kolom = { ...kolomMentah, nomor_hp: rapikanHP(kolomMentah.nomor_hp) || '-' }
            try {
              await ubahRiwayat(editRiwayat.id, kolom)
              notify('✅ Data berhasil diubah!')
              setEditId(null)
            } catch (err) {
              notify('❌ Gagal menyimpan ke cloud: ' + err.message, 'error')
            }
          }}
          onCatatPelunasan={async (nominal, caraBayar) => {
            try {
              const sisaBaru = await catatPelunasan(editRiwayat, nominal, caraBayar)
              notify(pesanPelunasan(nominal, caraBayar, sisaBaru))
              setEditId(null)
            } catch (err) {
              notify('❌ Gagal menyimpan ke cloud: ' + err.message, 'error')
            }
          }}
        />
      )}
    </div>
  )
}

// Daftar saran: maks. ±4–5 baris (sisanya di-scroll di dalam daftar) → muat di atas keyboard HP.
// Pilih langsung di mousedown (kolom ketik lepas fokus → keyboard menutup). Sengaja TIDAK pakai trik
// "cegah mousedown + pilih di click" — di halaman ini bikin kolom berikutnya kadang nggak bisa diketik.
const TINGGI_SARAN = 200

// Berhenti mengetik No. HP selama ini → baru daftar saran / tombol motor / isi otomatis muncul.
// Mekanik aktif sebanyak ini atau kurang → cukup tombol; lebih dari ini → kolom cari ikut muncul
const BATAS_TOMBOL_MEKANIK = 8
const JEDA_KETIK_HP = 400

const kunciPlat = (plat) => (plat || '').replace(/\s+/g, '').toUpperCase()

// Daftar motor (plat unik) dari riwayat pelanggan dengan No. HP ini — terbaru dulu.
function daftarMotorDariHP(riwayat, hp) {
  const nomor = rapikanHP(hp)
  if (nomor.length < 8) return []
  const hasil = []
  const sudah = new Set()
  riwayat.forEach((r) => {
    const k = kunciPlat(r.platKendaraan)
    if (!k || k === '-' || sudah.has(k) || rapikanHP(r.nomorHP) !== nomor) return
    sudah.add(k)
    hasil.push({ plat: r.platKendaraan, motor: r.jenisMotor && r.jenisMotor !== '-' ? r.jenisMotor : '' })
  })
  return hasil
}

// Motor pelanggan ini → ketuk motor yang dibawa hari ini (plat & jenis motor langsung terisi).
// 1 motor: sudah terisi otomatis, tombolnya cuma buat ganti ke "Motor lain". 2+ motor: wajib pilih.
function PilihMotor({ daftar, platSekarang, onPilih }) {
  const aktif = kunciPlat(platSekarang)
  const [pilihLain, setPilihLain] = useState(false) // "Motor lain" diketuk (plat masih kosong pun tetap kelihatan terpilih)
  const chip = (dipilih) => ({
    border: '1px solid ' + (dipilih ? '#2563eb' : '#d1d5db'), borderRadius: 999, padding: '6px 12px', minHeight: 36,
    background: dipilih ? '#dbeafe' : 'white', color: '#1e293b', fontSize: 13, cursor: 'pointer', maxWidth: '100%',
    fontWeight: dipilih ? 700 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  })
  const motorBaru = aktif ? !daftar.some((m) => kunciPlat(m.plat) === aktif) : pilihLain
  return (
    <div style={{ margin: '-4px 0 12px' }}>
      <div style={{ fontSize: 12, color: '#555', marginBottom: 6 }}>
        {daftar.length > 1 ? `🏍️ Punya ${daftar.length} motor — yang dibawa hari ini?` : '🏍️ Motor pelanggan ini:'}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {daftar.map((m) => {
          const dipilih = kunciPlat(m.plat) === aktif
          return (
            <button key={m.plat} type="button" aria-pressed={dipilih} style={chip(dipilih)} onClick={() => { setPilihLain(false); onPilih(m) }}>
              {dipilih ? '✓ ' : ''}{m.plat}{m.motor && <span style={{ color: '#64748b', fontWeight: 400 }}> · {m.motor}</span>}
            </button>
          )
        })}
        <button type="button" aria-pressed={motorBaru} style={chip(motorBaru)} onClick={() => { setPilihLain(true); onPilih(null) }}>
          {motorBaru ? '✓ ' : '＋ '}Motor lain
        </button>
      </div>
    </div>
  )
}

// Saran kolom Nama — satu baris per pelanggan, motornya digabung.
function SaranPelanggan({ daftar, onPilih }) {
  return (
    <div style={{ position: 'absolute', zIndex: 5, background: 'white', border: '1px solid #ddd', borderRadius: 8, width: '100%', marginTop: 4, boxShadow: '0 4px 10px rgba(0,0,0,0.1)', maxHeight: TINGGI_SARAN, overflowY: 'auto' }}>
      {daftar.map((p) => (
        <div key={p.kunci} style={{ padding: '8px 10px', cursor: 'pointer', borderBottom: '1px solid #f0f0f0' }} onMouseDown={() => onPilih(p)}>
          <b>{p.nama}</b>{p.nomorHP && <span style={{ color: '#64748b' }}> · 📱 {p.nomorHP}</span>}
          <br />
          <small style={{ color: '#888' }}>
            {p.motor.length === 0 ? '🏍️ -' : p.motor.length === 1
              ? `🏍️ ${p.motor[0].plat}${p.motor[0].motor ? ' · ' + p.motor[0].motor : ''}`
              : `🏍️ ${p.motor.length} motor: ${p.motor.map((m) => m.plat).join(', ')}`}
            {' · terakhir '}{(p.kunjunganTerakhir || '').split(' ')[0]}
          </small>
        </div>
      ))}
    </div>
  )
}

function SaranBox({ saranList, onPilih }) {
  return (
    <div style={{ position: 'absolute', zIndex: 5, background: 'white', border: '1px solid #ddd', borderRadius: 8, width: '100%', marginTop: 4, boxShadow: '0 4px 10px rgba(0,0,0,0.1)', maxHeight: TINGGI_SARAN, overflowY: 'auto' }}>
      {saranList.map((p) => (
        <div
          key={p.nama + p.plat}
          style={{ padding: '8px 10px', cursor: 'pointer', borderBottom: '1px solid #f0f0f0' }}
          onMouseDown={() => onPilih(p)}
        >
          {p.nama} — {p.plat} — {p.motor}
          {p.kunjunganTerakhir && <><br /><small style={{ color: '#888' }}>Kunjungan terakhir: {p.kunjunganTerakhir}</small></>}
        </div>
      ))}
    </div>
  )
}

// Kolom jumlah di keranjang: bebas diketik (boleh kosong sebentar), baru dipakai waktu selesai
// (keluar dari kolom / Enter). Kalau jumlah berubah dari luar (tombol − ＋), ikut diperbarui.
function InputJumlah({ nilai, onSelesai }) {
  const [teks, setTeks] = useState(String(nilai))
  useEffect(() => setTeks(String(nilai)), [nilai])
  const selesai = () => {
    if (teks !== String(nilai)) onSelesai(teks)
    setTeks(String(nilai))
  }
  return (
    <input
      type="number"
      min="1"
      inputMode="numeric"
      value={teks}
      onChange={(e) => setTeks(e.target.value)}
      onBlur={selesai}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
      style={{ width: 64, textAlign: 'center', padding: '6px 4px' }}
      aria-label="Jumlah"
    />
  )
}

// Satu transaksi di Riwayat Penjualan — kartu (bukan tabel lebar), enak dibaca di HP tanpa geser ke samping.
// Isi jendela 📋 Detail Transaksi — disusun seperti nota: status bayar di atas, rincian dengan angka rata
// kanan, lalu pembayaran. Poin "didapat" dibaca dari poin_ledger (yang BENAR-BENAR sudah masuk), bukan
// dari angka yang dicatat waktu transaksi dibuat — transaksi Belum Lunas baru dapat poin setelah lunas.
function DetailTransaksi({ r, poinLedger }) {
  const lunas = (r.sisaBayar || 0) <= 0
  const ada = (v) => v && String(v).trim() && String(v).trim() !== '-'
  const garis = { borderTop: '1px dashed #cbd5e1', margin: '10px 0' }
  const baris = (kiri, kanan, gaya) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '2px 0', ...gaya }}>
      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{kiri}</span>
      <span style={{ whiteSpace: 'nowrap' }}>{kanan}</span>
    </div>
  )

  const judulKelompok = (label, subtotal) =>
    baris(label, formatRupiah(subtotal), { fontSize: 12, fontWeight: 700, color: '#64748b', letterSpacing: 0.3 })

  const jasa = (r.jasaItems || []).length > 0
    ? r.jasaItems.map((j) => ({ nama: j.nama, harga: j.harga || 0 }))
    : ada(r.namaJasa) || (r.biayaJasa || 0) > 0 ? [{ nama: ada(r.namaJasa) ? r.namaJasa : 'Jasa', harga: r.biayaJasa || 0 }] : []
  const barang = r.items || []

  const poinMasuk = poinLedger.filter((l) => l.riwayatId === r.id && l.jenis === 'earn').reduce((n, l) => n + (l.jumlah || 0), 0)
  const bagianPoin = []
  if ((r.poinDigunakan || 0) > 0) bagianPoin.push(<span key="pakai">dipakai {r.poinDigunakan}</span>)
  if (poinMasuk > 0) bagianPoin.push(<b key="masuk" style={{ color: '#15803d' }}>+{poinMasuk} poin</b>)
  else if ((r.poinDidapat || 0) > 0 && !tanpaHP(r.nomorHP))
    bagianPoin.push(
      <span key="nanti" style={{ color: '#94a3b8' }}>
        +{r.poinDidapat} poin ({lunas ? 'belum masuk' : 'masuk setelah lunas'})
      </span>,
    )

  return (
    <div style={{ fontSize: 14, lineHeight: 1.45 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div>
          {r.noTransaksi && <div style={{ fontWeight: 700 }}>🧾 {r.noTransaksi}</div>}
          <div style={{ color: '#64748b', fontSize: 13 }}>{r.tgl}</div>
        </div>
        <span
          className="badge"
          style={lunas
            ? { background: '#dcfce7', color: '#15803d', fontWeight: 700, whiteSpace: 'nowrap' }
            : { background: '#fff7ed', color: '#c2410c', border: '1.5px solid #f97316', fontWeight: 700, whiteSpace: 'nowrap' }}
        >
          {lunas ? '✅ Lunas' : '⏳ Belum Lunas'}
        </span>
      </div>

      <div style={garis} />
      <div>
        👤 <b>{isPelangganUmum(r.namaPelanggan) ? 'Pelanggan Umum' : r.namaPelanggan}</b>
        {!tanpaHP(r.nomorHP) && <span style={{ color: '#475569' }}> · 📱 {r.nomorHP}</span>}
      </div>
      {(ada(r.platKendaraan) || ada(r.jenisMotor)) && (
        <div>🏍️ {[r.platKendaraan, r.jenisMotor].filter(ada).join(' · ')}</div>
      )}
      {ada(r.namaMekanik) && <div>🔧 Mekanik: {r.namaMekanik}</div>}

      <div style={garis} />
      {/* Rincian dikelompokkan: 🔧 JASA lalu 📦 BARANG, masing-masing judul kecil + subtotal, isinya menjorok */}
      {jasa.length > 0 && (
        <>
          {judulKelompok('🔧 JASA', jasa.reduce((n, j) => n + j.harga, 0))}
          {jasa.map((j, i) => <div key={'j' + i}>{baris(j.nama, formatRupiah(j.harga), { paddingLeft: 14 })}</div>)}
        </>
      )}
      {barang.length > 0 && (
        <div style={{ marginTop: jasa.length > 0 ? 8 : 0 }}>
          {judulKelompok('📦 BARANG', barang.reduce((n, x) => n + (x.subtotal || 0), 0))}
          {barang.map((x, i) => <div key={'b' + i}>{baris(`${x.nama} × ${x.jumlah}`, formatRupiah(x.subtotal || 0), { paddingLeft: 14 })}</div>)}
        </div>
      )}
      {jasa.length === 0 && barang.length === 0 && <div style={{ color: '#94a3b8' }}>(tidak ada rincian)</div>}
      {(r.diskonPoin || 0) > 0 && baris('🎁 Diskon poin', '−' + formatRupiah(r.diskonPoin), { color: '#dc2626', marginTop: 8 })}

      <div style={garis} />
      {baris(<b>TOTAL</b>, <b style={{ fontSize: 17 }}>{formatRupiah(r.totalBayar || 0)}</b>)}
      {lunas ? (
        baris('', <span style={{ color: '#475569' }}>{ikonCaraBayar(r.caraBayar || 'Tunai')} {r.caraBayar || 'Tunai'}</span>)
      ) : (
        <>
          {baris(`Dibayar (${ikonCaraBayar(r.caraBayar || 'Tunai')} ${r.caraBayar || 'Tunai'})`, formatRupiah(r.uangdibayarkan || 0))}
          {baris(<b>Sisa</b>, <b>{formatRupiah(r.sisaBayar || 0)}</b>, { color: '#c2410c' })}
        </>
      )}

      {bagianPoin.length > 0 && (
        <>
          <div style={garis} />
          <div>
            🎁 {bagianPoin.reduce((acc, el, i) => (i === 0 ? [el] : [...acc, ' · ', el]), [])}
          </div>
        </>
      )}
    </div>
  )
}

function KartuRiwayat({ r, onDetail, onUbah, onCetak, onHapus, linkTagih, onKirimPDF }) {
  const uraian = [...(r.items || []).map((x) => `${x.nama}×${x.jumlah}`), ...(r.jasaItems || []).map((x) => x.nama)].join(', ') || r.namaJasa || 'Jasa'
  const lunas = (r.sisaBayar || 0) <= 0
  const adaPelanggan = !isPelangganUmum(r.namaPelanggan)
  const plat = r.platKendaraan && r.platKendaraan !== '-' ? r.platKendaraan : ''
  const tombol = { padding: '4px 10px', minHeight: 32 }
  return (
    <div style={{ padding: '10px 12px', borderBottom: '1px solid #eee' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <b style={{ overflowWrap: 'anywhere' }}>{adaPelanggan ? r.namaPelanggan : '🚶 Umum'}</b>
          {plat && <span style={{ color: '#555' }}> · {plat}</span>}
          <div style={{ fontSize: 12, color: '#888' }}>
            {r.tgl}
            {r.namaMekanik && r.namaMekanik !== '-' && <> · 🔧 {r.namaMekanik}</>}
            {r.nomorHP && r.nomorHP !== '-' && <> · 📱 {r.nomorHP}</>}
          </div>
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <b style={{ whiteSpace: 'nowrap' }}>{formatRupiah(r.totalBayar || 0)}</b>
          <div style={{ fontSize: 12, color: '#666', whiteSpace: 'nowrap' }}>{ikonCaraBayar(r.caraBayar || 'Tunai')} {r.caraBayar || 'Tunai'}</div>
          {lunas ? (
            <span className="badge" style={{ background: '#dcfce7', color: '#15803d', fontWeight: 700, whiteSpace: 'nowrap', marginTop: 2, display: 'inline-block' }}>
              ✅ Lunas
            </span>
          ) : (
            // Belum lunas → tombol (bukan cuma label): langsung buka jendela pelunasan
            <button
              type="button"
              onClick={onUbah}
              title="Catat pelunasan"
              style={{
                display: 'block', marginTop: 4, marginLeft: 'auto', padding: '4px 10px', minHeight: 0, borderRadius: 8, cursor: 'pointer',
                border: '1.5px solid #f97316', background: '#fff7ed', color: '#c2410c', fontWeight: 700, fontSize: 12, lineHeight: 1.3, textAlign: 'right',
              }}
            >
              <span style={{ whiteSpace: 'nowrap' }}>⚠️ Sisa {formatRupiah(r.sisaBayar)}</span>
              <span style={{ display: 'block', whiteSpace: 'nowrap' }}>💰 Lunasi ›</span>
            </button>
          )}
        </div>
      </div>
      <div
        onClick={onDetail}
        title={uraian}
        style={{
          fontSize: 13, color: '#374151', marginTop: 4, cursor: 'pointer',
          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere',
        }}
      >
        {uraian}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
        <button className="btn btn-blue btn-sm" style={tombol} onClick={onDetail} title="Detail">📋</button>
        <button className="btn btn-orange btn-sm" style={tombol} onClick={onUbah} title="Ubah / pelunasan">✏️</button>
        <button className="btn btn-blue btn-sm" style={tombol} onClick={onCetak} title="Cetak nota">🖨️</button>
        {linkTagih ? (
          <a className="btn btn-sm" href={linkTagih} target="_blank" rel="noreferrer" style={{ ...tombol, background: '#25d366', textDecoration: 'none' }} title="Kirim pengingat bayar lewat WhatsApp">
            💬
          </a>
        ) : (
          <button className="btn btn-sm" style={{ ...tombol, background: '#25d366' }} onClick={onKirimPDF} title="Kirim nota PDF (WhatsApp, dll.)">📄</button>
        )}
        <AksiPemilik><button className="btn btn-red btn-sm" style={tombol} onClick={onHapus} title="Hapus">🗑️</button></AksiPemilik>
      </div>
    </div>
  )
}

const TOMBOL_QTY = { minWidth: 40, padding: '4px 0', fontSize: 18, background: '#e5e7eb', color: '#333' }

function SaranBarangBox({ saranBarang, onPilih, keranjang = [] }) {
  return (
    <div style={{ position: 'absolute', zIndex: 5, background: 'white', border: '1px solid #ddd', borderRadius: 8, width: '100%', marginTop: 4, boxShadow: '0 4px 10px rgba(0,0,0,0.1)', maxHeight: TINGGI_SARAN, overflowY: 'auto' }}>
      {saranBarang.map((b) => (
        <div
          key={b.kode}
          style={{ padding: '8px 10px', cursor: 'pointer', borderBottom: '1px solid #f0f0f0', display: 'flex', justifyContent: 'space-between', gap: 8 }}
          onMouseDown={() => onPilih(b)}
        >
          <span>
            {b.nama} <small style={{ color: '#888' }}>({b.kode})</small>
            {keranjang.some((x) => x.kode === b.kode) && <small style={{ color: '#2563eb' }}> · di keranjang ×{keranjang.find((x) => x.kode === b.kode).jumlah}</small>}
          </span>
          <small style={{ color: (b.stok || 0) <= 0 ? '#c00' : '#888', whiteSpace: 'nowrap' }}>{(b.stok || 0) <= 0 ? 'Habis' : `Stok: ${b.stok}`} ＋</small>
        </div>
      ))}
    </div>
  )
}

function SaranJasaBox({ saranJasa, onPilih }) {
  return (
    <div style={{ position: 'absolute', zIndex: 5, background: 'white', border: '1px solid #ddd', borderRadius: 8, width: '100%', marginTop: 4, boxShadow: '0 4px 10px rgba(0,0,0,0.1)', maxHeight: TINGGI_SARAN, overflowY: 'auto' }}>
      {saranJasa.map((j) => (
        <div
          key={j.id}
          style={{ padding: '8px 10px', cursor: 'pointer', borderBottom: '1px solid #f0f0f0', display: 'flex', justifyContent: 'space-between', gap: 8 }}
          onMouseDown={() => onPilih(j)}
        >
          <span>🔧 {j.nama}</span>
          <small style={{ color: '#888', whiteSpace: 'nowrap' }}>{formatRupiah(j.harga || 0)}</small>
        </div>
      ))}
    </div>
  )
}

function SaranMekanikBox({ saranMekanik, onPilih }) {
  return (
    <div style={{ position: 'absolute', zIndex: 5, background: 'white', border: '1px solid #ddd', borderRadius: 8, width: '100%', marginTop: 4, boxShadow: '0 4px 10px rgba(0,0,0,0.1)', maxHeight: TINGGI_SARAN, overflowY: 'auto' }}>
      {saranMekanik.map((s) => (
        <div
          key={s.kode}
          style={{ padding: '8px 10px', cursor: 'pointer', borderBottom: '1px solid #f0f0f0' }}
          onMouseDown={() => onPilih(s)}
        >
          👨‍🔧 {s.nama}
        </div>
      ))}
    </div>
  )
}

// Judul bagian yang bisa dilipat (dipakai di jendela Ubah Transaksi).
function JudulLipat({ buka, onToggle, children }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={buka}
      style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginTop: 10,
        padding: '10px 12px', minHeight: 44, border: '1px solid #e5e7eb', borderRadius: 10, cursor: 'pointer',
        background: buka ? '#f8fafc' : 'white', color: '#1e293b', fontSize: 15, fontWeight: 700, textAlign: 'left',
      }}
    >
      <span>{children}</span>
      <span style={{ color: '#64748b', fontSize: 13 }}>{buka ? '▲ Tutup' : '▼ Buka'}</span>
    </button>
  )
}

function EditRiwayatModal({ data, pemilik, poinSudahMasuk, onClose, onSimpanPelanggan, onCatatPelunasan, onKlaimPoin }) {
  const [nama, setNama] = useState(data.namaPelanggan)
  const [plat, setPlat] = useState(data.platKendaraan)
  const [motor, setMotor] = useState(data.jenisMotor)
  const [hp, setHp] = useState(data.nomorHP || '')
  const [mekanik, setMekanik] = useState(data.namaMekanik || '')
  const [hpKlaim, setHpKlaim] = useState('')
  const [namaKlaim, setNamaKlaim] = useState('')

  const tglTransaksi = ambilTanggalDariTeks(data.tgl)
  const umurHari = tglTransaksi ? Math.floor((new Date().setHours(0, 0, 0, 0) - tglTransaksi) / 86400000) : Infinity
  const tampilKlaim = pemilik && tanpaHP(data.nomorHP) && !poinSudahMasuk
  const bisaKlaim = umurHari <= BATAS_HARI_KLAIM_POIN
  // Belum lunas → yang dibuka biasanya buat pelunasan, jadi Data Pelanggan dilipat.
  // Sudah lunas → yang dibuka biasanya buat ubah data, jadi langsung terbuka.
  const belumLunas = (data.sisaBayar || 0) > 0
  const [bukaPelanggan, setBukaPelanggan] = useState(!belumLunas)
  const [bukaKlaim, setBukaKlaim] = useState(false)

  return (
    <Modal title="✏️ Ubah Transaksi" onClose={onClose}>
      {/* Pelunasan paling sering dipakai → paling atas. Sudah lunas → cukup satu baris status. */}
      {(data.sisaBayar || 0) <= 0 ? (
        <p style={{ color: '#15803d', fontWeight: 700, marginTop: 0 }}>✅ Transaksi ini sudah LUNAS.</p>
      ) : (
        <FormPelunasan data={data} onCatat={onCatatPelunasan} />
      )}

      <JudulLipat buka={bukaPelanggan} onToggle={() => setBukaPelanggan((v) => !v)}>✏️ Data Pelanggan</JudulLipat>
      {bukaPelanggan && (
      <div style={{ paddingTop: 8 }}>
      <div className="field"><label>Nama Pelanggan</label><input value={nama} onChange={(e) => setNama(e.target.value)} /></div>
      <div className="field"><label>Nomor Plat</label><input value={plat} onChange={(e) => setPlat(e.target.value.toUpperCase())} autoCapitalize="characters" autoCorrect="off" spellCheck={false} /></div>
      <div className="field"><label>Jenis Motor</label><input value={motor} onChange={(e) => setMotor(e.target.value.toUpperCase())} autoCapitalize="characters" autoCorrect="off" spellCheck={false} /></div>
      <div className="field">
        <label>Nomor HP</label>
        {/* No. HP = kunci poin pelanggan, jadi cuma pemilik yang boleh ubah */}
        <input value={hp} onChange={(e) => setHp(e.target.value)} disabled={!pemilik} />
        {!pemilik && <p style={{ fontSize: 12, color: '#888', marginTop: 4 }}>ⓘ Nomor HP cuma bisa diubah pemilik.</p>}
      </div>
      <div className="field"><label>Nama Mekanik</label><input value={mekanik} onChange={(e) => setMekanik(e.target.value)} /></div>
      <button
        className="btn btn-block"
        onClick={() => onSimpanPelanggan({ nama_pelanggan: nama, plat_kendaraan: plat, jenis_motor: motor, nomor_hp: hp, nama_mekanik: mekanik })}
      >
        💾 Simpan Data Pelanggan
      </button>
      </div>
      )}

      {tampilKlaim && (
        <>
          <JudulLipat buka={bukaKlaim} onToggle={() => setBukaKlaim((v) => !v)}>🎁 Klaim Poin Susulan</JudulLipat>
          {!bukaKlaim ? null : bisaKlaim ? (
            <>
              <p style={{ fontSize: 12, color: '#888' }}>
                ⓘ Transaksi ini belum punya No. HP, jadi poinnya belum masuk. Isi No. HP pelanggan buat
                masukkan {hitungPoinDidapat(data.totalBayar)} poin dari transaksi ini (maks. {BATAS_HARI_KLAIM_POIN} hari setelah transaksi).
              </p>
              <div className="field">
                <label>Nomor HP Pelanggan</label>
                <input value={hpKlaim} onChange={(e) => setHpKlaim(e.target.value)} placeholder="📱 Nomor HP / WhatsApp" />
              </div>
              {isPelangganUmum(data.namaPelanggan) && (
                <div className="field">
                  <label>Nama Pelanggan (opsional)</label>
                  <input value={namaKlaim} onChange={(e) => setNamaKlaim(kapitalNama(e.target.value))} placeholder="Nama Pelanggan" />
                </div>
              )}
              <button
                className="btn btn-block btn-blue"
                onClick={() => {
                  const h = hpKlaim.trim()
                  if (h.replace(/\D/g, '').length < 8) return
                  onKlaimPoin(h, namaKlaim.trim())
                }}
                disabled={hpKlaim.replace(/\D/g, '').length < 8}
              >
                🎁 Klaim Poin
              </button>
            </>
          ) : (
            <p style={{ fontSize: 12, color: '#888' }}>
              ⓘ Sudah lewat {BATAS_HARI_KLAIM_POIN} hari sejak transaksi — poin susulan nggak bisa diklaim lagi.
            </p>
          )}
        </>
      )}

    </Modal>
  )
}

// Bar tipis di atas menu bawah: total belanja selalu kelihatan + tombol turun ke 💳 Cara Pembayaran.
// Sengaja BUKAN tombol simpan — simpan tetap di bawah setelah cara bayar & uang dibayarkan dicek.
const DAFTAR_KERANJANG = { marginTop: 10, border: '1px solid #e5e7eb', borderRadius: 8, background: 'white' }
const BARIS_KERANJANG = { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderBottom: '1px solid #f0f0f0' }
const TOMBOL_HAPUS_KECIL = { padding: '4px 10px', minHeight: 32, flexShrink: 0 }

function BarBayar({ jumlah, total, onBayar }) {
  return (
    <div
      className="bar-bayar"
      style={{
        position: 'fixed', left: 0, right: 0, zIndex: 14,
        bottom: 'calc(56px + env(safe-area-inset-bottom))',
        background: 'rgba(255,255,255,0.97)', borderTop: '1px solid #e5e7eb', boxShadow: '0 -2px 8px rgba(0,0,0,0.08)',
      }}
    >
      <div style={{ maxWidth: 900, margin: '0 auto', padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}>
          <div style={{ fontSize: 12, color: '#64748b' }}>🛒 {jumlah} item · Total bayar</div>
          <b style={{ fontSize: 17, whiteSpace: 'nowrap' }}>{formatRupiah(total)}</b>
        </div>
        <button type="button" className="btn btn-sm" style={{ flexShrink: 0, background: '#2563eb' }} onClick={onBayar}>
          💳 Bayar ↓
        </button>
      </div>
    </div>
  )
}

// UUID v4 untuk id riwayat yang dibuat aplikasi. crypto.randomUUID cuma ada di https/localhost — HP yang
// membuka server lokal lewat IP (http://192.168…) nggak punya, jadi pakai getRandomValues (selalu ada).
function buatIdAcak() {
  if (typeof crypto.randomUUID === 'function' && window.isSecureContext) return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

// Error karena koneksi (permintaan nggak sampai / jawaban hilang) vs ditolak database (mis. barang
// sudah dihapus, poin nggak cukup). Chrome: "Failed to fetch", Safari/iPhone: "Load failed", Firefox: "NetworkError…".
function gagalKoneksi(err) {
  return /failed to fetch|load failed|networkerror|network request failed/i.test(String(err?.message || err))
}
