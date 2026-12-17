import { useEffect, useMemo, useRef, useState } from 'react'
import { useBarangQuery, useBarangMutations } from '../hooks/useBarang'
import { useJasaQuery } from '../hooks/useJasa'
import { useRiwayatQuery, useRiwayatMutations } from '../hooks/useRiwayat'
import { useStaffQuery } from '../hooks/useStaff'
import { usePoinLedgerQuery, usePoinMutations, hitungSaldoPoin, hitungPoinDidapat, NILAI_RUPIAH_PER_POIN, MIN_POIN_PAKAI } from '../hooks/usePoin'
import { useUI } from '../contexts/UIContext'
import { useAuth } from '../contexts/AuthContext'
import { formatRupiah, kapitalNama, kapitalKode, waktuSekarang } from '../lib/format'
import { cetakNota } from '../lib/cetakNota'
import { linkWhatsApp, teksNotaWA } from '../lib/whatsapp'
import Modal from '../components/common/Modal'
import AksiPemilik from '../components/common/AksiPemilik'
import FilterPeriode, { labelPeriode } from '../components/common/FilterPeriode'
import BarTab from '../components/common/BarTab'
import { CARA_BAYAR, ikonCaraBayar, FormPelunasan, useCatatPelunasan, pesanPelunasan } from '../components/common/Pelunasan'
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

export default function TransaksiPage() {
  const { data: barang = [] } = useBarangQuery(true)
  const { data: jasaList = [] } = useJasaQuery(true)
  const { data: riwayat = [], isLoading } = useRiwayatQuery(true)
  const { data: staffList = [] } = useStaffQuery(true)
  const { data: poinLedger = [] } = usePoinLedgerQuery(true)
  const { jualBarang } = useBarangMutations()
  const { tambahRiwayat, hapusRiwayat, ubahRiwayat } = useRiwayatMutations()
  const { prosesPoin, earnPoinSaatLunas, batalkanPoinUntukRiwayat } = usePoinMutations()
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
  const [saranAktif, setSaranAktif] = useState(null) // 'nama' | 'plat' | null
  const [saranBarangAktif, setSaranBarangAktif] = useState(false)
  const [saranJasaAktif, setSaranJasaAktif] = useState(false)
  const [saranMekanikAktif, setSaranMekanikAktif] = useState(false)
  const [saving, setSaving] = useState(false)
  const [baruDisimpan, setBaruDisimpan] = useState(null) // transaksi yang barusan disimpan → tombol cetak / WA nota

  // Halaman dipecah 2 tab: input transaksi baru & riwayat. Tiap masuk Transaksi mulai dari Input.
  const [tabTransaksi, setTabTransaksi] = useState('input') // 'input' | 'riwayat'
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
  const [filterDari, setFilterDari] = useState(awalBulanIniISO())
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
        if (!ada) daftar.push({ nama: r.namaPelanggan, plat: r.platKendaraan, motor: r.jenisMotor, nomorHP: r.nomorHP, kunjunganTerakhir: r.tgl })
      }
    })
    return daftar
  }, [riwayat])

  const riwayatPelangganAktif = useMemo(() => {
    const nama = form.namaPelanggan.trim()
    const plat = form.platKendaraan.trim().toUpperCase()
    if (!nama || !plat || isPelangganUmum(nama)) return []
    return riwayat.filter((r) => r.namaPelanggan === nama && r.platKendaraan === plat).slice(0, 3)
  }, [riwayat, form.namaPelanggan, form.platKendaraan])

  const saranList = useMemo(() => {
    if (!saranAktif) return []
    const kata = (saranAktif === 'nama' ? form.namaPelanggan : form.platKendaraan).trim().toUpperCase()
    if (kata.length < 2) return []
    return daftarPelanggan.filter((p) => (saranAktif === 'nama' ? p.nama : p.plat).toUpperCase().includes(kata))
  }, [saranAktif, form.namaPelanggan, form.platKendaraan, daftarPelanggan])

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

  function pilihPelanggan(p) {
    setForm((f) => ({
      ...f,
      namaPelanggan: p.nama,
      platKendaraan: p.plat,
      jenisMotor: p.motor,
      nomorHP: p.nomorHP && p.nomorHP !== '-' ? p.nomorHP : f.nomorHP,
    }))
    setSaranAktif(null)
  }

  function isiDariHP(hp) {
    setForm((f) => ({ ...f, nomorHP: hp }))
    const kata = hp.trim().replace(/\D/g, '')
    if (kata.length < 4) return
    const ditemukan = riwayat.find((r) => (r.nomorHP || '').replace(/\D/g, '').includes(kata))
    if (ditemukan) {
      setForm((f) => ({
        ...f,
        nomorHP: hp,
        namaPelanggan: f.namaPelanggan.trim() ? f.namaPelanggan : ditemukan.namaPelanggan,
        platKendaraan: f.platKendaraan.trim() ? f.platKendaraan : ditemukan.platKendaraan,
        jenisMotor: f.jenisMotor.trim() ? f.jenisMotor : ditemukan.jenisMotor,
      }))
    }
  }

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
    // Uang dibayarkan kurang → tanya dulu, biar nggak kesimpan "Belum Lunas" gara-gara lupa isi
    if (sisaCart > 0) {
      const ok = await confirm(
        `⚠️ Uang dibayarkan ${formatRupiah(dpNum)} — masih kurang ${formatRupiah(sisaCart)}.\n\n` +
          'Simpan sebagai BELUM LUNAS?\n(Kalau sudah dibayar penuh: tekan Batal, lalu ✅ Lunas.)',
      )
      if (!ok) return
    }

    setSaving(true)
    try {
      for (const item of keranjang) {
        await jualBarang(item.kode, item.jumlah)
      }

      const totalModal = keranjang.reduce((s, i) => s + i.hargaPokok * i.jumlah, 0)
      const totalLabaBrg = keranjang.reduce((s, i) => s + i.laba, 0)
      const nomorHPBersih = form.nomorHP.trim() || '-'

      const hasilRiwayat = await tambahRiwayat({
        tgl: waktuSekarang(),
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
      })

      await prosesPoin({
        nomorHP: nomorHPBersih,
        nama: form.namaPelanggan.trim() || '-',
        tanggalISO: hariIniISO(),
        riwayatId: hasilRiwayat.id,
        poinDigunakan: poinDigunakanNum,
        totalBayarSetelahDiskon: totalBayarBersih,
        sudahLunas: sisaCart <= 0,
      })

      const infoPoin =
        nomorHPBersih === '-'
          ? ''
          : `\n\n🎁 Poin digunakan: ${poinDigunakanNum}\n🎁 Poin didapat: ${poinAkanDidapat}${sisaCart > 0 ? ' (setelah lunas)' : ''}`
      setBaruDisimpan(hasilRiwayat)
      notify(`✅ SELESAI!\nTotal Bayar: ${formatRupiah(totalBayarBersih)}\nDibayar: ${formatRupiah(dpNum)}\nSisa: ${formatRupiah(sisaCart)}${infoPoin}`)
      resetSemua()
    } catch (err) {
      notify('❌ Gagal menyimpan transaksi ke cloud: ' + err.message, 'error')
    } finally {
      setSaving(false)
    }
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
    if (!kata && (filterDari || filterSampai)) {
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
  }, [riwayat, cari, filterDari, filterSampai])

  // Ringkasan mengikuti persis baris yang tampil di tabel (hasil filter tanggal & pencarian).
  const ringkasan = useMemo(() => {
    let total = 0, tunai = 0, qris = 0, transfer = 0, kartuDebit = 0, kartuKredit = 0
    dataTampil.forEach((r) => {
      const n = r.totalBayar || 0
      total += n
      const c = (r.caraBayar || 'Tunai').toUpperCase() // kosong = Tunai (sama seperti yang ditampilkan di kartu)
      if (c.includes('TUNAI')) tunai += n
      else if (c.includes('QRIS')) qris += n
      else if (c.includes('TRANSFER')) transfer += n
      else if (c.includes('KREDIT')) kartuKredit += n
      else if (c.includes('DEBIT')) kartuDebit += n
    })
    return { jumlah: dataTampil.length, total, tunai, qris, transfer, kartuDebit, kartuKredit }
  }, [dataTampil])

  async function hapus(r) {
    const items = r.items || []
    const ok = await confirm(
      items.length > 0
        ? '⚠️ Hapus riwayat ini?\nStok barang di transaksi ini akan dikembalikan & angka Terjual dikurangi.'
        : '⚠️ Hapus riwayat ini?',
    )
    if (!ok) return
    try {
      await batalkanPoinUntukRiwayat(r.id)
      await hapusRiwayat(r.id)
    } catch (err) {
      notify('❌ Gagal menghapus di cloud: ' + err.message, 'error')
      return
    }

    // Kembalikan stok SETELAH riwayat terhapus — kalau urutannya dibalik dan hapusnya gagal,
    // stok sudah terlanjur bertambah dan menghapus ulang bakal menambah stok dua kali.
    const gagal = []
    for (const item of items) {
      try {
        await jualBarang(item.kode, -item.jumlah)
      } catch (err) {
        gagal.push(`${item.nama} (${err.message})`)
      }
    }
    if (gagal.length > 0) {
      notify(`⚠️ Riwayat terhapus, tapi stok ini GAGAL dikembalikan — cek manual di Katalog:\n- ${gagal.join('\n- ')}`, 'error')
    } else if (items.length > 0) {
      notify(`✅ Riwayat dihapus & stok dikembalikan:\n${items.map((i) => `- ${i.nama} +${i.jumlah} ${i.satuan || ''}`).join('\n')}`)
    }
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
          const wa = linkWhatsApp(baruDisimpan.nomorHP, teksNotaWA(baruDisimpan, saldo))
          return (
            <div style={{ margin: '0 0 12px', padding: '8px 10px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, fontSize: 13, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ flex: '1 1 180px' }}>
                ✅ Tersimpan: <b>{isPelangganUmum(baruDisimpan.namaPelanggan) ? 'Umum' : baruDisimpan.namaPelanggan}</b> · {formatRupiah(baruDisimpan.totalBayar || 0)}
              </span>
              <button type="button" className="btn btn-blue btn-sm" onClick={() => cetakNota(baruDisimpan, saldo, profil?.nama)}>🖨️ Cetak</button>
              {wa && (
                <a className="btn btn-sm" href={wa} target="_blank" rel="noreferrer" style={{ background: '#25d366', textDecoration: 'none' }}>
                  💬 Nota WA
                </a>
              )}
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

        <h3 style={{ fontSize: 15, marginTop: 0 }}>👤 Data Pelanggan</h3>
        <div className="field" style={{ position: 'relative' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <label style={{ margin: 0 }}>Nama Pelanggan</label>
            <button
              type="button"
              className="btn btn-sm"
              style={{
                padding: '2px 10px', minHeight: 28, fontSize: 12, borderRadius: 999,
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
          {saranAktif === 'nama' && saranList.length > 0 && (
            <SaranBox saranList={saranList} onPilih={pilihPelanggan} />
          )}
        </div>
        <div className="field">
          <label>Nomor HP</label>
          {/* Pelanggan buru-buru? Cukup Nomor HP — poin tetap tercatat walau nama kosong */}
          <InputHapus value={form.nomorHP} onChange={(e) => isiDariHP(e.target.value)} placeholder="📱 Nomor HP / WhatsApp" inputMode="tel" />
        </div>
        {/* Plat & motor pendek → sebaris */}
        <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="field" style={{ position: 'relative', flex: '1 1 130px' }}>
          <label>Nomor Plat</label>
          <InputHapus
            value={form.platKendaraan}
            onChange={(e) => { setForm((f) => ({ ...f, platKendaraan: e.target.value.toUpperCase() })); setSaranAktif('plat') }}
            onBlur={() => setTimeout(() => setSaranAktif(null), 150)}
            placeholder="DK 1234 AB"
          />
          {saranAktif === 'plat' && saranList.length > 0 && (
            <SaranBox saranList={saranList} onPilih={pilihPelanggan} />
          )}
        </div>
        <div className="field" style={{ flex: '1 1 130px' }}>
          <label>Jenis Motor</label>
          <InputHapus value={form.jenisMotor} onChange={(e) => setForm((f) => ({ ...f, jenisMotor: e.target.value.toUpperCase() }))} placeholder="HONDA BEAT" />
        </div>
        </div>

        {riwayatPelangganAktif.length > 0 && (
          <div style={{ margin: '0 0 12px', padding: 10, background: '#fff8e1', borderRadius: 6, fontSize: 12 }}>
            <strong>🕐 Riwayat Kunjungan Terakhir Pelanggan Ini:</strong>
            {form.nomorHP.trim() && (
              <div style={{ marginTop: 4, fontWeight: 700 }}>🎁 Saldo Poin: {saldoPoin}</div>
            )}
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
              onClick={resetSemua}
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
          <div style={cari.trim() ? { opacity: 0.35, pointerEvents: 'none' } : undefined} aria-disabled={!!cari.trim()}>
            <FilterPeriode dari={filterDari} sampai={filterSampai} onChange={(d, s) => { setFilterDari(d); setFilterSampai(s) }} />
          </div>
          {/* Satu baris ringkasan: periode/hasil cari + jumlah + total. Rincian per cara bayar dilipat. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 13, flexWrap: 'wrap' }}>
            <span style={{ flex: 1, minWidth: 0, color: cari.trim() ? '#1d4ed8' : '#334155', fontWeight: 600 }}>
              {cari.trim() ? '🔍 Semua periode' : `📅 ${labelPeriode(filterDari, filterSampai)}`}
              {' · '}{ringkasan.jumlah} transaksi · <b style={{ whiteSpace: 'nowrap' }}>{formatRupiah(ringkasan.total)}</b>
            </span>
            {ringkasan.jumlah > 0 && (
              <button
                type="button"
                onClick={() => setBukaRincian((v) => !v)}
                style={{ border: 'none', background: 'none', padding: '4px 0', minHeight: 0, color: '#2563eb', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
              >
                Rincian {bukaRincian ? '▲' : '▾'}
              </button>
            )}
          </div>
          {bukaRincian && ringkasan.jumlah > 0 && (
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

        <div className="table-scroll">
          {isLoading && <p style={{ padding: 12, margin: 0, color: '#888', textAlign: 'center' }}>Memuat...</p>}
          {!isLoading && dataTampil.length === 0 && (
            <p style={{ padding: 12, margin: 0, color: '#888', textAlign: 'center' }}>
              {cari.trim() ? '🔍 Tidak ada transaksi yang cocok (semua periode)' : '📭 Belum ada transaksi'}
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
              linkWA={linkWhatsApp(r.nomorHP, teksNotaWA(r, r.id === riwayat[0]?.id ? hitungSaldoPoin(poinLedger, r.nomorHP, hariIniISO()) : undefined))}
            />
          ))}
        </div>

      </div>
      )}

      {detailRiwayat && (
        <Modal title="📋 Detail Transaksi" onClose={() => setDetailId(null)}>
          {detailRiwayat.noTransaksi && <p>🧾 No. Transaksi: <strong>{detailRiwayat.noTransaksi}</strong></p>}
          <p>📅 Tanggal: {detailRiwayat.tgl}</p>
          <p>👤 Pelanggan: {detailRiwayat.namaPelanggan}</p>
          <p>🚗 Plat/Motor: {detailRiwayat.platKendaraan} / {detailRiwayat.jenisMotor}</p>
          <p>📱 HP: {detailRiwayat.nomorHP || '-'}</p>
          <p>🔧 Mekanik: {detailRiwayat.namaMekanik || '-'}</p>
          <p>💳 Cara Bayar: {detailRiwayat.caraBayar || 'Tunai'}</p>
          <p>💰 Total Bayar: {formatRupiah(detailRiwayat.totalBayar || 0)}</p>
          {(detailRiwayat.uangdibayarkan || 0) > 0 && (
            <>
              <p>💰 Dibayarkan: {formatRupiah(detailRiwayat.uangdibayarkan)}</p>
              <p>📉 Sisa Bayar: {formatRupiah(detailRiwayat.sisaBayar || 0)}</p>
            </>
          )}
          {((detailRiwayat.poinDidapat || 0) > 0 || (detailRiwayat.poinDigunakan || 0) > 0) && (
            <p>
              🎁 Poin: {(detailRiwayat.poinDigunakan || 0) > 0 && <>dipakai {detailRiwayat.poinDigunakan}, </>}
              didapat +{detailRiwayat.poinDidapat || 0}
            </p>
          )}
          {detailRiwayat.biayaJasa > 0 && (
            <>
              <p style={{ marginTop: 8 }}><strong>🔧 Jasa:</strong></p>
              {(detailRiwayat.jasaItems || []).length > 0 ? (
                detailRiwayat.jasaItems.map((j, i) => (
                  <div key={i}>- {j.nama} = {formatRupiah(j.harga)}</div>
                ))
              ) : (
                <div>- {detailRiwayat.namaJasa || '-'} = {formatRupiah(detailRiwayat.biayaJasa)}</div>
              )}
            </>
          )}
          {(detailRiwayat.items || []).length > 0 && (
            <>
              <p style={{ marginTop: 8 }}><strong>📦 Barang:</strong></p>
              {detailRiwayat.items.map((x, i) => (
                <div key={i}>- {x.nama} × {x.jumlah} = {formatRupiah(x.subtotal)}</div>
              ))}
            </>
          )}
        </Modal>
      )}

      {editRiwayat && (
        <EditRiwayatModal key={editRiwayat.id}
          data={editRiwayat}
          pemilik={profil?.peran === 'pemilik'}
          poinSudahMasuk={poinLedger.some((l) => l.riwayatId === editRiwayat.id && l.jenis === 'earn')}
          onClose={() => setEditId(null)}
          onKlaimPoin={async (hpBaru, namaBaru) => {
            const lunas = (editRiwayat.sisaBayar || 0) <= 0
            const kolom = { nomor_hp: hpBaru }
            if (namaBaru && isPelangganUmum(editRiwayat.namaPelanggan)) kolom.nama_pelanggan = namaBaru
            try {
              await ubahRiwayat(editRiwayat.id, kolom)
              // Belum lunas → cukup pasang No. HP; poinnya nanti masuk sendiri pas pelunasan.
              if (lunas) {
                // Masa berlaku dihitung dari tanggal transaksi, bukan hari klaim.
                const tgl = ambilTanggalDariTeks(editRiwayat.tgl) || new Date()
                await earnPoinSaatLunas({
                  nomorHP: hpBaru,
                  nama: kolom.nama_pelanggan || editRiwayat.namaPelanggan,
                  tanggalISO: tanggalISO(tgl),
                  riwayatId: editRiwayat.id,
                  totalBayarSetelahDiskon: editRiwayat.totalBayar,
                })
              }
              const poin = hitungPoinDidapat(editRiwayat.totalBayar)
              notify(
                lunas
                  ? `✅ Poin susulan masuk!\n📱 ${hpBaru}\n🎁 +${poin} poin`
                  : `✅ No. HP dipasang: ${hpBaru}\n🎁 ${poin} poin akan masuk setelah transaksi ini lunas.`,
              )
              setEditId(null)
            } catch (err) {
              notify('❌ Gagal menyimpan ke cloud: ' + err.message, 'error')
            }
          }}
          onSimpanPelanggan={async (kolom) => {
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
function KartuRiwayat({ r, onDetail, onUbah, onCetak, onHapus, linkWA }) {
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
        {linkWA && (
          <a className="btn btn-sm" href={linkWA} target="_blank" rel="noreferrer" style={{ ...tombol, background: '#25d366', textDecoration: 'none' }} title="Kirim nota lewat WhatsApp">
            💬
          </a>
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
      <div className="field"><label>Nomor Plat</label><input value={plat} onChange={(e) => setPlat(e.target.value)} /></div>
      <div className="field"><label>Jenis Motor</label><input value={motor} onChange={(e) => setMotor(e.target.value)} /></div>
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
