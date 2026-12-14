import { formatRupiah } from './format'
import { SHOP } from './shopInfo'

// Nomor HP Indonesia → format wa.me (62…). null kalau bukan nomor yang masuk akal.
export function nomorWhatsApp(hp) {
  let d = (hp || '').replace(/\D/g, '')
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
  ;(r.items || []).forEach((i) => {
    const satuan = i.hargaJual ?? (i.jumlah ? i.subtotal / i.jumlah : i.subtotal)
    brs.push(`${i.nama}`)
    brs.push(`  ${i.jumlah} x ${formatRupiah(satuan)} = ${formatRupiah(i.subtotal)}`)
  })
  if ((r.jasaItems || []).length > 0) r.jasaItems.forEach((j) => brs.push(`${j.nama} = ${formatRupiah(j.harga)}`))
  else if (r.biayaJasa > 0) brs.push(`${r.namaJasa || 'Jasa'} = ${formatRupiah(r.biayaJasa)}`)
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
