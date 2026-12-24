import { waktuSekarang } from './format'
import { isiNota } from './isiNota'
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

// Teks dari data (nama pelanggan/barang) di-escape biar karakter & < > nggak merusak nota.
const esc = (x) => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
// "Rp 55.000" jangan sampai terpotong di tengah waktu turun baris
const rp = (x) => esc(x).replace(/Rp /g, 'Rp&nbsp;')
const tebalkan = (x, tebal) => (tebal ? `<strong>${x}</strong>` : x)
const MENJOROK = '&nbsp;&nbsp;'

// Baris isi nota (lihat isiNota.js) → HTML. Baris berturut-turut jenis baris/teks digabung ke satu <table>.
function barisKeHTML(daftar) {
  let html = ''
  let diTabel = false
  const bukaTabel = () => { if (!diTabel) { html += '<table>'; diTabel = true } }
  const tutupTabel = () => { if (diTabel) { html += '</table>'; diTabel = false } }
  daftar.forEach((r) => {
    if (r.t === 'baris') {
      bukaTabel()
      const kiri = (r.menjorok ? MENJOROK : '') + rp(r.kiri).replace(/\n/g, '<br />')
      html += `<tr><td>${tebalkan(kiri, r.tebal)}</td><td class="kanan">${tebalkan(rp(r.kanan), r.tebal)}</td></tr>`
    } else if (r.t === 'teks') {
      bukaTabel()
      html += `<tr><td colspan="2">${r.menjorok ? MENJOROK : ''}${esc(r.teks)}</td></tr>`
    } else if (r.t === 'spasi') {
      bukaTabel()
      html += '<tr><td colspan="2" style="height:6px"></td></tr>'
    } else if (r.t === 'garis') {
      if (diTabel) html += '<tr><td colspan="2"><div class="garis"></div></td></tr>'
      else html += '<div class="garis"></div>'
    } else {
      tutupTabel()
      if (r.t === 'info') html += `<p>${esc(r.label)}: ${tebalkan(esc(r.nilai), r.tebal)}</p>`
      else if (r.t === 'judul') html += `<p class="tengah"><strong>${esc(r.teks)}</strong></p>`
      else if (r.t === 'tengah') html += `<p class="tengah">${esc(r.teks)}</p>`
    }
  })
  tutupTabel()
  return html
}

// saldoPoinSekarang: lihat isiNota.js.
// namaPencetak = nama akun yang lagi login pas tombol cetak ditekan (ditampilkan sebagai "Kasir"
// di footer nota, beda dari data.tgl yang merupakan waktu transaksi dibuat, bukan waktu cetak).
export function cetakNota(data, saldoPoinSekarang, namaPencetak) {
  if (!data) return

  let nota = `<html><head><style>${CSS}</style></head><body>`

  nota += `<div class="tengah"><img class="logo" src="${SHOP.logo}" alt="${SHOP.nama}" />`
  if (SHOP.alamat) nota += `<p>${SHOP.alamat}</p>`
  if (SHOP.telepon) nota += `<p>Telp: ${SHOP.telepon}</p>`
  nota += `</div><div class="garis"></div>`

  nota += barisKeHTML(isiNota(data, saldoPoinSekarang))

  if (namaPencetak) {
    nota += `<div class="garis"></div><p style="font-size:11px; color:#555;">Dicetak: ${waktuSekarang()}<br />Kasir: ${namaPencetak}</p>`
  }

  nota += `<script>window.onload=function(){ window.print(); }<\/script></body></html>`

  const win = window.open('', '_blank', 'width=320,height=600')
  win.document.write(nota)
  win.document.close()
}
