// Memantau "sesi simpan": dimulai waktu ada permintaan TULIS ke Supabase (simpan / ubah / hapus / rpc),
// lalu ikut menunggu permintaan BACA yang menyusul (mis. daftar riwayat dimuat ulang sesudah simpan —
// justru bagian ini yang lama di Wi-Fi lambat). Sesi selesai kalau tulis & baca sudah habis semua.
// Baca saja (tanpa tulis) nggak memulai sesi — itu muat ulang di belakang layar, sudah ada "Memuat…".
// Login/token (/auth/v1/) & realtime nggak dihitung sama sekali.
// Dipakai IndikatorSimpan (bar "⏳ Menyimpan…" + cegah ketuk dua kali).

let tulis = 0
let baca = 0
let tahan = 0 // mulaiSesiSimpan() — proses yang baca dulu sebelum tulis (mis. hapus riwayat → cek poin)
let sesi = false
let timerSelesai = null
const pendengar = new Set()
// Sesudah semua permintaan habis, tunggu sebentar: langkah berikutnya (muat ulang / tulis lanjutan)
// biasanya langsung menyusul — jangan sampai sesi dianggap selesai di sela-selanya.
const JEDA_SELESAI = 400

export function sesiSimpanAktif() {
  return sesi
}

export function dengarkanTulis(fn) {
  pendengar.add(fn)
  return () => pendengar.delete(fn)
}

function kabari() {
  pendengar.forEach((fn) => fn())
}

function perbarui() {
  if (tulis > 0 || tahan > 0) {
    clearTimeout(timerSelesai)
    timerSelesai = null
    if (!sesi) {
      sesi = true
      kabari()
    }
    return
  }
  if (!sesi) return
  if (baca > 0) {
    // masih memuat ulang data sesudah simpan → sesi lanjut
    clearTimeout(timerSelesai)
    timerSelesai = null
    return
  }
  if (timerSelesai) return
  timerSelesai = setTimeout(() => {
    timerSelesai = null
    if (tulis === 0 && tahan === 0 && baca === 0) {
      sesi = false
      kabari()
    }
  }, JEDA_SELESAI)
}

// Untuk proses yang BACA dulu sebelum tulis (bar sudah harus jalan sejak awal). Panggil sesudah
// dialog konfirmasi (penghalang ketukan bakal menutupi dialog). Kembalikan fungsi "selesai".
export function mulaiSesiSimpan() {
  tahan++
  perbarui()
  let sudah = false
  return () => {
    if (sudah) return
    sudah = true
    tahan--
    perbarui()
  }
}

function jenisPermintaan(input, init) {
  const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
  if (url.includes('/auth/v1/') || url.includes('/realtime/v1/')) return null
  const metode = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase()
  return metode === 'GET' || metode === 'HEAD' ? 'baca' : 'tulis'
}

// fetch pengganti untuk createClient — sama persis dengan fetch biasa, cuma ikut menghitung.
// Sengaja TANPA batas waktu: di Wi-Fi lambat, data bisa saja sudah tersimpan walau jawabannya telat —
// kalau dipaksa "gagal", orang menyimpan ulang → dobel.
export async function fetchDipantau(input, init) {
  const jenis = jenisPermintaan(input, init)
  if (!jenis) return fetch(input, init)
  if (jenis === 'tulis') tulis++
  else baca++
  perbarui()
  try {
    return await fetch(input, init)
  } finally {
    if (jenis === 'tulis') tulis--
    else baca--
    perbarui()
  }
}
