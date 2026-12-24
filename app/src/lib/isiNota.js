import { formatRupiah } from './format'

// Isi nota (tanpa kop/logo) sebagai daftar baris — dipakai bareng oleh nota cetak (cetakNota.js) dan
// nota PDF (notaPDF.js), supaya isinya selalu sama persis. Jenis baris:
//   { t: 'info', label, nilai, tebal }   → "Label: nilai" (nilai boleh tebal)
//   { t: 'baris', kiri, kanan, tebal, menjorok } → kiri rata kiri, kanan rata kanan ("\n" = turun baris)
//   { t: 'teks', teks, menjorok }         → satu baris teks penuh (mis. nama barang)
//   { t: 'judul', teks }                  → teks tebal di tengah
//   { t: 'tengah', teks }                 → teks biasa di tengah
//   { t: 'garis' } / { t: 'spasi' }
//
// saldoPoinSekarang = saldo poin pelanggan SETELAH transaksi ini (opsional — cuma diisi untuk transaksi
// terbaru, biar "Poin sebelumnya/sekarang" akurat). Tidak diisi → cuma poin didapat/dipakai transaksi itu.
export function isiNota(data, saldoPoinSekarang) {
  const b = []

  if (data.noTransaksi) b.push({ t: 'info', label: 'No. Transaksi', nilai: data.noTransaksi, tebal: true })
  b.push({ t: 'info', label: 'Tanggal', nilai: data.tgl })
  b.push({ t: 'info', label: 'Pelanggan', nilai: data.namaPelanggan })
  b.push({ t: 'info', label: 'HP', nilai: data.nomorHP || '-' })
  // Plat/motor kosong ("-") nggak usah ditulis "- / -" — cuma bagian yang ada
  const plat = data.platKendaraan && data.platKendaraan !== '-' ? data.platKendaraan : ''
  const motor = data.jenisMotor && data.jenisMotor !== '-' ? data.jenisMotor : ''
  if (plat || motor) b.push({ t: 'info', label: 'Plat/Motor', nilai: [plat, motor].filter(Boolean).join(' / ') })
  b.push({ t: 'garis' })

  b.push({ t: 'baris', kiri: 'URAIAN', kanan: 'SUBTOTAL', tebal: true })
  b.push({ t: 'garis' })

  // Dikelompokkan JASA → BARANG (sama dengan popup detail), tiap kelompok ada judul + subtotalnya.
  // Judul cuma teks (tanpa emoji) — emoji jadi buram di printer thermal.
  const jasa = (data.jasaItems || []).length > 0
    ? data.jasaItems
    : data.biayaJasa > 0 ? [{ nama: data.namaJasa || 'Jasa', harga: data.biayaJasa }] : []
  const barang = data.items || []

  if (jasa.length > 0) {
    b.push({ t: 'baris', kiri: 'JASA', kanan: formatRupiah(jasa.reduce((n, j) => n + (j.harga || 0), 0)), tebal: true })
    jasa.forEach((j) => b.push({ t: 'baris', kiri: j.nama, kanan: formatRupiah(j.harga), menjorok: true }))
  }
  if (barang.length > 0) {
    if (jasa.length > 0) b.push({ t: 'spasi' })
    b.push({ t: 'baris', kiri: 'BARANG', kanan: formatRupiah(barang.reduce((n, i) => n + (i.subtotal || 0), 0)), tebal: true })
    barang.forEach((i) => {
      const hargaSatuan = i.hargaJual ?? (i.jumlah ? i.subtotal / i.jumlah : i.subtotal)
      b.push({ t: 'teks', teks: i.nama, menjorok: true })
      b.push({ t: 'baris', kiri: `${i.jumlah} ${i.satuan || ''} x ${formatRupiah(hargaSatuan)}`.replace(/\s+/g, ' '), kanan: formatRupiah(i.subtotal), menjorok: true })
    })
  }
  b.push({ t: 'garis' })

  if (data.diskonPoin > 0) b.push({ t: 'baris', kiri: `Diskon Poin (${data.poinDigunakan} poin)`, kanan: `-${formatRupiah(data.diskonPoin)}` })
  b.push({ t: 'baris', kiri: 'TOTAL', kanan: formatRupiah(data.totalBayar), tebal: true })
  // Masih ada sisa (belum bayar sama sekali / baru sebagian) → selalu tulis Dibayar & Sisa, biar pelanggan
  // tahu berapa yang masih harus dibayar (termasuk "Dibayar Rp 0").
  if ((data.sisaBayar || 0) > 0 || data.uangdibayarkan > 0) {
    b.push({ t: 'baris', kiri: 'Dibayar', kanan: formatRupiah(data.uangdibayarkan || 0) }) // bukan "Total Bayar" — gampang ketuker sama TOTAL
    b.push({ t: 'baris', kiri: 'Sisa Bayar', kanan: formatRupiah(data.sisaBayar) })
  }
  b.push({ t: 'baris', kiri: 'Cara Bayar', kanan: data.caraBayar || 'Tunai' })

  const adaHP = data.nomorHP && data.nomorHP !== '-'
  const poinDidapat = data.poinDidapat || 0
  const poinDigunakan = data.poinDigunakan || 0
  // Poin transaksi baru masuk saldo setelah LUNAS → selama belum lunas, jangan dihitung di saldo
  // dan tandai "(masuk setelah lunas)" biar pelanggan nggak mengira poinnya sudah masuk.
  const belumLunas = (data.sisaBayar || 0) > 0
  const poinMasuk = belumLunas ? 0 : poinDidapat
  if (adaHP && (poinDidapat > 0 || poinDigunakan > 0 || saldoPoinSekarang != null)) {
    const poinSebelumnya = saldoPoinSekarang != null ? saldoPoinSekarang - poinMasuk + poinDigunakan : null
    b.push({ t: 'garis' })
    b.push({ t: 'judul', teks: 'POIN MEMBER' })
    if (poinSebelumnya != null) b.push({ t: 'baris', kiri: 'Poin sebelumnya', kanan: String(poinSebelumnya) })
    if (poinDidapat > 0) b.push({ t: 'baris', kiri: belumLunas ? 'Poin transaksi\n(masuk setelah lunas)' : 'Poin transaksi', kanan: `+${poinDidapat}` })
    if (poinDigunakan > 0) b.push({ t: 'baris', kiri: 'Poin digunakan', kanan: `-${poinDigunakan}` })
    if (saldoPoinSekarang != null) b.push({ t: 'baris', kiri: 'Poin sekarang', kanan: String(saldoPoinSekarang) })
  }

  b.push({ t: 'garis' })
  b.push({ t: 'tengah', teks: 'Terima kasih telah mempercayakan perawatan motor Anda kepada kami.' })
  return b
}
