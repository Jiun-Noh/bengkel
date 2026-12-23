import { formatRupiah } from './format'
import { SHOP } from './shopInfo'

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

// Nota digital (teks WhatsApp) — isinya sama dengan nota cetak, versi teks biasa.
// *tebal* & _miring_ = format WhatsApp.
export function teksNotaWA(r, saldoPoinSekarang) {
  const brs = []
  brs.push(`*${SHOP.nama}*`)
  if (SHOP.alamat) brs.push(SHOP.alamat)
  brs.push('')
  brs.push(`Halo ${sapaanPelanggan(r.namaPelanggan)} 🙏 Berikut nota servisnya:`)
  brs.push('')
  if (r.noTransaksi) brs.push(`No: ${r.noTransaksi}`)
  brs.push(`Tanggal: ${r.tgl}`)
  const plat = r.platKendaraan && r.platKendaraan !== '-' ? r.platKendaraan : ''
  const motor = r.jenisMotor && r.jenisMotor !== '-' ? r.jenisMotor : ''
  if (plat || motor) brs.push(`Motor: ${[plat, motor].filter(Boolean).join(' / ')}`)
  brs.push('────────────')
  // Dikelompokkan JASA → BARANG (sama dengan nota cetak & popup detail), tiap kelompok ada subtotalnya
  const jasa = (r.jasaItems || []).length > 0
    ? r.jasaItems
    : r.biayaJasa > 0 ? [{ nama: r.namaJasa || 'Jasa', harga: r.biayaJasa }] : []
  const barang = r.items || []
  if (jasa.length > 0) {
    brs.push(`*🔧 JASA — ${formatRupiah(jasa.reduce((n, j) => n + (j.harga || 0), 0))}*`)
    jasa.forEach((j) => brs.push(`• ${j.nama} = ${formatRupiah(j.harga)}`))
  }
  if (barang.length > 0) {
    if (jasa.length > 0) brs.push('')
    brs.push(`*📦 BARANG — ${formatRupiah(barang.reduce((n, i) => n + (i.subtotal || 0), 0))}*`)
    barang.forEach((i) => {
      const satuan = i.hargaJual ?? (i.jumlah ? i.subtotal / i.jumlah : i.subtotal)
      brs.push(`• ${i.nama}`)
      brs.push(`   ${i.jumlah} x ${formatRupiah(satuan)} = ${formatRupiah(i.subtotal)}`)
    })
  }
  brs.push('────────────')
  if (r.diskonPoin > 0) brs.push(`Diskon poin (${r.poinDigunakan} poin): −${formatRupiah(r.diskonPoin)}`)
  brs.push(`*TOTAL: ${formatRupiah(r.totalBayar)}*`)
  if ((r.sisaBayar || 0) > 0) {
    brs.push(`Dibayar: ${formatRupiah(r.uangdibayarkan || 0)}`)
    brs.push(`*Sisa: ${formatRupiah(r.sisaBayar)}*`)
  }
  brs.push(`Pembayaran: ${r.caraBayar || 'Tunai'}`)
  if ((r.poinDidapat || 0) > 0 || saldoPoinSekarang != null) {
    brs.push('')
    if ((r.poinDidapat || 0) > 0) brs.push(`🎁 Poin dari servis ini: +${r.poinDidapat}${(r.sisaBayar || 0) > 0 ? ' (masuk setelah lunas)' : ''}`)
    if (saldoPoinSekarang != null) brs.push(`🎁 Saldo poin sekarang: ${saldoPoinSekarang}`)
  }
  brs.push('')
  brs.push('Terima kasih sudah servis di sini 🙏')
  if (SHOP.telepon) brs.push(`📞 ${SHOP.telepon}`)
  return brs.join('\n')
}
