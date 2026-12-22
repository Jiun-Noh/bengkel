import { useMemo, useState } from 'react'
import { useBarangQuery, useBarangMutations } from '../hooks/useBarang'
import { useJasaQuery, useJasaMutations } from '../hooks/useJasa'
import { useUI } from '../contexts/UIContext'
import { useAuth } from '../contexts/AuthContext'
import { formatRupiah, kapitalKode, kapitalNama, waktuSekarang } from '../lib/format'
import Modal from '../components/common/Modal'
import Fab from '../components/common/Fab'
import BarTab from '../components/common/BarTab'
import { GRID_KARTU, KARTU, TOMBOL_KARTU } from '../components/common/gayaKartu'
import AksiPemilik from '../components/common/AksiPemilik'
import PembelianSection, { buatDraftPembelian, hargaTerakhirPerKode, tambahKeDraft } from './Pembelian'
import { usePembelianQuery } from '../hooks/usePembelian'
import InputHapus from '../components/common/InputHapus'

const STOK_MINIM = 3
const FORM_KOSONG = { kode: '', nama: '', jenisMotor: '', satuan: 'PCS', hargaPokok: '', hargaJual: '', jumlahStok: '' }
const FORM_JASA_KOSONG = { nama: '', harga: '' }

export default function StokPage({ awal = 'barang' }) {
  const { profil } = useAuth()
  const pemilik = profil?.peran === 'pemilik'
  // awal bisa 'pembelian-riwayat' → langsung ke 🛒 Pembelian › 📋 Riwayat (mis. dari banner pesanan di Beranda)
  const [kategori, setKategori] = useState(awal === 'pembelian-riwayat' ? 'pembelian' : awal) // 'barang' | 'jasa' | 'pembelian'
  const [tabPembelian, setTabPembelian] = useState(awal === 'pembelian-riwayat' ? 'riwayat' : 'catat') // 'catat' | 'riwayat'
  // Draf nota Pembelian disimpan di sini (bukan di dalam tab Pembelian), supaya isinya nggak
  // hilang waktu pindah ke tab Barang buat menambah barang lain lewat tombol 🔄.
  const [draftPembelian, setDraftPembelian] = useState(buatDraftPembelian)

  // Pesanan belum datang (buat tanda ⏳ di tab Riwayat). Tabel pembelian cuma bisa dibaca pemilik.
  const { data: pembelianSemua = [] } = usePembelianQuery(pemilik)
  const jumlahPesanan = useMemo(() => pembelianSemua.filter((p) => p.statusBarang === 'Dipesan').length, [pembelianSemua])
  const hargaTerakhir = useMemo(() => hargaTerakhirPerKode(pembelianSemua), [pembelianSemua])

  const tab = [
    ['barang', '📦 Barang'],
    ['jasa', '🔧 Jasa'],
    ...(pemilik ? [['pembelian', '🛒 Pembelian']] : []),
  ]

  return (
    <div>
      <BarTab
        daftar={tab.map(([kunci, label]) => ({ kunci, label }))}
        aktif={kategori}
        onPilih={(k) => {
          setKategori(k)
          window.scrollTo(0, 0)
        }}
        // 🛒 Pembelian punya tab sendiri (Catat / Riwayat) → baris kedua di bar yang sama.
        // Tanda: jumlah barang di draf (waktu lagi lihat Riwayat) & pesanan yang belum datang.
        sub={
          kategori === 'pembelian' && pemilik
            ? {
                aktif: tabPembelian,
                onPilih: (t) => {
                  setTabPembelian(t)
                  window.scrollTo(0, 0)
                },
                daftar: [
                  { kunci: 'catat', label: '🛒 Catat', tanda: tabPembelian !== 'catat' && draftPembelian.items.length > 0 ? draftPembelian.items.length : null },
                  { kunci: 'riwayat', label: '📋 Riwayat', tanda: jumlahPesanan > 0 ? `⏳${jumlahPesanan}` : null },
                ],
              }
            : null
        }
      />
      {kategori === 'barang' && (
        <BarangSection
          onRestock={(b, jumlah) => {
            setDraftPembelian((d) => tambahKeDraft(d, b, jumlah, hargaTerakhir[b.kode]))
            setKategori('pembelian')
            setTabPembelian('catat')
            window.scrollTo(0, 0)
          }}
        />
      )}
      {kategori === 'jasa' && <JasaSection />}
      {kategori === 'pembelian' && pemilik && <PembelianSection draft={draftPembelian} setDraft={setDraftPembelian} tab={tabPembelian} />}
    </div>
  )
}

function BarangSection({ onRestock }) {
  const { data: barang = [], isLoading } = useBarangQuery(true)
  const { profil } = useAuth()
  const pemilik = profil?.peran === 'pemilik'
  // Pesanan yang belum datang (khusus pemilik — tabel pembelian nggak bisa dibaca karyawan):
  // ditampilkan kecil di kolom Stok biar jelas barangnya sudah dibeli tapi belum masuk stok.
  const { data: pembelian = [] } = usePembelianQuery(profil?.peran === 'pemilik')
  const dipesanPerKode = useMemo(() => {
    const per = {}
    pembelian
      .filter((p) => p.statusBarang === 'Dipesan')
      .forEach((p) => p.items.forEach((it) => (per[it.kode] = (per[it.kode] || 0) + (it.jumlah || 0))))
    return per
  }, [pembelian])
  const { tambahBarang, ubahInfoBarang, hapusBarang, batalRestock } = useBarangMutations()
  const { notify, confirm } = useUI()

  const [mode, setMode] = useState('list') // 'list' | 'form'
  const [form, setForm] = useState(FORM_KOSONG)
  const [editingKode, setEditingKode] = useState(null)
  const [cari, setCari] = useState('')
  const [riwayatKode, setRiwayatKode] = useState(null)
  const [saving, setSaving] = useState(false)
  // Barang baru: stok lama (bukan belanja baru, mis. stok awal waktu buka bengkel) boleh langsung diisi.
  // Selain itu barang disimpan stok 0 lalu langsung dilanjutkan ke 🛒 Pembelian, biar belanjanya tercatat.
  const [stokLama, setStokLama] = useState(false)

  const [filterStok, setFilterStok] = useState('semua') // 'semua' | 'menipis' | 'habis'

  const jumlahMenipis = useMemo(() => barang.filter((b) => (b.stok || 0) <= STOK_MINIM).length, [barang])
  const jumlahHabis = useMemo(() => barang.filter((b) => (b.stok || 0) <= 0).length, [barang])

  // Filter Menipis/Habis diurutkan dari stok paling sedikit, biar yang paling mendesak di atas.
  const hasil = useMemo(() => {
    const kata = cari.trim().toUpperCase()
    let daftar = barang
    if (kata) {
      daftar = daftar.filter(
        (b) => b.kode.includes(kata) || b.nama.toUpperCase().includes(kata) || (b.jenisMotor || '').toUpperCase().includes(kata),
      )
    }
    if (filterStok === 'menipis') daftar = daftar.filter((b) => (b.stok || 0) <= STOK_MINIM)
    if (filterStok === 'habis') daftar = daftar.filter((b) => (b.stok || 0) <= 0)
    if (filterStok !== 'semua') daftar = [...daftar].sort((a, b) => (a.stok || 0) - (b.stok || 0))
    return daftar
  }, [barang, cari, filterStok])

  function ubahKode(nilai) {
    const kode = kapitalKode(nilai)
    setForm((f) => ({ ...f, kode }))
  }

  function resetForm() {
    setForm(FORM_KOSONG)
    setEditingKode(null)
    setStokLama(false)
  }

  function bukaTambah() {
    resetForm()
    setMode('form')
  }

  function mulaiEdit(b) {
    setEditingKode(b.kode)
    setForm({
      kode: b.kode,
      nama: b.nama,
      jenisMotor: b.jenisMotor || '',
      satuan: b.satuan || 'PCS',
      hargaPokok: b.hargaPokok,
      hargaJual: b.hargaJual,
      jumlahStok: b.stok,
    })
    setMode('form')
  }

  function kembaliKeDaftar() {
    resetForm()
    setMode('list')
  }

  async function submit(e) {
    e.preventDefault()
    const kode = form.kode.trim().toUpperCase()
    const nama = form.nama.trim()
    if (!kode || !nama) {
      notify('⚠️ Kode & Nama Barang wajib diisi!', 'error')
      return
    }

    const pokok = parseInt(form.hargaPokok, 10) || 0
    const jual = parseInt(form.hargaJual, 10) || 0
    const jumlah = parseInt(form.jumlahStok, 10) || 0
    const waktu = waktuSekarang()
    const adaSebelumnya = barang.find((b) => b.kode === kode)

    if (!editingKode && adaSebelumnya) {
      notify(`❌ Kode "${kode}" sudah dipakai oleh "${adaSebelumnya.nama}"!\nPakai tombol 🔄 di daftar (🛒 Pembelian) untuk menambah stok, atau pakai kode lain.`, 'error')
      return
    }

    let simpan
    let pesan
    let lanjutBeli = false

    if (editingKode) {
      // Cuma data katalog — stok/terjual/restock nggak ikut ditulis (bisa basi di HP ini)
      simpan = () =>
        ubahInfoBarang(kode, {
          nama,
          jenis_motor: form.jenisMotor.trim(),
          satuan: form.satuan,
          harga_pokok: pokok,
          harga_jual: jual,
        })
      pesan = '✅ Data barang berhasil diubah!'
    } else {
      // Stok langsung diisi cuma kalau pemilik menandai "stok lama". Barang yang baru dibeli disimpan
      // stok 0, lalu dilanjutkan ke 🛒 Pembelian (stok + harga pokok + catatan belanja masuk dari sana).
      const isiLangsung = pemilik && stokLama ? jumlah : 0
      const baris = {
        kode,
        nama,
        jenis_motor: form.jenisMotor.trim(),
        satuan: form.satuan,
        harga_pokok: pokok,
        harga_jual: jual,
        stok: isiLangsung,
        stok_awal: isiLangsung,
        restock: isiLangsung,
        terjual: 0,
        tanggal_stok_awal: waktu,
        // stok_lama: true → ditandai di Riwayat Restock & Laporan, biar kelihatan stok yang masuk tanpa catatan belanja
        riwayat_restock: isiLangsung > 0 ? [{ jumlah: isiLangsung, tanggal: waktu, stok_lama: true }] : [],
      }
      simpan = () => tambahBarang(baris)
      pesan = !pemilik
        ? '✅ Barang baru ditambahkan (stok 0). Stoknya diisi pemilik lewat 🛒 Pembelian.'
        : stokLama
          ? '✅ Barang baru berhasil ditambahkan!'
          : `✅ Barang "${nama}" tersimpan — lanjut catat belanjanya di 🛒 Pembelian.`
      lanjutBeli = pemilik && !stokLama

      if (isiLangsung > 0) {
        const yakin = await confirm(
          `⚠️ Yakin "${nama}" ×${isiLangsung} ini BUKAN barang yang baru dibeli?\n\n` +
            'Stok lama masuk TANPA catatan belanja — nggak muncul di 🛒 Pembelian & Laporan.\n\n' +
            'Kalau barangnya baru dibeli, pilih Batal lalu hapus centang 📦 Stok lama.',
        )
        if (!yakin) return
      }
    }

    setSaving(true)
    try {
      await simpan()
      notify(pesan)
      resetForm()
      setMode('list')
      if (lanjutBeli) onRestock({ kode, hargaPokok: pokok }, jumlah)
    } catch (err) {
      notify('❌ Gagal menyimpan ke cloud: ' + err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  async function hapus(kode) {
    const ok = await confirm(`⚠️ Hapus barang ${kode}?`)
    if (!ok) return
    try {
      await hapusBarang(kode)
      if (editingKode === kode) kembaliKeDaftar()
    } catch (err) {
      notify('❌ Gagal menghapus di cloud: ' + err.message, 'error')
    }
  }

  async function revertRestock(b, index) {
    const entry = b.riwayatRestock[index]
    const ok = await confirm(`⚠️ Batalkan restock +${entry.jumlah} ${b.satuan || 'PCS'} (${entry.tanggal})?\nStok akan dikurangi kembali.`)
    if (!ok) return
    try {
      await batalRestock(b.kode, entry.jumlah, entry.tanggal)
      notify('✅ Restock dibatalkan, stok sudah disesuaikan.')
    } catch (err) {
      notify('❌ Gagal membatalkan di cloud: ' + err.message, 'error')
    }
  }

  function backupExcel() {
    let isi = 'Kode\tNama Barang\tJenis Motor\tSatuan\tHarga Pokok\tHarga Jual\tStok Awal\tRestock\tTerjual\tSisa Stok\n'
    barang.forEach((b) => {
      isi += `${b.kode}\t${b.nama}\t${b.jenisMotor || '-'}\t${b.satuan || 'PCS'}\t${b.hargaPokok}\t${b.hargaJual}\t${b.stokAwal || 0}\t${b.restock || 0}\t${b.terjual || 0}\t${b.stok || 0}\n`
    })
    const blob = new Blob([isi], { type: 'text/tab-separated-values;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'DaftarStok_' + waktuSekarang().replace(/\//g, '-').replace(/ /g, '_') + '.xls'
    a.click()
  }

  const barangRiwayat = riwayatKode ? barang.find((b) => b.kode === riwayatKode) : null

  if (mode === 'form') {
    return (
      <div>
        <div className="form-header">
          <button className="btn-back" onClick={kembaliKeDaftar} aria-label="Kembali">←</button>
          <h1>{editingKode ? '✏️ Ubah Barang' : '➕ Tambah Barang'}</h1>
        </div>

        <form className="card" onSubmit={submit}>
          <div className="field">
            <label>Kode Barang</label>
            <input value={form.kode} onChange={(e) => ubahKode(e.target.value)} readOnly={!!editingKode} placeholder="Kode Barang" autoFocus={!editingKode} />
          </div>
          <div className="field">
            <label>Nama Barang</label>
            <input
              value={form.nama}
              onChange={(e) => setForm((f) => ({ ...f, nama: kapitalNama(e.target.value) }))}
              placeholder="Nama Barang"
            />
          </div>
          <div className="field">
            <label>Jenis Motor</label>
            <input
              value={form.jenisMotor}
              onChange={(e) => setForm((f) => ({ ...f, jenisMotor: kapitalNama(e.target.value) }))}
              placeholder="Contoh: BEAT, SCOOPY"
            />
          </div>
          <div className="field">
            <label>Satuan</label>
            <select value={form.satuan} onChange={(e) => setForm((f) => ({ ...f, satuan: e.target.value }))}>
              <option value="PCS">PCS</option>
              <option value="BTL">BOTOL</option>
              <option value="SET">SET</option>
            </select>
          </div>
          <div className="field">
            <label>Harga Pokok</label>
            <input
              type="number"
              value={form.hargaPokok}
              onChange={(e) => setForm((f) => ({ ...f, hargaPokok: e.target.value }))}
              placeholder="Harga Modal Beli"
            />
          </div>
          <div className="field">
            <label>Harga Jual</label>
            <input
              type="number"
              value={form.hargaJual}
              onChange={(e) => setForm((f) => ({ ...f, hargaJual: e.target.value }))}
              placeholder="Harga Jual ke Pelanggan"
            />
          </div>
          {editingKode && (
            <div className="field">
              <label>Jumlah Stok (terkunci)</label>
              <input type="number" value={form.jumlahStok} disabled />
              <p style={{ fontSize: 12, color: '#888', marginTop: 4 }}>
                ⓘ Tambah stok lewat 🔄 / 🛒 Pembelian (harga pokok ikut dihitung ulang). Salah input? Batalkan pembeliannya di 🛒 Pembelian.
              </p>
            </div>
          )}
          {!editingKode && !pemilik && (
            <p style={{ fontSize: 12, color: '#888', margin: '0 0 12px' }}>
              ⓘ Barang baru disimpan dengan stok 0. Stoknya diisi pemilik lewat 🛒 Pembelian (biar belanjanya tercatat).
            </p>
          )}
          {!editingKode && pemilik && (
            <div className="field">
              <label>{stokLama ? 'Jumlah Stok (stok lama)' : 'Jumlah Dibeli'}</label>
              <input
                type="number"
                min="0"
                value={form.jumlahStok}
                onChange={(e) => setForm((f) => ({ ...f, jumlahStok: e.target.value }))}
                placeholder={stokLama ? 'Jumlah stok yang sudah ada' : 'Berapa yang dibeli'}
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, fontWeight: 400, fontSize: 13 }}>
                <input type="checkbox" checked={stokLama} onChange={(e) => setStokLama(e.target.checked)} style={{ width: 'auto', minHeight: 'auto' }} />
                📦 Stok lama (sudah ada dari dulu, bukan belanja baru)
              </label>
              <p style={{ fontSize: 12, color: stokLama ? '#b45309' : '#888', marginTop: 4 }}>
                {stokLama
                  ? '⚠️ Stok langsung masuk TANPA catatan belanja. Pakai ini cuma buat stok yang memang sudah ada (bukan baru dibeli).'
                  : 'ⓘ Barang disimpan, lalu langsung lanjut ke 🛒 Pembelian (jumlah & harga pokok sudah terisi) — tinggal pilih Lunas/Hutang & sudah datang/belum, lalu simpan.'}
              </p>
            </div>
          )}

          <button className="btn btn-block" type="submit" disabled={saving}>
            {saving ? 'Menyimpan…' : editingKode || stokLama || !pemilik ? '✅ Simpan Barang' : '✅ Simpan & catat pembelian 🛒'}
          </button>
        </form>
      </div>
    )
  }

  return (
    <div>
      <div className="card">
        <InputHapus placeholder="🔍 Cari Kode / Nama Barang / Motor..." value={cari} onChange={(e) => setCari(e.target.value)} />
        {/* Filter stok: satu baris, nggak pernah turun ke baris kedua (bisa digeser kalau layarnya sempit) */}
        <div style={{ display: 'flex', gap: 6, marginTop: 8, overflowX: 'auto', scrollbarWidth: 'none' }}>
          {[
            ['semua', `Semua ${barang.length}`, '#2563eb', 'Semua barang'],
            ['menipis', `⚠️ Menipis ${jumlahMenipis}`, '#ea580c', `Stok ≤ ${STOK_MINIM}`],
            ['habis', `❌ Habis ${jumlahHabis}`, '#dc2626', 'Stok habis'],
          ].map(([nilai, label, warna, judul]) => (
            <button
              key={nilai}
              type="button"
              className="btn btn-sm"
              title={judul}
              style={{
                flexShrink: 0, whiteSpace: 'nowrap', padding: '4px 12px', minHeight: 32,
                background: filterStok === nilai ? warna : '#eef2f7', color: filterStok === nilai ? 'white' : '#333',
              }}
              onClick={() => setFilterStok(nilai)}
            >
              {label}
            </button>
          ))}
        </div>
        <div style={{ ...GRID_KARTU, marginTop: 10 }}>
          {isLoading && <p style={{ padding: 12, margin: 0, color: '#888', textAlign: 'center' }}>Memuat...</p>}
          {!isLoading && hasil.length === 0 && (
            <p style={{ padding: 12, margin: 0, color: '#888', textAlign: 'center' }}>
              {barang.length === 0
                ? '📭 Belum ada barang'
                : filterStok !== 'semua' && !cari.trim()
                  ? '✅ Tidak ada barang dengan stok ' + (filterStok === 'habis' ? 'habis' : 'menipis')
                  : '🔍 Tidak ada yang cocok'}
            </p>
          )}
          {hasil.map((b) => (
            <KartuBarang
              key={b.kode}
              b={b}
              dipesan={dipesanPerKode[b.kode] || 0}
              pemilik={pemilik}
              onRestock={() => onRestock(b)}
              onRiwayat={() => setRiwayatKode(b.kode)}
              onUbah={() => mulaiEdit(b)}
              onHapus={() => hapus(b.kode)}
            />
          ))}
        </div>
        {/* Jarang dipakai → di paling bawah, kecil. Tetap kelihatan biar nggak lupa ada fitur backup. */}
        <AksiPemilik>
          <div style={{ textAlign: 'center', marginTop: 14 }}>
            <button
              type="button"
              onClick={backupExcel}
              style={{ background: 'none', border: 'none', color: '#64748b', fontSize: 13, textDecoration: 'underline', cursor: 'pointer', padding: 8, minHeight: 0 }}
            >
              📥 Backup Excel (semua barang)
            </button>
          </div>
        </AksiPemilik>
      </div>

      {barangRiwayat && (
        <Modal title={`📋 Riwayat Restock — ${barangRiwayat.kode}`} onClose={() => setRiwayatKode(null)}>
          <p>
            <strong>{barangRiwayat.nama}</strong>
          </p>
          <p>📅 Stok Awal: {barangRiwayat.stokAwal || 0} {barangRiwayat.satuan || 'PCS'} {barangRiwayat.tanggalStokAwal && `(${barangRiwayat.tanggalStokAwal})`}</p>
          <p>📦 Total Restock: {barangRiwayat.restock || 0} {barangRiwayat.satuan || 'PCS'}</p>
          <p>❌ Terjual: {barangRiwayat.terjual || 0}</p>
          <p>✅ Sisa Stok: {barangRiwayat.stok || 0}</p>
          {barangRiwayat.riwayatRestock?.length > 0 && (
            <>
              <p style={{ marginTop: 12 }}>
                <strong>📅 Detail Restock:</strong>
              </p>
              {barangRiwayat.riwayatRestock.map((r, i) => (
                <div
                  key={i}
                  className="row"
                  style={{ padding: '4px 0', borderBottom: '1px dashed #eee', justifyContent: 'space-between', alignItems: 'center' }}
                >
                  <span>
                    {i + 1}. +{r.jumlah} {barangRiwayat.satuan || 'PCS'} — {r.tanggal}
                    {r.stok_lama && (
                      <span className="badge" style={{ display: 'block', width: 'fit-content', marginTop: 2, background: '#fef3c7', color: '#92400e' }} title="Masuk tanpa catatan belanja">
                        📦 Stok lama (tanpa catatan belanja)
                      </span>
                    )}
                  </span>
                  {r.pembelian_id ? (
                    <span style={{ fontSize: 12, color: '#888' }} title="Batalkan lewat daftar di 🛒 Pembelian">🛒 Pembelian</span>
                  ) : (
                    <button className="btn btn-red btn-sm" onClick={() => revertRestock(barangRiwayat, i)} title="Batalkan restock ini">
                      ✕
                    </button>
                  )}
                </div>
              ))}
            </>
          )}
        </Modal>
      )}

      <Fab onClick={bukaTambah} title="Tambah Barang" />
    </div>
  )
}

function badgeStok(stok, satuan) {
  if (stok <= 0) return { teks: '❌ Habis', bg: '#fee2e2', fg: '#b91c1c' }
  if (stok <= STOK_MINIM) return { teks: `⚠️ Sisa ${stok} ${satuan}`, bg: '#ffedd5', fg: '#c2410c' }
  return { teks: `Stok ${stok} ${satuan}`, bg: '#dcfce7', fg: '#15803d' }
}

function KartuBarang({ b, dipesan, pemilik, onRestock, onRiwayat, onUbah, onHapus }) {
  const stok = b.stok || 0
  const satuan = b.satuan || 'PCS'
  const w = badgeStok(stok, satuan)
  return (
    <div style={{ ...KARTU, background: stok <= STOK_MINIM ? '#fffafa' : 'white', borderColor: stok <= 0 ? '#fecaca' : '#e5e7eb' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
        <b style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{b.nama}</b>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <span className="badge" style={{ background: w.bg, color: w.fg, fontWeight: 700, whiteSpace: 'nowrap' }}>{w.teks}</span>
          {dipesan > 0 && (
            <small style={{ display: 'block', color: '#6d28d9', marginTop: 2 }} title="Sudah dipesan, belum datang">⏳ +{dipesan} dipesan</small>
          )}
        </div>
      </div>
      <div style={{ fontSize: 12, color: '#888', marginTop: 2, overflowWrap: 'anywhere' }}>
        {b.kode}
        {b.jenisMotor && b.jenisMotor !== '-' && <> · 🏍️ {b.jenisMotor}</>}
      </div>
      <div style={{ fontSize: 13, color: '#374151', marginTop: 4, display: 'flex', flexWrap: 'wrap', columnGap: 10 }}>
        <span>Jual <b>{formatRupiah(b.hargaJual)}</b></span>
        <span style={{ color: '#888' }}>Pokok {formatRupiah(b.hargaPokok)}</span>
        <span style={{ color: '#888' }}>Terjual {b.terjual || 0}</span>
      </div>
      {pemilik && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
          <button className="btn btn-sm" style={TOMBOL_KARTU} onClick={onRestock} title="Beli / tambah stok (🛒 Pembelian)">🔄</button>
          <button className="btn btn-blue btn-sm" style={TOMBOL_KARTU} onClick={onRiwayat} title="Riwayat restock">📋</button>
          <button className="btn btn-orange btn-sm" style={TOMBOL_KARTU} onClick={onUbah} title="Ubah">✏️</button>
          <button className="btn btn-red btn-sm" style={TOMBOL_KARTU} onClick={onHapus} title="Hapus">🗑️</button>
        </div>
      )}
    </div>
  )
}

function JasaSection() {
  const { data: jasaList = [], isLoading } = useJasaQuery(true)
  const { tambahJasa, ubahJasa, hapusJasa } = useJasaMutations()
  const { notify, confirm } = useUI()
  const { profil } = useAuth()
  const unlocked = profil?.peran === 'pemilik'

  const [mode, setMode] = useState('list') // 'list' | 'form'
  const [form, setForm] = useState(FORM_JASA_KOSONG)
  const [editingId, setEditingId] = useState(null)
  const [cari, setCari] = useState('')
  const [saving, setSaving] = useState(false)

  const hasil = useMemo(() => {
    const kata = cari.trim().toUpperCase()
    if (!kata) return jasaList
    return jasaList.filter((j) => j.nama.toUpperCase().includes(kata))
  }, [jasaList, cari])

  function resetForm() {
    setForm(FORM_JASA_KOSONG)
    setEditingId(null)
  }

  function bukaTambah() {
    resetForm()
    setMode('form')
  }

  function mulaiEdit(j) {
    setEditingId(j.id)
    setForm({ nama: j.nama, harga: j.harga })
    setMode('form')
  }

  function kembaliKeDaftar() {
    resetForm()
    setMode('list')
  }

  async function submit(e) {
    e.preventDefault()
    const nama = form.nama.trim()
    if (!nama) {
      notify('⚠️ Isi Nama Jasa!', 'error')
      return
    }
    const harga = parseInt(form.harga, 10) || 0
    const sudahAda = jasaList.find((j) => j.nama.toUpperCase() === nama.toUpperCase() && j.id !== editingId)
    if (sudahAda) {
      notify(`❌ Nama jasa "${nama}" sudah dipakai!`, 'error')
      return
    }

    setSaving(true)
    try {
      if (editingId) {
        await ubahJasa(editingId, { nama, harga })
        notify('✅ Data jasa berhasil diubah!')
      } else {
        await tambahJasa({ nama, harga })
        notify('✅ Jasa baru berhasil ditambahkan!')
      }
      resetForm()
      setMode('list')
    } catch (err) {
      notify('❌ Gagal menyimpan ke cloud: ' + err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  async function hapus(j) {
    const ok = await confirm(`⚠️ Hapus jasa "${j.nama}"?`)
    if (!ok) return
    try {
      await hapusJasa(j.id)
      if (editingId === j.id) kembaliKeDaftar()
    } catch (err) {
      notify('❌ Gagal menghapus di cloud: ' + err.message, 'error')
    }
  }

  if (mode === 'form') {
    return (
      <div>
        <div className="form-header">
          <button className="btn-back" onClick={kembaliKeDaftar} aria-label="Kembali">←</button>
          <h1>{editingId ? '✏️ Ubah Jasa' : '➕ Tambah Jasa'}</h1>
        </div>

        <form className="card" onSubmit={submit}>
          <div className="field">
            <label>Nama Jasa</label>
            <input
              value={form.nama}
              onChange={(e) => setForm((f) => ({ ...f, nama: e.target.value }))}
              placeholder="Contoh: Ganti Oli Matic"
              autoFocus={!editingId} // cuma waktu Tambah Jasa
            />
          </div>
          <div className="field">
            <label>Harga (Rp)</label>
            <input
              type="number"
              min="0"
              value={form.harga}
              onChange={(e) => setForm((f) => ({ ...f, harga: e.target.value }))}
              placeholder="0"
            />
          </div>

          <button className="btn btn-block" type="submit" disabled={saving}>
            {saving ? 'Menyimpan…' : '✅ Simpan Jasa'}
          </button>
        </form>
      </div>
    )
  }

  return (
    <div>
      <div className="card">
        <InputHapus placeholder="🔍 Cari Nama Jasa..." value={cari} onChange={(e) => setCari(e.target.value)} />
        <div style={{ ...GRID_KARTU, marginTop: 10 }}>
          {isLoading && <p style={{ padding: 12, margin: 0, color: '#888', textAlign: 'center' }}>Memuat...</p>}
          {!isLoading && hasil.length === 0 && (
            <p style={{ padding: 12, margin: 0, color: '#888', textAlign: 'center' }}>{jasaList.length === 0 ? '📭 Belum ada jasa' : '🔍 Tidak ada yang cocok'}</p>
          )}
          {hasil.map((j) => (
            <div key={j.id} style={{ ...KARTU, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>🔧 {j.nama}</span>
              <b style={{ whiteSpace: 'nowrap' }}>{formatRupiah(j.harga || 0)}</b>
              {unlocked && (
                <>
                  <button className="btn btn-orange btn-sm" style={TOMBOL_KARTU} onClick={() => mulaiEdit(j)} title="Ubah">✏️</button>
                  <button className="btn btn-red btn-sm" style={TOMBOL_KARTU} onClick={() => hapus(j)} title="Hapus">🗑️</button>
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      {unlocked && <Fab onClick={bukaTambah} title="Tambah Jasa" />}
    </div>
  )
}
