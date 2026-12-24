// Nomor HP disimpan dalam SATU bentuk baku (angka saja, diawali 0) — No. HP = kunci poin pelanggan,
// jadi "0812-3456-789", "0812 3456 789", "+62 812…", "62812…", "812…" semuanya jadi "08123456789"
// (kalau nggak dibakukan, tiap cara tulis punya saldo poin sendiri). Kosong → ''.
// Nomor luar negeri disimpan "+angka" apa adanya — kalau dipaksa jadi 0…, nomor Korea "+82 10…"
// malah jadi "0821…" (mirip nomor Indonesia, WA nyasar). Ditulis "+82…" ATAU "0082…" (kode
// internasional "00" — keypad angka di HP nggak punya tombol "+").
// Aturan yang sama dipakai di sql/migrasi_bakukan_nomor_hp_2_ubah.sql — kalau diubah, ubah dua-duanya.

// Angka setelah kode internasional ("+…" / "00…"), atau null kalau bukan format internasional.
function angkaInternasional(hp) {
  const d = (hp || '').replace(/\D/g, '')
  if ((hp || '').trim().startsWith('+')) return d
  if (d.startsWith('00')) return d.slice(2)
  return null
}

export function rapikanHP(hp) {
  let d = (hp || '').replace(/\D/g, '')
  const intl = angkaInternasional(hp)
  if (intl !== null) {
    if (!intl) return ''
    if (!intl.startsWith('62')) return '+' + intl
    d = intl // +62… / 0062… = nomor Indonesia
  }
  if (d.startsWith('62')) {
    d = d.slice(2)
    if (!d.startsWith('0')) d = '0' + d
  } else if (d.startsWith('8')) d = '0' + d
  return d
}

// Nomor HP → format wa.me (62… untuk Indonesia, kode negara apa adanya untuk luar negeri).
// null kalau bukan nomor yang masuk akal.
export function nomorWhatsApp(hp) {
  let d = (hp || '').replace(/\D/g, '')
  const intl = angkaInternasional(hp)
  if (intl !== null) {
    if (!intl.startsWith('62')) return /^\d{8,15}$/.test(intl) ? intl : null
    d = intl
  }
  if (d.startsWith('0')) d = '62' + d.slice(1)
  else if (d.startsWith('8')) d = '62' + d
  return /^62\d{8,13}$/.test(d) ? d : null
}

export function linkWhatsApp(hp, pesan) {
  const nomor = nomorWhatsApp(hp)
  return nomor ? `https://wa.me/${nomor}?text=${encodeURIComponent(pesan)}` : null
}

function sapaanPelanggan(nama) {
  const n = (nama || '').trim()
  return !n || ['-', 'UMUM', 'UNKNOWN'].includes(n.toUpperCase()) ? 'Kak' : `Kak ${n}`
}

// Salam singkat yang dikirim dulu sebelum nota PDF (lihat kirimPDF di Transaksi.jsx): bikin chat dengan
// nomor pelanggan (walau belum disimpan di kontak), jadi di menu Bagikan pelanggannya ada di paling atas.
export function teksSalamNota(r, namaBengkel) {
  return `Halo ${sapaanPelanggan(r.namaPelanggan)} 🙏 Berikut nota servis${r.noTransaksi ? ' ' + r.noTransaksi : ''} dari ${namaBengkel}. Terima kasih!`
}
