import { SHOP } from './shopInfo'
import { waktuSekarang } from './format'
import { isiNota } from './isiNota'

// 📄 Nota PDF — isinya sama persis dengan nota cetak (isiNota.js), lalu dibagikan lewat menu "Bagikan"
// HP (pilih WhatsApp → pilih pelanggan). WhatsApp nggak mengizinkan file dikirim langsung ke nomor
// tertentu, jadi pelanggannya dipilih sendiri di WhatsApp.
// Teks digambar sebagai teks (bukan foto layar) → tajam & file kecil (puluhan KB).
// jsPDF cuma dimuat waktu dibutuhkan (lihat siapkanNotaPDF) biar app nggak tambah berat.

const LEBAR = 80 // mm — lebar nota, enak dibaca di layar HP
const TEPI = 5
const ISI = LEBAR - TEPI * 2
const UKURAN = 9 // pt
const BARIS = 4.3 // mm per baris teks
const MENJOROK = 3

let logoJanji = null
// Logo asli besar (3000+ px) → dikecilkan dulu ke JPEG kecil biar PDF-nya ringan.
function muatLogo() {
  if (!logoJanji) {
    logoJanji = new Promise((selesai) => {
      const img = new Image()
      img.onload = () => {
        const w = 480
        const h = Math.round((img.naturalHeight / img.naturalWidth) * w)
        const c = document.createElement('canvas')
        c.width = w
        c.height = h
        const ctx = c.getContext('2d')
        ctx.fillStyle = 'white'
        ctx.fillRect(0, 0, w, h)
        ctx.drawImage(img, 0, 0, w, h)
        selesai({ data: c.toDataURL('image/jpeg', 0.85), rasio: h / w })
      }
      img.onerror = () => selesai(null) // logo gagal dimuat → nota tetap jadi, tanpa logo
      img.src = SHOP.logo
    })
  }
  return logoJanji
}

// Panggil lebih awal (mis. waktu halaman Transaksi dibuka) → waktu tombol ditekan, PDF langsung jadi.
// Penting: menu "Bagikan" harus muncul cepat setelah ketukan, kalau kelamaan browser menolaknya.
export function siapkanNotaPDF() {
  import('jspdf').catch(() => {})
  muatLogo()
}

// Gambar seluruh nota. gambar=false → cuma hitung tinggi (buat ukuran halaman).
function tataLetak(doc, baris, logo, namaPencetak, gambar) {
  let y = TEPI
  const teks = (s, x, opsi) => { if (gambar) doc.text(s, x, y, opsi) }
  const font = (tebal, ukuran = UKURAN) => { doc.setFont('helvetica', tebal ? 'bold' : 'normal'); doc.setFontSize(ukuran) }
  const garis = () => {
    y += 2 // jarak dari huruf di atasnya (termasuk ekor huruf g/p/y)
    if (gambar) {
      doc.setLineDashPattern([0.8, 0.8], 0)
      doc.setLineWidth(0.2)
      doc.line(TEPI, y, LEBAR - TEPI, y)
    }
    y += 1.2
  }
  const tengah = (s, tebal = false, ukuran = UKURAN) => {
    font(tebal, ukuran)
    doc.splitTextToSize(s, ISI).forEach((l) => { y += BARIS * (ukuran / UKURAN); teks(l, LEBAR / 2, { align: 'center' }) })
  }

  // Kop
  if (logo) {
    const w = 46
    const h = w * logo.rasio
    if (gambar) doc.addImage(logo.data, 'JPEG', (LEBAR - w) / 2, y, w, h)
    y += h
  } else {
    tengah(SHOP.nama, true, 12)
  }
  if (SHOP.alamat) tengah(SHOP.alamat, false, 8)
  if (SHOP.telepon) tengah('Telp: ' + SHOP.telepon, false, 8)
  y += 1
  garis()

  baris.forEach((r) => {
    if (r.t === 'garis') return garis()
    if (r.t === 'spasi') { y += 1.5; return }
    if (r.t === 'judul') return tengah(r.teks, true)
    if (r.t === 'tengah') return tengah(r.teks)
    const x = TEPI + (r.menjorok ? MENJOROK : 0)
    if (r.t === 'info') {
      font(false)
      if (!r.tebal) {
        // Satu teks utuh "Label: nilai" → jarak setelah titik dua selalu wajar di aplikasi PDF mana pun
        doc.splitTextToSize(`${r.label}: ${r.nilai ?? ''}`, ISI).forEach((l) => { y += BARIS; teks(l, x) })
        return
      }
      const label = r.label + ':'
      const lebarLabel = doc.getTextWidth(label) + 1.5
      font(true)
      doc.splitTextToSize(String(r.nilai ?? ''), ISI - lebarLabel).forEach((l, i) => {
        y += BARIS
        if (i === 0) { font(false); teks(label, x); font(true) }
        teks(l, x + lebarLabel)
      })
      return
    }
    if (r.t === 'teks') {
      font(false)
      doc.splitTextToSize(String(r.teks ?? ''), LEBAR - TEPI - x).forEach((l) => { y += BARIS; teks(l, x) })
      return
    }
    if (r.t === 'baris') {
      font(r.tebal)
      const kanan = String(r.kanan ?? '')
      const ruangKiri = LEBAR - TEPI - x - doc.getTextWidth(kanan) - 3
      const kiri = String(r.kiri ?? '').split('\n').flatMap((s) => doc.splitTextToSize(s, ruangKiri))
      kiri.forEach((l, i) => {
        y += BARIS
        teks(l, x)
        if (i === 0) teks(kanan, LEBAR - TEPI, { align: 'right' })
      })
    }
  })

  if (namaPencetak) {
    garis()
    font(false, 7.5)
    y += BARIS * 0.85
    teks(`Dibuat: ${waktuSekarang()}`, TEPI)
    y += BARIS * 0.85
    teks(`Kasir: ${namaPencetak}`, TEPI)
  }
  return y + TEPI
}

export async function buatNotaPDF(data, saldoPoinSekarang, namaPencetak) {
  const [{ jsPDF }, logo] = await Promise.all([import('jspdf'), muatLogo()])
  const baris = isiNota(data, saldoPoinSekarang)
  const ukur = new jsPDF({ unit: 'mm', format: [LEBAR, 1000] })
  const tinggi = tataLetak(ukur, baris, logo, namaPencetak, false)
  const doc = new jsPDF({ unit: 'mm', format: [LEBAR, Math.max(tinggi, 60)] })
  doc.setProperties({ title: `Nota ${data.noTransaksi || ''} - ${SHOP.nama}`.trim() })
  tataLetak(doc, baris, logo, namaPencetak, true)
  return doc.output('blob')
}

// PDF siap kirim: { file, blob }. Bisa dibuat duluan (mis. selagi pengguna di WhatsApp) lalu dibagikan nanti.
export async function buatFileNota(data, saldoPoinSekarang, namaPencetak) {
  const blob = await buatNotaPDF(data, saldoPoinSekarang, namaPencetak)
  const nama = `Nota-${(data.noTransaksi || 'KSM').replace(/[^\w-]+/g, '_')}.pdf`
  return { blob, file: new File([blob], nama, { type: 'application/pdf' }) }
}

// Buka menu Bagikan (WhatsApp dll.) untuk PDF yang sudah jadi. HP/browser yang nggak bisa membagikan
// file → PDF-nya diunduh. Hasil: 'dibagikan' | 'batal' | 'diunduh'.
// tanya(pesan) → Promise<boolean> (dialog konfirmasi app): dipakai kalau browser menolak membuka menu
// Bagikan karena kelamaan sejak ketukan — ketukan "Ya" di dialog jadi ketukan baru yang sah.
export async function bagikanNota({ file, blob }, tanya) {
  const bagikan = () => navigator.share({ files: [file], title: file.name })

  if (navigator.canShare?.({ files: [file] })) {
    try {
      await bagikan()
      return 'dibagikan'
    } catch (err) {
      if (err?.name === 'AbortError') return 'batal' // menu Bagikan ditutup tanpa memilih
      if (err?.name !== 'NotAllowedError' || !tanya) throw err
      if (!(await tanya('📄 Nota PDF sudah siap. Kirim sekarang?'))) return 'batal'
      try {
        await bagikan()
        return 'dibagikan'
      } catch (err2) {
        if (err2?.name === 'AbortError') return 'batal'
        throw err2
      }
    }
  }

  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
  return 'diunduh'
}

export async function kirimNotaPDF(data, saldoPoinSekarang, namaPencetak, tanya) {
  return bagikanNota(await buatFileNota(data, saldoPoinSekarang, namaPencetak), tanya)
}
