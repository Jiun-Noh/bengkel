import { formatRupiah, waktuSekarang } from './format'
import { SHOP } from './shopInfo'

// Tata letak sengaja tidak memakai lebar tetap: lebar mengikuti kertas yang dipilih di driver
// printer (58 mm maupun 80 mm), dan semua teks boleh turun baris. Tiap baris tabel cuma 2 kolom
// (label kiri, nominal kanan) supaya muat di 58 mm; nama barang ditaruh di baris sendiri, lalu
// baris berikutnya berisi "jumlah x harga satuan" dan subtotal.
// @page size dikunci ke 58mm karena printer thermal yang dibeli 58mm — kalau nanti ganti
// ke printer 80mm, angka ini yang perlu diubah jadi 80mm.
// Sengaja TIDAK pakai emoji berwarna di sini (beda dari halaman web) — di printer thermal
// (1-bit, hitam-putih) glyph emoji yang penuh gradasi warna itu didither jadi buram/kabur.
// Font juga sengaja sans-serif + agak tebal (bukan Courier New/monospace seperti biasanya
// nota kasir) — alignment di sini sudah dikerjakan oleh <table>/.kanan, bukan oleh lebar
// huruf yang rata, jadi tidak perlu monospace. Huruf tipis/serif (termasuk Courier New)
// gampang "bolong" di tengah goresan pas dicetak di kepala cetak thermal 203dpi yang kecil.
// Strong/penekanan dibedakan lewat font-weight SAJA (bukan ukuran) — nambah ukuran+tebal
// sekaligus bikin glyph (terutama angka) ketebalan dan gampang kepotong bawahnya kalau
// line-height-nya pas-pasan, makanya line-height dilebihin juga di sini.
const CSS = `
@page{size:58mm auto; margin:0}
body{font-family:Arial,Helvetica,sans-serif; font-weight:600; font-size:12px; line-height:1.5; margin:0; padding:2mm; -webkit-font-smoothing:none;}
p{margin:4px 0;}
.tengah{text-align:center;}
.kanan{text-align:right; white-space:nowrap; padding-left:6px;}
.garis{border-bottom:1px dashed #000; margin:6px 0;}
table{width:100%; border-collapse:collapse; font-size:12px; line-height:1.5;}
td{vertical-align:top; padding:1px 0;}
.logo{max-width:min(200px,100%); max-height:100px; object-fit:contain;}
.nw{white-space:nowrap;}
strong{font-weight:700;}
`

function baris(label, nilai, tebal = false) {
  const l = tebal ? `<strong>${label}</strong>` : label
  const n = tebal ? `<strong>${nilai}</strong>` : nilai
  return `<tr><td>${l}</td><td class="kanan">${n}</td></tr>`
}

// saldoPoinSekarang = saldo poin pelanggan SETELAH transaksi ini (opsional — cuma diisi
// pas cetak nota langsung setelah transaksi selesai, biar "Poin sebelumnya/sekarang" akurat).
// Kalau tidak diisi (mis. cetak ulang nota lama dari daftar riwayat), cuma tampilkan
// poin didapat/dipakai di transaksi itu saja, tanpa baris saldo (biar tidak menyesatkan).
// namaPencetak = nama akun yang lagi login pas tombol cetak ditekan (ditampilkan sebagai "Kasir"
// di footer nota, beda dari data.tgl yang merupakan waktu transaksi dibuat, bukan waktu cetak).
export function cetakNota(data, saldoPoinSekarang, namaPencetak) {
  if (!data) return

  let nota = `<html><head><style>${CSS}</style></head><body>`

  nota += `<div class="tengah"><img class="logo" src="${SHOP.logo}" alt="${SHOP.nama}" />`
  if (SHOP.alamat) nota += `<p>${SHOP.alamat}</p>`
  if (SHOP.telepon) nota += `<p>Telp: ${SHOP.telepon}</p>`
  nota += `</div><div class="garis"></div>`

  if (data.noTransaksi) nota += `<p>No. Transaksi: <strong>${data.noTransaksi}</strong></p>`
  nota += `<p>Tanggal: ${data.tgl}</p>`
  nota += `<p>Pelanggan: ${data.namaPelanggan}</p>`
  nota += `<p>HP: ${data.nomorHP || '-'}</p>`
  // Plat/motor kosong ("-") nggak usah dicetak "- / -" — cuma bagian yang ada
  const plat = data.platKendaraan && data.platKendaraan !== '-' ? data.platKendaraan : ''
  const motor = data.jenisMotor && data.jenisMotor !== '-' ? data.jenisMotor : ''
  if (plat || motor) nota += `<p>Plat/Motor: ${[plat, motor].filter(Boolean).join(' / ')}</p>`
  nota += `<div class="garis"></div>`

  nota += `<table>${baris('URAIAN', 'SUBTOTAL', true)}<tr><td colspan="2"><div class="garis"></div></td></tr>`

  // Dikelompokkan JASA → BARANG (sama dengan popup detail), tiap kelompok ada judul + subtotalnya.
  // Judul cuma teks (tanpa emoji) — emoji jadi buram di printer thermal.
  const jasa = (data.jasaItems || []).length > 0
    ? data.jasaItems
    : data.biayaJasa > 0 ? [{ nama: data.namaJasa || 'Jasa', harga: data.biayaJasa }] : []
  const barang = data.items || []

  if (jasa.length > 0) {
    nota += baris('JASA', formatRupiah(jasa.reduce((n, j) => n + (j.harga || 0), 0)), true)
    jasa.forEach((j) => {
      nota += baris(`&nbsp;&nbsp;${j.nama}`, formatRupiah(j.harga))
    })
  }

  if (barang.length > 0) {
    if (jasa.length > 0) nota += `<tr><td colspan="2" style="height:6px"></td></tr>`
    nota += baris('BARANG', formatRupiah(barang.reduce((n, i) => n + (i.subtotal || 0), 0)), true)
    barang.forEach((i) => {
      const hargaSatuan = i.hargaJual ?? (i.jumlah ? i.subtotal / i.jumlah : i.subtotal)
      nota += `<tr><td colspan="2">&nbsp;&nbsp;${i.nama}</td></tr>`
      nota += baris(`&nbsp;&nbsp;${i.jumlah} ${i.satuan} x <span class="nw">${formatRupiah(hargaSatuan)}</span>`, formatRupiah(i.subtotal))
    })
  }

  nota += `<tr><td colspan="2"><div class="garis"></div></td></tr>`

  if (data.diskonPoin > 0) {
    nota += baris(`Diskon Poin (${data.poinDigunakan} poin)`, `−${formatRupiah(data.diskonPoin)}`)
  }

  nota += baris('TOTAL', formatRupiah(data.totalBayar), true)

  if (data.uangdibayarkan > 0) {
    nota += baris('Dibayar', formatRupiah(data.uangdibayarkan)) // bukan "Total Bayar" — gampang ketuker sama TOTAL
    nota += baris('Sisa Bayar', formatRupiah(data.sisaBayar))
  }

  nota += baris('Cara Bayar', data.caraBayar)
  nota += `</table>`

  const adaHP = data.nomorHP && data.nomorHP !== '-'
  const poinDidapat = data.poinDidapat || 0
  const poinDigunakan = data.poinDigunakan || 0
  // Poin transaksi baru masuk saldo setelah LUNAS → selama belum lunas, jangan dihitung di saldo
  // dan tandai "(setelah lunas)" biar pelanggan nggak mengira poinnya sudah masuk.
  const belumLunas = (data.sisaBayar || 0) > 0
  const poinMasuk = belumLunas ? 0 : poinDidapat
  if (adaHP && (poinDidapat > 0 || poinDigunakan > 0 || saldoPoinSekarang != null)) {
    const poinSebelumnya = saldoPoinSekarang != null ? saldoPoinSekarang - poinMasuk + poinDigunakan : null
    nota += `<div class="garis"></div><p class="tengah"><strong>POIN MEMBER</strong></p><table>`
    if (poinSebelumnya != null) nota += baris('Poin sebelumnya', poinSebelumnya)
    if (poinDidapat > 0) nota += baris(belumLunas ? 'Poin transaksi<br />(masuk setelah lunas)' : 'Poin transaksi', `+${poinDidapat}`)
    if (poinDigunakan > 0) nota += baris('Poin digunakan', `−${poinDigunakan}`)
    if (saldoPoinSekarang != null) nota += baris('Poin sekarang', saldoPoinSekarang)
    nota += `</table>`
  }

  nota += `<div class="garis"></div><p class="tengah">Terima kasih telah mempercayakan perawatan motor Anda kepada kami.</p>`

  if (namaPencetak) {
    nota += `<div class="garis"></div><p style="font-size:11px; color:#555;">Dicetak: ${waktuSekarang()}<br />Kasir: ${namaPencetak}</p>`
  }

  nota += `<script>window.onload=function(){ window.print(); }<\/script></body></html>`

  const win = window.open('', '_blank', 'width=320,height=600')
  win.document.write(nota)
  win.document.close()
}
