import { useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import { useBarangQuery } from '../hooks/useBarang'
import { usePembelianQuery, usePembelianMutations } from '../hooks/usePembelian'
import { useHutangSupplierQuery } from '../hooks/useHutangSupplier'
import { useUI } from '../contexts/UIContext'
import { formatRupiah } from '../lib/format'
import { hariIniLokal, urutTerbaru } from '../lib/belanjaStok'
import PilihBulan from '../components/common/PilihBulan'
import InputHapus from '../components/common/InputHapus'

// 🛒 Pembelian stok (khusus pemilik): belanja barang dagangan dicatat di sini, BUKAN di
// Laporan → Pengeluaran. Satu simpan = stok bertambah + harga pokok dihitung ulang (rata-rata
// tertimbang) + catatan pembelian + (kalau hutang) masuk Hutang Supplier. Semua dikerjakan
// database dalam satu langkah — lihat migrasi_pembelian.sql.
// Barang belum datang (sudah dibayar/hutang duluan) → dicatat sebagai PESANAN: stok belum ditambah;
// nanti tekan "✅ Terima barang" waktu barangnya datang (lihat migrasi_pembelian_pesanan.sql).

export function buatDraftPembelian() {
  return { tanggal: hariIniLokal(), namaSupplier: '', statusBayar: 'Lunas', sudahDatang: true, items: [] }
}

// Harga beli TERAKHIR per barang (dari nota pembelian/pesanan terbaru): kode → { harga, tanggal, namaSupplier }.
// Harga Rp 0 (barang bonus) dilewati, biar yang dipakai harga beli sungguhan sebelumnya.
export function hargaTerakhirPerKode(pembelian) {
  const hasil = {}
  ;[...pembelian].sort(urutTerbaru).forEach((p) => {
    p.items.forEach((it) => {
      if (!it.kode || hasil[it.kode] || !(it.harga > 0)) return
      hasil[it.kode] = { harga: it.harga, tanggal: p.tanggal, namaSupplier: p.namaSupplier }
    })
  })
  return hasil
}

// Tambah barang ke draf; kalau sudah ada di draf, cukup biarkan (jumlahnya diisi di tab Pembelian).
// jumlah opsional — dipakai waktu barang baru didaftarkan (jumlah yang dibeli sudah diketik di form).
// Harga diisi harga beli terakhir (harga supplier biasanya tetap); belum pernah dibeli → harga pokok.
export function tambahKeDraft(draft, b, jumlah = '', terakhir = null) {
  if (draft.items.some((it) => it.kode === b.kode)) return draft
  const harga = terakhir?.harga || b.hargaPokok
  // Barang yang baru ditambah ditaruh PALING ATAS (tepat di bawah kolom cari) → nggak perlu gulir ke bawah.
  return { ...draft, items: [{ kode: b.kode, jumlah: jumlah ? String(jumlah) : '', harga: harga ? String(harga) : '' }, ...draft.items] }
}

const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
// '2026-12-12' → '12 Des' (tahun ditulis kalau bukan tahun ini)
function tanggalPendek(iso) {
  const [y, m, d] = (iso || '').split('-')
  if (!d) return iso || ''
  return `${parseInt(d, 10)} ${BULAN_PENDEK[parseInt(m, 10) - 1]}${y !== hariIniLokal().substring(0, 4) ? ' ' + y : ''}`
}

// Sama persis dengan hitungan di catat_pembelian: stok ≤ 0 → harga beli; selain itu rata-rata tertimbang.
function hargaPokokBaru(stok, hpLama, jumlah, harga) {
  if (stok <= 0) return harga
  return Math.round((stok * hpLama + jumlah * harga) / (stok + jumlah))
}

function waktuRestock(tanggalISO) {
  const [y, m, d] = tanggalISO.split('-')
  const s = new Date()
  const p2 = (n) => String(n).padStart(2, '0')
  return `${d}/${m}/${y} ${p2(s.getHours())}:${p2(s.getMinutes())}`
}

// tab ('catat' | 'riwayat') dipilih lewat baris kedua bar tab Katalog (lihat Stok.jsx).
export default function PembelianSection({ draft, setDraft, tab = 'catat' }) {
  const { data: barang = [] } = useBarangQuery(true)
  const { data: pembelian = [], isLoading } = usePembelianQuery(true)
  const { data: hutangSupplier = [] } = useHutangSupplierQuery(true)
  const { catatPembelian, terimaPembelian, batalPembelian } = usePembelianMutations()
  const { notify, confirm } = useUI()

  const [cari, setCari] = useState('')
  const [saving, setSaving] = useState(false)
  const [bulanLihat, setBulanLihat] = useState(hariIniLokal().substring(0, 7))
  const [cariRiwayat, setCariRiwayat] = useState('') // diisi → cari di SEMUA bulan
  const [prosesId, setProsesId] = useState(null) // pembelian yang sedang dibatalkan / diterima

  const barangPerKode = useMemo(() => Object.fromEntries(barang.map((b) => [b.kode, b])), [barang])
  const hargaTerakhir = useMemo(() => hargaTerakhirPerKode(pembelian), [pembelian])

  const daftarSupplier = useMemo(() => {
    const nama = new Set()
    pembelian.forEach((p) => p.namaSupplier && nama.add(p.namaSupplier))
    hutangSupplier.forEach((h) => h.namaSupplier && nama.add(h.namaSupplier))
    return [...nama].sort((a, b) => a.localeCompare(b))
  }, [pembelian, hutangSupplier])

  const hasilCari = useMemo(() => {
    const kata = cari.trim().toUpperCase()
    if (!kata) return []
    return barang
      .filter((b) => b.kode.includes(kata) || b.nama.toUpperCase().includes(kata) || (b.jenisMotor || '').toUpperCase().includes(kata))
      .slice(0, 8)
  }, [barang, cari])

  // Pratinjau per baris: harga pokok lama → baru. Barang yang muncul dua kali dihitung berurutan,
  // sama seperti di database.
  const baris = useMemo(() => {
    const jalan = {} // kode → { stok, hp }
    return draft.items.map((it, idx) => {
      const b = barangPerKode[it.kode]
      const jumlah = parseInt(it.jumlah, 10) || 0
      // Harga bisa diisi per satuan ATAU total baris (sesuai nota) — yang terakhir diketik yang dipakai
      // (it.sumber), yang satunya dihitung. Dari total: harga/satuan = total ÷ jumlah dibulatkan (buat
      // harga pokok), tapi total-nya tetap disimpan persis angka nota (subtotal, lihat
      // migrasi_pembelian_subtotal_nota.sql) → total & Hutang Supplier sama dengan nota.
      const pakaiTotal = it.sumber === 'total'
      const totalKetik = pakaiTotal && it.total !== '' && it.total != null ? parseInt(it.total, 10) : null
      const harga = pakaiTotal
        ? totalKetik != null && !Number.isNaN(totalKetik) && jumlah > 0 ? Math.round(totalKetik / jumlah) : null
        : it.harga === '' || it.harga == null ? null : parseInt(it.harga, 10)
      const teks = {
        teksJumlah: it.jumlah,
        teksHarga: pakaiTotal ? (harga != null ? String(harga) : '') : it.harga,
        teksTotal: pakaiTotal ? it.total : harga != null && jumlah > 0 ? String(jumlah * harga) : '',
        selisih: totalKetik != null && harga != null ? totalKetik - jumlah * harga : 0,
      }
      const subtotal = totalKetik != null && harga != null ? totalKetik : jumlah * (harga || 0)
      if (!b) return { ...it, ...teks, idx, b: null, jumlah, harga, subtotal: 0 }
      const awal = jalan[it.kode] || { stok: b.stok || 0, hp: b.hargaPokok || 0 }
      const baru = jumlah > 0 && harga != null && harga >= 0 ? hargaPokokBaru(awal.stok, awal.hp, jumlah, harga) : null
      if (baru != null) jalan[it.kode] = { stok: awal.stok + jumlah, hp: baru }
      return { ...it, ...teks, idx, b, jumlah, harga, subtotal, hpLama: awal.hp, hpBaru: baru }
    })
  }, [draft.items, barangPerKode])

  const total = baris.reduce((s, r) => s + r.subtotal, 0)

  const pembelianBulan = useMemo(
    () =>
      pembelian
        .filter((p) => p.bulan === bulanLihat)
        .sort(urutTerbaru),
    [pembelian, bulanLihat],
  )
  const totalBulan = pembelianBulan.reduce((s, p) => s + p.total, 0)
  // Cari riwayat berdasarkan nama/kode barang atau supplier, di semua bulan (terbaru dulu).
  // Tiap kata harus ada (urutan bebas): "motul 7100" cocok dengan "MOTUL 7100 10W40".
  const hasilCariRiwayat = useMemo(() => {
    const kataCari = cariRiwayat.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (!kataCari.length) return null
    return pembelian
      .filter((p) => {
        const teks = [p.namaSupplier, ...p.items.flatMap((it) => [it.nama, it.kode, it.deskripsiAsli])]
          .filter(Boolean).join(' ').toLowerCase()
        return kataCari.every((k) => teks.includes(k))
      })
      .sort(urutTerbaru)
  }, [pembelian, cariRiwayat])
  const daftarRiwayat = hasilCariRiwayat ?? pembelianBulan
  // Pesanan yang belum datang — dari bulan mana pun, biar nggak kelupaan
  const pesananMenunggu = useMemo(
    () => pembelian.filter((p) => p.statusBarang === 'Dipesan').sort((a, b) => a.tanggal.localeCompare(b.tanggal)),
    [pembelian],
  )
  const sudahDatang = draft.sudahDatang !== false

  function ubahDraft(kolom) {
    setDraft((d) => ({ ...d, ...kolom }))
  }

  function ubahItem(idx, kolom) {
    setDraft((d) => ({ ...d, items: d.items.map((it, i) => (i === idx ? { ...it, ...kolom } : it)) }))
  }

  function hapusItem(idx) {
    setDraft((d) => ({ ...d, items: d.items.filter((_, i) => i !== idx) }))
  }

  // Pilih dari hasil cari → barang muncul paling atas & kursor langsung ke kolom Jumlah (keyboard angka).
  // flushSync: barisnya harus sudah ada sebelum focus(), dan focus() harus masih di dalam ketukan
  // yang sama — kalau nggak, keyboard HP nggak mau muncul.
  function pilihBarang(b) {
    flushSync(() => {
      setDraft((d) => tambahKeDraft(d, b, '', hargaTerakhir[b.kode]))
      setCari('')
    })
    document.getElementById('jumlah-beli-' + b.kode)?.focus()
  }

  async function simpan(e) {
    e.preventDefault()
    if (baris.length === 0) {
      notify('⚠️ Tambahkan barang yang dibeli dulu!', 'error')
      return
    }
    const salah = baris.find((r) => !r.b || r.jumlah <= 0 || r.harga == null || Number.isNaN(r.harga) || r.harga < 0)
    if (salah) {
      notify(
        !salah.b
          ? `❌ Barang ${salah.kode} sudah tidak ada di katalog — hapus dari daftar.`
          : salah.jumlah <= 0
            ? `⚠️ Isi jumlah beli untuk ${salah.b.nama}!`
            : `⚠️ Isi harga beli (per ${salah.b.satuan || 'PCS'} atau total) untuk ${salah.b.nama}!`,
        'error',
      )
      return
    }
    const supplier = draft.namaSupplier.trim()
    if (draft.statusBayar === 'Hutang' && !supplier) {
      notify('⚠️ Pembelian Hutang wajib isi nama supplier!', 'error')
      return
    }

    const gratis = baris.filter((r) => r.harga === 0)
    const ok = await confirm(
      `🛒 Simpan ${sudahDatang ? 'pembelian' : 'PESANAN'} ${formatRupiah(total)}?\n\n` +
        baris.map((r) => `• ${r.b.nama} ${sudahDatang ? '+' : '×'}${r.jumlah} @ ${formatRupiah(r.harga)}${r.selisih ? ` = ${formatRupiah(r.subtotal)}` : ''}`).join('\n') +
        (sudahDatang ? '\n\n📦 Barang sudah datang → stok langsung bertambah.' : '\n\n⏳ Barang belum datang → stok BELUM bertambah. Tekan "✅ Terima barang" nanti waktu barangnya datang.') +
        (draft.statusBayar === 'Hutang' ? `\n🚚 Masuk Hutang Supplier: ${supplier}` : '\n✅ Lunas') +
        (gratis.length ? `\n\n⚠️ Harga beli Rp 0: ${gratis.map((r) => r.b.nama).join(', ')} (barang gratis/bonus?)` : ''),
    )
    if (!ok) return

    setSaving(true)
    try {
      await catatPembelian({
        tanggal: draft.tanggal,
        namaSupplier: supplier,
        statusBayar: draft.statusBayar,
        // subtotal cuma dikirim kalau beda dari jumlah × harga (diisi lewat Total, ada pembulatan)
        items: baris.map((r) => ({ kode: r.kode, jumlah: r.jumlah, harga: r.harga, ...(r.selisih ? { subtotal: r.subtotal } : {}) })),
        waktu: waktuRestock(draft.tanggal),
        sudahDatang,
      })
      notify(
        (sudahDatang ? '✅ Pembelian tersimpan! Stok & harga pokok sudah diperbarui.' : '✅ Pesanan tersimpan. Stok ditambah nanti waktu barangnya datang (✅ Terima barang).') +
          (draft.statusBayar === 'Hutang' ? '\n🚚 Tercatat di Hutang Supplier.' : ''),
      )
      setDraft({ ...buatDraftPembelian(), tanggal: draft.tanggal, namaSupplier: draft.namaSupplier, statusBayar: draft.statusBayar })
      setBulanLihat(draft.tanggal.substring(0, 7))
    } catch (err) {
      notify('❌ Gagal menyimpan pembelian: ' + err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  async function batalkan(p) {
    const pesanan = p.statusBarang === 'Dipesan'
    const ok = await confirm(
      `⚠️ Batalkan ${pesanan ? 'pesanan' : 'pembelian'} ${p.tanggal} (${formatRupiah(p.total)})?\n\n` +
        p.items.map((it) => `• ${it.nama} ${pesanan ? '×' : '−'}${it.jumlah}`).join('\n') +
        (pesanan ? '\n\nBarangnya belum masuk stok, jadi stok tidak berubah.' : '\n\nStok dikurangi lagi.') +
        (p.hutangSupplierId ? ' Catatan Hutang Supplier-nya ikut dihapus.' : ''),
    )
    if (!ok) return
    setProsesId(p.id)
    try {
      await batalPembelian(p.id)
      notify(pesanan ? '✅ Pesanan dibatalkan.' : '✅ Pembelian dibatalkan, stok sudah disesuaikan.')
    } catch (err) {
      notify('❌ Gagal membatalkan: ' + err.message, 'error')
    } finally {
      setProsesId(null)
    }
  }

  async function terima(p) {
    const hariIni = hariIniLokal()
    const ok = await confirm(
      `📦 Barang pesanan ${p.tanggal} sudah datang SEMUA?\n\n` +
        p.items.map((it) => `• ${it.nama} +${it.jumlah}`).join('\n') +
        `\n\nStok bertambah hari ini (${hariIni}) dan harga pokok dihitung ulang.`,
    )
    if (!ok) return
    setProsesId(p.id)
    try {
      await terimaPembelian(p.id, hariIni, waktuRestock(hariIni))
      notify('✅ Barang diterima — stok & harga pokok sudah diperbarui.')
    } catch (err) {
      notify('❌ Gagal menerima barang: ' + err.message, 'error')
    } finally {
      setProsesId(null)
    }
  }

  return (
    <div>
      {tab === 'catat' && (
      <form className="card" onSubmit={simpan}>
        <div className="field" style={{ position: 'relative' }}>
          <label>Tambah barang</label>
          <InputHapus
            value={cari}
            onChange={(e) => setCari(e.target.value)}
            placeholder="🔍 Ketik kode / nama / motor…"
            autoComplete="off"
          />
          {hasilCari.length > 0 && (
            <div style={{ border: '1px solid #ddd', borderRadius: 8, marginTop: 4, background: 'white', maxHeight: 'min(280px, 40vh)', overflowY: 'auto', overscrollBehavior: 'contain' }}>
              {hasilCari.map((b) => {
                const sudah = draft.items.some((it) => it.kode === b.kode)
                return (
                  <button
                    key={b.kode}
                    type="button"
                    onClick={() => pilihBarang(b)}
                    disabled={sudah}
                    style={{
                      display: 'block', width: '100%', textAlign: 'left', padding: '10px 12px', border: 'none',
                      borderBottom: '1px solid #f0f0f0', background: sudah ? '#f5f5f5' : 'white', cursor: sudah ? 'default' : 'pointer',
                    }}
                  >
                    <b>{b.nama}</b> <span style={{ color: '#888', fontSize: 12 }}>({b.kode}{b.jenisMotor ? ' · ' + b.jenisMotor : ''})</span>
                    <br />
                    <span style={{ fontSize: 12, color: '#666' }}>
                      Stok {b.stok || 0} · Pokok {formatRupiah(b.hargaPokok)} · Jual {formatRupiah(b.hargaJual)}
                      {sudah && ' · ✔ sudah di daftar'}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
          {cari.trim() && hasilCari.length === 0 && (
            <p style={{ fontSize: 12, color: '#888', marginTop: 4 }}>🔍 Tidak ada. Barang baru? Tambahkan dulu di 📦 Barang (stok 0), lalu beli di sini.</p>
          )}
        </div>

        {baris.length === 0 && (
          <p style={{ color: '#888', textAlign: 'center', padding: '8px 0' }}>📭 Belum ada barang. Cari di atas, atau tekan 🔄 di daftar 📦 Barang.</p>
        )}

        {baris.map((r) => (
          <BarisPembelian key={r.kode} r={r} terakhir={hargaTerakhir[r.kode]} sudahDatang={sudahDatang} onUbah={(kolom) => ubahItem(r.idx, kolom)} onHapus={() => hapusItem(r.idx)} />
        ))}

        {baris.length > 0 && (
          <div style={{ borderTop: '1px solid #e5e7eb', marginTop: 4, paddingTop: 10 }}>
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <div className="field" style={{ flex: '1 1 140px' }}>
                <label>Tanggal</label>
                <input type="date" value={draft.tanggal} onChange={(e) => ubahDraft({ tanggal: e.target.value || hariIniLokal() })} />
              </div>
              <div className="field" style={{ flex: '2 1 180px' }}>
                <label>Supplier {draft.statusBayar === 'Hutang' ? '(wajib)' : '(boleh kosong)'}</label>
                <input
                  list="daftar-supplier"
                  value={draft.namaSupplier}
                  onChange={(e) => ubahDraft({ namaSupplier: e.target.value })}
                  placeholder="Contoh: CV Sumber Jaya"
                />
                <datalist id="daftar-supplier">
                  {daftarSupplier.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="field">
              <label>Pembayaran</label>
              <div className="row">
                {[
                  ['Lunas', '✅ Lunas (bayar sekarang)', '#16a34a'],
                  ['Hutang', '🚚 Hutang ke supplier', '#ea580c'],
                ].map(([nilai, label, warna]) => (
                  <button
                    key={nilai}
                    type="button"
                    className="btn btn-sm"
                    style={{ background: draft.statusBayar === nilai ? warna : '#ddd', color: draft.statusBayar === nilai ? 'white' : '#333' }}
                    onClick={() => ubahDraft({ statusBayar: nilai })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label>Barangnya sudah datang?</label>
              <div className="row">
                {[
                  [true, '📦 Sudah datang', '#2563eb'],
                  [false, '⏳ Belum (pesan dulu)', '#7c3aed'],
                ].map(([nilai, label, warna]) => (
                  <button
                    key={label}
                    type="button"
                    className="btn btn-sm"
                    style={{ background: sudahDatang === nilai ? warna : '#ddd', color: sudahDatang === nilai ? 'white' : '#333' }}
                    onClick={() => ubahDraft({ sudahDatang: nilai })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {!sudahDatang && (
                <p style={{ fontSize: 12, color: '#6d28d9', marginTop: 4 }}>
                  ⓘ Dicatat sebagai pesanan: pembayaran/hutang dicatat sekarang, stok BELUM ditambah. Waktu barangnya datang, tekan ✅ Terima barang di tab 📋 Riwayat.
                </p>
              )}
            </div>
          </div>
        )}

        {baris.length > 0 && (
          <>
            <div className="row" style={{ justifyContent: 'space-between', fontWeight: 700, fontSize: 17, margin: '12px 0' }}>
              <span>Total ({baris.length} barang)</span>
              <span>{formatRupiah(total)}</span>
            </div>
            <button className="btn btn-block" type="submit" disabled={saving}>
              {saving ? 'Menyimpan…' : sudahDatang ? '💾 Simpan Pembelian' : '💾 Simpan Pesanan'}
            </button>
          </>
        )}
      </form>
      )}

      {tab === 'riwayat' && pesananMenunggu.length > 0 && (
        <div className="card" style={{ border: '2px solid #c4b5fd', background: '#faf5ff' }}>
          <h2 style={{ marginTop: 0 }}>⏳ Pesanan Belum Datang ({pesananMenunggu.length})</h2>
          <p style={{ fontSize: 12, color: '#6d28d9', marginTop: -6 }}>
            ⓘ Sudah dibayar/hutang, tapi barangnya belum masuk stok. Tekan ✅ Terima barang waktu barangnya datang.
          </p>
          {pesananMenunggu.map((p) => (
            <ItemPembelian key={p.id} p={p} sibuk={prosesId === p.id} onTerima={() => terima(p)} onBatal={() => batalkan(p)} />
          ))}
        </div>
      )}

      {tab === 'riwayat' && (
      <div className="card">
        <InputHapus
          value={cariRiwayat}
          onChange={(e) => setCariRiwayat(e.target.value)}
          placeholder="🔍 Cari barang / supplier (semua bulan)…"
          gayaBungkus={{ marginBottom: 8 }}
          autoComplete="off"
        />
        {/* Selama mencari, pilihan bulan nggak dipakai (cari di semua bulan) → diredupkan */}
        <div style={hasilCariRiwayat ? { opacity: 0.35, pointerEvents: 'none' } : undefined} aria-disabled={!!hasilCariRiwayat}>
          <PilihBulan bulan={bulanLihat} onChange={setBulanLihat} ringkas />
        </div>
        <p style={{ fontSize: 13, color: hasilCariRiwayat ? '#1d4ed8' : '#555', margin: '8px 0', fontWeight: 600 }}>
          {hasilCariRiwayat ? (
            <>
              🔍 Semua bulan · {hasilCariRiwayat.length} nota ·{' '}
              <b style={{ whiteSpace: 'nowrap' }}>{formatRupiah(hasilCariRiwayat.reduce((s, p) => s + p.total, 0))}</b>
            </>
          ) : (
            <>
              {pembelianBulan.length} nota · <b style={{ whiteSpace: 'nowrap' }}>{formatRupiah(totalBulan)}</b>
            </>
          )}
        </p>
        {daftarRiwayat.some((p) => p.dataLama) && (
          <details style={{ fontSize: 12, color: '#888', marginBottom: 8 }}>
            <summary style={{ cursor: 'pointer' }}>📥 = data lama (dipindah dari Pengeluaran) ⓘ</summary>
            <p style={{ margin: '4px 0 0' }}>
              Belanja sebelum ada 🛒 Pembelian, dipindah dari Pengeluaran. Yang barangnya nggak bisa dipastikan masih ada di Laporan → Pengeluaran
              (kategori "Belanja Stok").
            </p>
          </details>
        )}
        {isLoading && <p style={{ color: '#888' }}>Memuat…</p>}
        {!isLoading && daftarRiwayat.length === 0 && (
          <p style={{ color: '#888', textAlign: 'center' }}>{hasilCariRiwayat ? '🔍 Tidak ada pembelian yang cocok.' : '📭 Belum ada pembelian bulan ini.'}</p>
        )}
        {daftarRiwayat.map((p) => (
          <ItemPembelian key={p.id} p={p} sibuk={prosesId === p.id} onTerima={() => terima(p)} onBatal={() => batalkan(p)} />
        ))}
      </div>
      )}
    </div>
  )
}

function ItemPembelian({ p, sibuk, onTerima, onBatal }) {
  const pesanan = p.statusBarang === 'Dipesan'
  return (
    <div style={{ borderTop: '1px solid #eee', padding: '10px 0' }}>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
          <b>{p.tanggal}</b> {p.namaSupplier && <span>· {p.namaSupplier}</span>}{' '}
          <span className="badge" style={{ background: p.statusBayar === 'Hutang' ? '#ffedd5' : '#dcfce7', color: p.statusBayar === 'Hutang' ? '#c2410c' : '#15803d' }}>
            {p.statusBayar === 'Hutang' ? '🚚 Hutang' : '✅ Lunas'}
          </span>{' '}
          {pesanan && <span className="badge" style={{ background: '#ede9fe', color: '#6d28d9' }}>⏳ Belum datang</span>}
          {p.dataLama && <span className="badge" style={{ background: '#f1f5f9', color: '#64748b' }}>📥 Data lama</span>}
          {!pesanan && !p.dataLama && p.tanggalTerima && p.tanggalTerima !== p.tanggal && (
            <small style={{ color: '#888' }}> · datang {p.tanggalTerima}</small>
          )}
        </div>
        <b style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>{formatRupiah(p.total)}</b>
      </div>
      <div style={{ fontSize: 13, color: '#555', marginTop: 4 }}>
        {p.items.map((it, i) => (
          <div key={i}>
            • {it.nama} ×{it.jumlah} @ {formatRupiah(it.harga)}
            {it.subtotal != null && it.subtotal !== it.jumlah * it.harga && <> = {formatRupiah(it.subtotal)}</>}
            {it.hargaPokokLama != null && it.hargaPokokLama !== it.hargaPokokBaru && (
              <span style={{ color: '#888' }}> (pokok {formatRupiah(it.hargaPokokLama)} → {formatRupiah(it.hargaPokokBaru)})</span>
            )}
            {it.deskripsiAsli && <small style={{ display: 'block', color: '#aaa', paddingLeft: 10 }}>catatan asli: {it.deskripsiAsli}</small>}
          </div>
        ))}
      </div>
      {!p.dataLama && (
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
          {pesanan && (
            <button className="btn btn-sm" style={{ background: '#7c3aed' }} onClick={onTerima} disabled={sibuk}>
              {sibuk ? 'Memproses…' : '✅ Terima barang'}
            </button>
          )}
          <button className="btn btn-outline btn-sm" onClick={onBatal} disabled={sibuk}>
            ✕ Batalkan
          </button>
        </div>
      )}
    </div>
  )
}

function BarisPembelian({ r, terakhir, sudahDatang, onUbah, onHapus }) {
  const b = r.b
  if (!b) {
    return (
      <div style={{ border: '1px solid #fecaca', background: '#fff1f1', borderRadius: 8, padding: 10, marginBottom: 8 }} className="row">
        <span style={{ flex: 1 }}>❌ {r.kode} sudah tidak ada di katalog</span>
        <button type="button" className="btn btn-red btn-sm" onClick={onHapus}>✕</button>
      </div>
    )
  }
  const jual = b.hargaJual || 0
  // Pesanan: harga pokok baru dihitung waktu barang datang (pakai stok saat itu), jadi belum ditampilkan.
  const naik = sudahDatang && r.hpBaru != null && r.hpBaru > r.hpLama
  const rugi = sudahDatang && r.hpBaru != null && jual > 0 && r.hpBaru >= jual

  return (
    <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, padding: 10, marginBottom: 8 }}>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <div style={{ minWidth: 0 }}>
          <b>{b.nama}</b> <span style={{ color: '#888', fontSize: 12 }}>({b.kode})</span>
          <div style={{ fontSize: 12, color: '#666' }}>Stok sekarang {b.stok || 0} {b.satuan || 'PCS'} · Jual {formatRupiah(jual)}</div>
        </div>
        <button type="button" className="btn btn-red btn-sm" onClick={onHapus} title="Hapus dari daftar">✕</button>
      </div>
      <div className="row" style={{ marginTop: 6, flexWrap: 'nowrap', alignItems: 'flex-end' }}>
        <div className="field" style={{ flex: '1 1 0', marginBottom: 0 }}>
          <label style={{ fontSize: 12 }}>Jumlah ({b.satuan || 'PCS'})</label>
          <input id={'jumlah-beli-' + b.kode} type="number" inputMode="numeric" min="1" value={r.teksJumlah} onChange={(e) => onUbah({ jumlah: e.target.value })} placeholder="0" />
        </div>
        <div className="field" style={{ flex: '1.4 1 0', marginBottom: 0 }}>
          <label style={{ fontSize: 12 }}>Harga beli / {b.satuan || 'PCS'}</label>
          <input type="number" inputMode="numeric" min="0" value={r.teksHarga} onChange={(e) => onUbah({ harga: e.target.value, sumber: 'harga' })} placeholder="Rp" />
        </div>
      </div>
      {/* Total baris = angka di nota. Diisi → harga per satuan dihitung otomatis (nggak perlu kalkulator) */}
      <div className="field" style={{ marginTop: 6, marginBottom: 0 }}>
        <label style={{ fontSize: 12 }}>
          atau Total ({r.teksJumlah || '…'} {b.satuan || 'PCS'}) sesuai nota
        </label>
        <input
          type="number"
          inputMode="numeric"
          min="0"
          value={r.teksTotal}
          onChange={(e) => onUbah({ total: e.target.value, sumber: 'total' })}
          placeholder="Rp total"
          style={r.sumber === 'total' ? { borderColor: '#2563eb' } : undefined}
        />
        {r.sumber === 'total' && r.teksTotal && !(r.jumlah > 0) && (
          <div style={{ fontSize: 12, color: '#c2410c', marginTop: 2 }}>⚠️ Isi jumlah dulu buat hitung harga per {b.satuan || 'PCS'}.</div>
        )}
        {r.selisih !== 0 && (
          <div style={{ fontSize: 12, color: '#888', marginTop: 2 }}>
            ≈ {formatRupiah(r.harga)} / {b.satuan || 'PCS'} (dibulatkan, buat harga pokok) · total tetap tercatat {formatRupiah(r.subtotal)} sesuai nota
          </div>
        )}
      </div>
      {terakhir && (
        <div style={{ fontSize: 12, color: '#666', marginTop: 4 }}>
          🕘 Terakhir beli <b>{formatRupiah(terakhir.harga)}</b> · {tanggalPendek(terakhir.tanggal)}
          {terakhir.namaSupplier ? ' · ' + terakhir.namaSupplier : ''}
          {r.harga != null && r.harga > 0 && r.harga !== terakhir.harga && (
            <b style={{ color: r.harga > terakhir.harga ? '#c2410c' : '#15803d' }}> {r.harga > terakhir.harga ? '▲ naik' : '▼ turun'}</b>
          )}
        </div>
      )}
      <div style={{ fontSize: 12, marginTop: 6, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <span>
          {!sudahDatang ? (
            <span style={{ color: '#6d28d9' }}>⏳ Harga pokok dihitung waktu barang datang</span>
          ) : r.hpBaru == null ? (
            <span style={{ color: '#888' }}>Harga pokok sekarang {formatRupiah(r.hpLama)}</span>
          ) : r.hpBaru === r.hpLama ? (
            <span style={{ color: '#888' }}>Harga pokok tetap {formatRupiah(r.hpLama)}</span>
          ) : (
            <span style={{ color: naik ? '#c2410c' : '#15803d' }}>
              Harga pokok {formatRupiah(r.hpLama)} → <b>{formatRupiah(r.hpBaru)}</b> {naik ? '▲' : '▼'}
            </span>
          )}
        </span>
      </div>
      {rugi && (
        <div style={{ fontSize: 12, color: '#dc2626', marginTop: 4 }}>
          ⚠️ Harga pokok jadi ≥ harga jual ({formatRupiah(jual)}) — jual barang ini bakal rugi. Naikkan harga jual lewat ✏️ di 📦 Barang.
        </div>
      )}
      {!rugi && naik && jual > 0 && (
        <div style={{ fontSize: 12, color: '#c2410c', marginTop: 4 }}>
          Untung per {b.satuan || 'PCS'}: {formatRupiah(jual - r.hpLama)} → {formatRupiah(jual - r.hpBaru)}. Cek apakah harga jual perlu dinaikkan.
        </div>
      )}
    </div>
  )
}
