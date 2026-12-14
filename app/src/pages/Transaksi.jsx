import { useEffect, useMemo, useState } from 'react'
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
import FilterPeriode from '../components/common/FilterPeriode'

const FORM_KOSONG = {
  namaPelanggan: '',
  nomorHP: '',
  platKendaraan: '',
  jenisMotor: '',
  caraBayar: 'Tunai',
  uangdibayarkan: '0',
}

const CARA_BAYAR = ['Tunai', 'QRIS', 'Transfer', 'Kartu Debit', 'Kartu Kredit']
function ikonCaraBayar(c) {
  return c === 'Tunai' ? '💵' : c === 'QRIS' ? '📱' : c === 'Transfer' ? '🏦' : c === 'Kartu Debit' ? '🏧' : '💳'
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
  const { notify, confirm } = useUI()
  const { profil } = useAuth()

  const [draftAwal] = useState(() => {
    const d = bacaDraft()
    return draftKosong(d) ? null : d
  })
  const [form, setForm] = useState(() => ({ ...FORM_KOSONG, ...(draftAwal?.form || {}) }))
  const [keranjang, setKeranjang] = useState(() => draftAwal?.keranjang || [])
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

  const [cari, setCari] = useState('')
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

  const dpNum = parseInt(form.uangdibayarkan, 10) || 0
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
      const c = (r.caraBayar || '').toUpperCase()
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

  return (
    <div>
      <div className="card">
        <h2>🛒 Input Transaksi Baru</h2>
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

        <h3 style={{ fontSize: 15 }}>👤 Data Pelanggan</h3>
        <div className="field" style={{ position: 'relative' }}>
          <label>Nama Pelanggan</label>
          <input
            value={form.namaPelanggan}
            onChange={(e) => { setForm((f) => ({ ...f, namaPelanggan: kapitalNama(e.target.value) })); setSaranAktif('nama') }}
            onBlur={() => setTimeout(() => setSaranAktif(null), 150)}
            placeholder="Nama Pelanggan"
          />
          {saranAktif === 'nama' && saranList.length > 0 && (
            <SaranBox saranList={saranList} onPilih={pilihPelanggan} />
          )}
          <button
            type="button"
            className="btn btn-sm"
            style={{ marginTop: 6, background: form.namaPelanggan === NAMA_UMUM ? '#2563eb' : '#ddd', color: form.namaPelanggan === NAMA_UMUM ? 'white' : '#333' }}
            onClick={() => setForm((f) => ({ ...f, namaPelanggan: NAMA_UMUM }))}
          >
            🚶 Pelanggan Umum
          </button>
        </div>
        <div className="field">
          <label>Nomor HP</label>
          <input value={form.nomorHP} onChange={(e) => isiDariHP(e.target.value)} placeholder="📱 Nomor HP / WhatsApp" />
          <p style={{ fontSize: 12, color: '#888', marginTop: 4 }}>
            ⓘ Pelanggan buru-buru? Cukup minta Nomor HP-nya — poin tetap tercatat walau nama nggak diisi.
          </p>
        </div>
        <div className="field" style={{ position: 'relative' }}>
          <label>Nomor Plat</label>
          <input
            value={form.platKendaraan}
            onChange={(e) => { setForm((f) => ({ ...f, platKendaraan: e.target.value.toUpperCase() })); setSaranAktif('plat') }}
            onBlur={() => setTimeout(() => setSaranAktif(null), 150)}
            placeholder="Contoh: DK 1234 AB"
          />
          {saranAktif === 'plat' && saranList.length > 0 && (
            <SaranBox saranList={saranList} onPilih={pilihPelanggan} />
          )}
        </div>
        <div className="field">
          <label>Jenis Motor</label>
          <input value={form.jenisMotor} onChange={(e) => setForm((f) => ({ ...f, jenisMotor: e.target.value.toUpperCase() }))} placeholder="Contoh: HONDA BEAT" />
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

        <h3 style={{ fontSize: 15 }}>🔧 Jenis Jasa Service</h3>
        <p style={{ fontSize: 12, color: '#888', marginTop: -8 }}>
          ⓘ Bisa tambah lebih dari satu jasa kalau motor dikerjakan beberapa servis sekaligus.
        </p>
        <div className="row">
          <div style={{ flex: '2 1 160px', position: 'relative' }}>
            <input
              placeholder="🔍 Cari/Ketik Jenis Jasa..."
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
        <button className="btn" type="button" style={{ marginTop: 8 }} onClick={tambahJasaKeKeranjang}>➕ Tambah Jasa</button>

        {keranjangJasa.length > 0 && (
          <div className="table-wrap" style={{ marginTop: 10 }}>
            <table>
              <thead>
                <tr>
                  <th>Nama Jasa</th>
                  <th className="angka">Harga</th>
                  <th className="tengah">Hapus</th>
                </tr>
              </thead>
              <tbody>
                {keranjangJasa.map((j) => (
                  <tr key={j.id}>
                    <td>{j.nama}</td>
                    <td className="angka">{formatRupiah(j.harga)}</td>
                    <td className="tengah">
                      <button className="btn btn-red btn-sm" onClick={() => hapusJasaDariKeranjang(j.id)}>X</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <h3 style={{ fontSize: 15, marginTop: 15 }}>👨‍🔧 Mekanik</h3>
        <p style={{ fontSize: 12, color: '#888', marginTop: -8 }}>
          ⓘ Bisa pilih lebih dari satu kalau dikerjakan bersama. % Bagi Hasil terisi otomatis dari pengaturan Staff (Solo / Bersama), total maksimal {MAX_PERSEN_MEKANIK}%.{!bolehUbahPersenMekanik && ' Angka tidak bisa diubah kasir.'}
        </p>
        <div style={{ position: 'relative' }}>
          <input
            placeholder="🔍 Cari/Pilih Mekanik..."
            value={mekanikCari}
            onChange={(e) => { setMekanikCari(e.target.value); setSaranMekanikAktif(true) }}
            onFocus={() => setSaranMekanikAktif(true)}
            onBlur={() => setTimeout(() => setSaranMekanikAktif(false), 150)}
          />
          {saranMekanikAktif && saranMekanik.length > 0 && <SaranMekanikBox saranMekanik={saranMekanik} onPilih={pilihMekanik} />}
        </div>

        {keranjangMekanik.length > 0 && (
          <div className="table-wrap" style={{ marginTop: 10 }}>
            <table>
              <thead>
                <tr>
                  <th>Nama Mekanik</th>
                  <th className="tengah">% Bagi Hasil</th>
                  <th className="tengah">Hapus</th>
                </tr>
              </thead>
              <tbody>
                {keranjangMekanik.map((m) => (
                  <tr key={m.nama}>
                    <td>👨‍🔧 {m.nama}</td>
                    <td className="tengah">
                      {bolehUbahPersenMekanik ? (
                        <>
                          <input
                            type="number"
                            min="0"
                            max={MAX_PERSEN_MEKANIK}
                            step="0.1"
                            value={m.persen}
                            onChange={(e) => ubahPersenMekanik(m.nama, e.target.value)}
                            style={{ width: 70, textAlign: 'right' }}
                          />%
                        </>
                      ) : (
                        <strong>{m.persen}%</strong>
                      )}
                    </td>
                    <td className="tengah">
                      <button className="btn btn-red btn-sm" onClick={() => hapusMekanikDariKeranjang(m.nama)}>X</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p style={{ marginTop: 6, fontSize: 12, fontWeight: 700, color: melebihiBatasMekanik ? '#c00' : '#888' }}>
              Total: {totalPersenMekanik}% {melebihiBatasMekanik && '⚠️ melebihi batas!'}
            </p>
          </div>
        )}

        <h3 style={{ fontSize: 15, marginTop: 15 }}>📦 Barang</h3>
        {barangCepat.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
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
                    border: '1px solid ' + (diKeranjang ? '#2563eb' : '#d1d5db'), borderRadius: 999, padding: '6px 12px', minHeight: 36,
                    background: habis ? '#f3f4f6' : diKeranjang ? '#dbeafe' : 'white', color: habis ? '#aaa' : '#1e293b',
                    fontSize: 13, cursor: habis ? 'not-allowed' : 'pointer', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}
                >
                  {habis ? '❌' : '＋'} {b.nama}{diKeranjang ? ` (${diKeranjang})` : ''}
                </button>
              )
            })}
          </div>
        )}
        <div style={{ position: 'relative' }}>
          <input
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

        <div style={{ marginTop: 12, padding: 10, background: '#f9f9f9', borderRadius: 6 }}>
          <p><strong>Total Barang:</strong> {formatRupiah(totalBrgCart)}</p>
          <p><strong>Biaya Jasa:</strong> {formatRupiah(totalJasaCart)}</p>
          {diskonPoin > 0 && (
            <p className="merah"><strong>Diskon Poin ({poinDigunakanEfektif} poin):</strong> −{formatRupiah(diskonPoin)}</p>
          )}
          <hr />
          <p style={{ fontWeight: 700, fontSize: 16 }}>TOTAL BAYAR: {formatRupiah(totalBayarBersih)}</p>
          {poinAkanDidapat > 0 && (
            <p style={{ fontSize: 12, color: '#888' }}>
              🎁 Poin yang akan didapat dari transaksi ini: {poinAkanDidapat}
              {sisaCart > 0 && ' (baru dikreditkan setelah lunas)'}
            </p>
          )}
        </div>

        <div style={{ marginTop: 12, padding: 10, background: '#f0f8ff', borderRadius: 6 }}>
          <h3 style={{ fontSize: 15 }}>💳 Cara Pembayaran</h3>
          <div className="row">
            {CARA_BAYAR.map((c) => (
              <label key={c} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="radio" name="caraBayar" checked={form.caraBayar === c} onChange={() => setForm((f) => ({ ...f, caraBayar: c }))} style={{ width: 'auto', minHeight: 'auto' }} />
                {ikonCaraBayar(c)} {c}
              </label>
            ))}
          </div>
          <div className="field" style={{ marginTop: 10 }}>
            <label>💰 DP / Uang Dibayarkan</label>
            <input type="number" min="0" value={form.uangdibayarkan} onChange={(e) => setForm((f) => ({ ...f, uangdibayarkan: e.target.value }))} />
            <p style={{ marginTop: 6 }}>Sisa Bayar: <strong>{formatRupiah(sisaCart)}</strong></p>
          </div>
          <div className="field" style={{ marginTop: 10 }}>
            <label>🎁 Gunakan Poin</label>
            <input
              type="number"
              min="0"
              value={poinDigunakan}
              onChange={(e) => setPoinDigunakan(e.target.value)}
              placeholder={`Min. ${MIN_POIN_PAKAI} poin`}
              disabled={saldoPoin < MIN_POIN_PAKAI}
            />
            <p style={{ marginTop: 6, fontSize: 12, color: '#888' }}>
              {form.nomorHP.trim()
                ? `Saldo poin pelanggan ini: ${saldoPoin} (min. ${MIN_POIN_PAKAI} buat dipakai, 1 poin = ${formatRupiah(NILAI_RUPIAH_PER_POIN)})`
                : 'Isi Nomor HP dulu buat cek saldo poin pelanggan.'}
            </p>
          </div>
          <div className="row">
            <button className="btn" onClick={selesaikanTransaksi} disabled={saving}>{saving ? 'Menyimpan…' : '✅ Selesai & Simpan'}</button>
            <button className="btn btn-orange" onClick={resetSemua}>🗑️ Kosongkan</button>
          </div>
        </div>
      </div>

      <div className="card">
        <h2>📝 Riwayat Penjualan</h2>
        <div style={{ marginBottom: 12, padding: 10, background: '#f0f7ff', borderRadius: 6 }}>
          <div style={{ position: 'relative' }}>
            <input
              placeholder="🔍 Ketik Nama / Plat / Nomor HP..."
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              style={{ paddingRight: 36 }}
              autoComplete="off"
            />
            {cari && (
              <button
                type="button"
                aria-label="Hapus pencarian"
                onClick={() => setCari('')}
                style={{
                  position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
                  width: 26, height: 26, minHeight: 0, padding: 0, border: 'none', borderRadius: '50%',
                  background: '#e5e7eb', color: '#555', fontSize: 13, lineHeight: '26px', cursor: 'pointer',
                }}
              >
                ✕
              </button>
            )}
          </div>
          {/* Selama mencari, filter tanggal nggak dipakai (cari di semua periode) → diredupkan */}
          <div style={cari.trim() ? { opacity: 0.35, pointerEvents: 'none' } : undefined} aria-disabled={!!cari.trim()}>
            <FilterPeriode dari={filterDari} sampai={filterSampai} onChange={(d, s) => { setFilterDari(d); setFilterSampai(s) }} />
          </div>
          {cari.trim() ? (
            <p style={{ fontSize: 12, color: '#1d4ed8', marginTop: 6, marginBottom: 0, fontWeight: 600 }}>
              🔍 Mencari di semua periode — hapus kata kunci untuk kembali ke filter tanggal.
            </p>
          ) : (
            <p style={{ fontSize: 12, color: '#888', marginTop: 6, marginBottom: 0 }}>
              ⓘ Bawaannya menampilkan transaksi bulan ini. Pilih tombol periode atau ubah tanggal untuk lihat periode lain. Kalau mengetik di kolom cari, yang dicari semua periode.
            </p>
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

        <div style={{ marginTop: 12, padding: 12, background: '#e8f5e9', borderRadius: 6, fontWeight: 700, lineHeight: 1.8 }}>
          <div>📊 Jumlah Transaksi: {ringkasan.jumlah}</div>
          <div>💰 Total Semua Bayar: {formatRupiah(ringkasan.total)}</div>
          <div style={{ color: '#2e7d32' }}>
            💵 Tunai: {formatRupiah(ringkasan.tunai)} &nbsp;|&nbsp; 📱 QRIS: {formatRupiah(ringkasan.qris)} &nbsp;|&nbsp; 🏦 Transfer: {formatRupiah(ringkasan.transfer)}
            <br />
            🏧 Kartu Debit: {formatRupiah(ringkasan.kartuDebit)} &nbsp;|&nbsp; 💳 Kartu Kredit: {formatRupiah(ringkasan.kartuKredit)}
          </div>
        </div>
      </div>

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
        <EditRiwayatModal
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
            const uangBaru = (editRiwayat.uangdibayarkan || 0) + nominal
            const sisaSebelum = editRiwayat.sisaBayar || 0
            const sisaBaru = Math.max(0, sisaSebelum - nominal)
            try {
              await ubahRiwayat(editRiwayat.id, { uangdibayarkan: uangBaru, sisa_bayar: sisaBaru, cara_bayar: caraBayar })
              // Poin baru dikreditkan pas transaksi ini LUNAS buat pertama kalinya (belum lunas → lunas).
              if (sisaSebelum > 0 && sisaBaru <= 0) {
                await earnPoinSaatLunas({
                  nomorHP: editRiwayat.nomorHP,
                  nama: editRiwayat.namaPelanggan,
                  tanggalISO: hariIniISO(),
                  riwayatId: editRiwayat.id,
                  totalBayarSetelahDiskon: editRiwayat.totalBayar,
                })
              }
              notify(`✅ Pembayaran dicatat!\nDibayar: ${formatRupiah(nominal)} (${caraBayar})\nSisa sekarang: ${formatRupiah(sisaBaru)}`)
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

function SaranBox({ saranList, onPilih }) {
  return (
    <div style={{ position: 'absolute', zIndex: 5, background: 'white', border: '1px solid #ddd', borderRadius: 8, width: '100%', marginTop: 4, boxShadow: '0 4px 10px rgba(0,0,0,0.1)' }}>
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
          <span className="badge" style={{ background: lunas ? '#dcfce7' : '#fee2e2', color: lunas ? '#15803d' : '#b91c1c', fontWeight: 700, whiteSpace: 'nowrap', marginTop: 2, display: 'inline-block' }}>
            {lunas ? '✅ Lunas' : `⚠️ Sisa ${formatRupiah(r.sisaBayar)}`}
          </span>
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
    <div style={{ position: 'absolute', zIndex: 5, background: 'white', border: '1px solid #ddd', borderRadius: 8, width: '100%', marginTop: 4, boxShadow: '0 4px 10px rgba(0,0,0,0.1)', maxHeight: 260, overflowY: 'auto' }}>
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
    <div style={{ position: 'absolute', zIndex: 5, background: 'white', border: '1px solid #ddd', borderRadius: 8, width: '100%', marginTop: 4, boxShadow: '0 4px 10px rgba(0,0,0,0.1)', maxHeight: 260, overflowY: 'auto' }}>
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
    <div style={{ position: 'absolute', zIndex: 5, background: 'white', border: '1px solid #ddd', borderRadius: 8, width: '100%', marginTop: 4, boxShadow: '0 4px 10px rgba(0,0,0,0.1)', maxHeight: 260, overflowY: 'auto' }}>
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

function EditRiwayatModal({ data, pemilik, poinSudahMasuk, onClose, onSimpanPelanggan, onCatatPelunasan, onKlaimPoin }) {
  const [nama, setNama] = useState(data.namaPelanggan)
  const [plat, setPlat] = useState(data.platKendaraan)
  const [motor, setMotor] = useState(data.jenisMotor)
  const [hp, setHp] = useState(data.nomorHP || '')
  const [mekanik, setMekanik] = useState(data.namaMekanik || '')
  const [nominal, setNominal] = useState(data.sisaBayar || 0)
  // Cara bayar cuma bisa diganti selama transaksi BELUM LUNAS (dicatat bareng pelunasan) — yang sudah
  // lunas dikunci, supaya cara bayar transaksi lama nggak bisa diubah diam-diam (mis. Tunai → QRIS).
  const [caraBayar, setCaraBayar] = useState(data.caraBayar || 'Tunai')
  const [hpKlaim, setHpKlaim] = useState('')
  const [namaKlaim, setNamaKlaim] = useState('')

  const tglTransaksi = ambilTanggalDariTeks(data.tgl)
  const umurHari = tglTransaksi ? Math.floor((new Date().setHours(0, 0, 0, 0) - tglTransaksi) / 86400000) : Infinity
  const tampilKlaim = pemilik && tanpaHP(data.nomorHP) && !poinSudahMasuk
  const bisaKlaim = umurHari <= BATAS_HARI_KLAIM_POIN

  return (
    <Modal title="✏️ Ubah Transaksi" onClose={onClose}>
      <h4>Data Pelanggan</h4>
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

      {tampilKlaim && (
        <>
          <hr style={{ margin: '18px 0' }} />
          <h4>🎁 Klaim Poin Susulan</h4>
          {bisaKlaim ? (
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

      <hr style={{ margin: '18px 0' }} />

      <h4>Catat Pelunasan</h4>
      {(data.sisaBayar || 0) <= 0 ? (
        <p style={{ color: 'green' }}>✅ Transaksi ini sudah LUNAS.</p>
      ) : (
        <>
          <p>Sisa bayar saat ini: <strong>{formatRupiah(data.sisaBayar)}</strong></p>
          <div className="field">
            <label>Uang Pelunasan</label>
            <input type="number" min="0" value={nominal} onChange={(e) => setNominal(e.target.value)} />
          </div>
          <div className="field">
            <label>💳 Cara Pembayaran</label>
            <div className="row">
              {CARA_BAYAR.map((c) => (
                <label key={c} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="radio" name="caraBayarPelunasan" checked={caraBayar === c} onChange={() => setCaraBayar(c)} style={{ width: 'auto', minHeight: 'auto' }} />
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
            onClick={() => {
              const n = parseInt(nominal, 10) || 0
              if (n <= 0) return
              onCatatPelunasan(n, caraBayar)
            }}
          >
            💰 Catat Pelunasan
          </button>
        </>
      )}
    </Modal>
  )
}
