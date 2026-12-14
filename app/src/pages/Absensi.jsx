import { useMemo, useState } from 'react'
import { useStaffQuery } from '../hooks/useStaff'
import { useAbsensiQuery, useAbsensiMutations } from '../hooks/useAbsensi'
import { useUI } from '../contexts/UIContext'
import { useAuth } from '../contexts/AuthContext'
import { hitungJamKerja } from '../lib/format'
import { JABATAN_OPTIONS as JABATAN_OPTIONS_DASAR } from '../lib/jabatanOptions'
import Fab from '../components/common/Fab'
import PilihBulan, { bulanIniISO } from '../components/common/PilihBulan'
import { GRID_KARTU, KARTU, TOMBOL_KARTU, BAR_NEMPEL } from '../components/common/gayaKartu'

const JABATAN_OPTIONS = [{ value: '', label: '🗂️ Semua' }, ...JABATAN_OPTIONS_DASAR]

const STATUS_OPTIONS = [
  { value: 'Hadir', label: '✅ Hadir' },
  { value: 'Setengah Hari', label: '⛔ ½ Hari' },
  { value: 'Izin', label: '📝 Izin' },
  { value: 'Tanpa Keterangan', label: '❌ TanpaKet' },
]

const STATUS_TAMPIL = {
  Hadir: { teks: '✅ Hadir', bg: '#dcfce7', fg: '#15803d' },
  'Setengah Hari': { teks: '⛔ ½ Hari', bg: '#ffedd5', fg: '#c2410c' },
  Izin: { teks: '📝 Izin', bg: '#f3e8ff', fg: '#7e22ce' },
  'Tanpa Keterangan': { teks: '❌ TanpaKet', bg: '#fee2e2', fg: '#b91c1c' },
}

const NAMA_HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']

function jamSekarangHHMM() {
  return new Date().toTimeString().substring(0, 5)
}

const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

export default function AbsensiPage() {
  const { data: staffList = [] } = useStaffQuery(true)
  const { data: daftarAbsensi = [], isLoading } = useAbsensiQuery(true)
  const { simpanAbsensi, hapusAbsensi } = useAbsensiMutations()
  const { notify, confirm } = useUI()
  const { profil } = useAuth()
  const pemilik = profil?.peran === 'pemilik'

  const [mode, setMode] = useState('list') // 'list' | 'form'
  const [bulanFilter, setBulanFilter] = useState(bulanIniISO) // 'YYYY-MM' — bulan yang ditampilkan di daftar
  const [tanggal, setTanggal] = useState(() => new Date().toISOString().split('T')[0])
  const [jamDatang, setJamDatang] = useState(jamSekarangHHMM)
  const [jamPulang, setJamPulang] = useState('')
  const [jabatanFilter, setJabatanFilter] = useState('')
  const [namaTerpilih, setNamaTerpilih] = useState('')
  const [arsipJabatan, setArsipJabatan] = useState(null)
  const [status, setStatus] = useState('Hadir')
  const [keterangan, setKeterangan] = useState('')
  const [barisDiedit, setBarisDiedit] = useState(null) // { tanggal, nama } kunci lama
  const [saving, setSaving] = useState(false)

  const editMode = !!barisDiedit
  const absenTanpaJam = status === 'Izin' || status === 'Tanpa Keterangan'

  const stafTerpilih = staffList.find((s) => s.nama === namaTerpilih)

  const namaOptions = useMemo(() => {
    const aktif = staffList
      .filter((s) => s.aktif && (!jabatanFilter || s.jabatan === jabatanFilter))
      .sort((a, b) => a.nama.localeCompare(b.nama))
    if (namaTerpilih && !staffList.some((s) => s.nama === namaTerpilih)) {
      aktif.push({ kode: '_arsip', nama: namaTerpilih, jabatan: arsipJabatan, arsip: true })
    }
    return aktif
  }, [staffList, jabatanFilter, namaTerpilih, arsipJabatan])

  function pilihNama(nama) {
    setNamaTerpilih(nama)
    const s = staffList.find((x) => x.nama === nama)
    if (s) setJabatanFilter(s.jabatan)
    if (!editMode) setJamPulang('')
  }

  function bukaTambah() {
    setBarisDiedit(null)
    setArsipJabatan(null)
    setTanggal(new Date().toISOString().split('T')[0])
    setJamDatang(jamSekarangHHMM())
    setJamPulang('')
    setJabatanFilter('')
    setNamaTerpilih('')
    setStatus('Hadir')
    setKeterangan('')
    setMode('form')
  }

  function kembaliKeDaftar() {
    setBarisDiedit(null)
    setArsipJabatan(null)
    setStatus('Hadir')
    setJabatanFilter('')
    setNamaTerpilih('')
    setJamPulang('')
    setKeterangan('')
    setMode('list')
  }

  function mulaiEdit(r) {
    const absen = r.status === 'Izin' || r.status === 'Tanpa Keterangan'
    setTanggal(r.tanggal)
    setJamDatang(absen ? '' : r.jamDatang || '')
    setJamPulang(absen ? '' : r.jamPulang || '')
    setJabatanFilter(r.jabatan)
    setNamaTerpilih(r.nama)
    setArsipJabatan(staffList.some((s) => s.nama === r.nama) ? null : r.jabatan)
    setStatus(r.status)
    setKeterangan(r.keterangan || '')
    setBarisDiedit({ tanggal: r.tanggal, nama: r.nama })
    setMode('form')
  }

  function ubahStatus(nilai) {
    setStatus(nilai)
    if (nilai === 'Izin' || nilai === 'Tanpa Keterangan') {
      setJamDatang('')
      setJamPulang('')
    }
  }

  async function hapus(r) {
    const ok = await confirm(`⚠️ Hapus permanen?\n📅 ${r.tanggal}\n👤 ${r.nama}`)
    if (!ok) return
    try {
      await hapusAbsensi(r.tanggal, r.nama)
      if (barisDiedit && barisDiedit.tanggal === r.tanggal && barisDiedit.nama === r.nama) kembaliKeDaftar()
    } catch (err) {
      notify('❌ Gagal menghapus di cloud: ' + err.message, 'error')
    }
  }

  function isiJamPulangSekarang() {
    const jam = jamSekarangHHMM()
    setJamPulang(jam)
    notify(`✅ Jam Pulang terisi: ${jam}\n👉 Cek Nama lalu klik SIMPAN ABSENSI`)
  }

  async function submit(e) {
    e.preventDefault()
    if (!tanggal) {
      notify('⚠️ Pilih Tanggal dulu!', 'error')
      return
    }
    if (!namaTerpilih) {
      notify('⚠️ Isi Nama Staff!', 'error')
      return
    }

    const jabatanFinal = stafTerpilih?.jabatan || arsipJabatan || jabatanFilter

    if (!barisDiedit) {
      const ada = daftarAbsensi.some((x) => x.tanggal === tanggal && x.nama === namaTerpilih)
      if (ada) {
        const ok = await confirm(`⚠️ Data untuk ${namaTerpilih} tanggal ${tanggal} sudah ada!\nIngin PERBARUI dengan yang baru?`)
        if (!ok) return
      }
    }

    const data = {
      tanggal,
      jamDatang,
      jamPulang,
      jamKerja: hitungJamKerja(jamDatang, jamPulang),
      jabatan: jabatanFinal,
      nama: namaTerpilih,
      status,
      keterangan,
      bulan: tanggal.substring(0, 7),
    }

    setSaving(true)
    try {
      await simpanAbsensi(data, barisDiedit)
      notify(
        `${barisDiedit ? '✅ Data Diperbarui!' : '✅ Absensi Disimpan!'}\n📅 ${tanggal}\n👤 ${namaTerpilih} (${jabatanFinal})\n⏰ ${jamDatang} — ${jamPulang || '—'}`,
      )
      kembaliKeDaftar()
    } catch (err) {
      notify('❌ Gagal menyimpan ke cloud: ' + err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const dataBulanIni = useMemo(
    () => daftarAbsensi.filter((x) => x.bulan === bulanFilter).sort((a, b) => b.tanggal.localeCompare(a.tanggal) || a.nama.localeCompare(b.nama)),
    [daftarAbsensi, bulanFilter],
  )
  // Dikelompokkan per tanggal (terbaru dulu) → satu judul tanggal, di bawahnya satu baris per staf.
  const perTanggal = useMemo(() => {
    const grup = []
    dataBulanIni.forEach((r) => {
      const akhir = grup[grup.length - 1]
      if (akhir && akhir.tanggal === r.tanggal) akhir.baris.push(r)
      else grup.push({ tanggal: r.tanggal, baris: [r] })
    })
    return grup
  }, [dataBulanIni])

  const rekapStaff = useMemo(() => hitungRekapPerStaff(dataBulanIni), [dataBulanIni])
  const [thn, bln] = bulanFilter.split('-')
  const labelBulan = `${NAMA_BULAN[parseInt(bln, 10) - 1]} ${thn}`

  if (mode === 'form') {
    return (
      <div>
        <div className="form-header">
          <button className="btn-back" onClick={kembaliKeDaftar} aria-label="Kembali">←</button>
          <h1>{editMode ? '✏️ Ubah Absensi' : '➕ Input Absensi'}</h1>
        </div>

        <form className="card" style={{ background: '#fff9e6', border: '2px solid #ffc107' }} onSubmit={submit}>
          <div className="field">
            <label>Tanggal</label>
            <input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} />
          </div>

          <div className="grid-2">
            <div className="field">
              <label>⏰ Jam Datang</label>
              <input
                type="time"
                value={jamDatang}
                onChange={(e) => setJamDatang(e.target.value)}
                disabled={absenTanpaJam}
              />
            </div>
            <div className="field">
              <label>🏠 Jam Pulang</label>
              <div className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
                <input
                  type="time"
                  value={jamPulang}
                  onChange={(e) => setJamPulang(e.target.value)}
                  disabled={absenTanpaJam}
                  style={{ flex: 1, minWidth: 0 }}
                />
                <button
                  type="button"
                  className="btn btn-blue btn-sm"
                  onClick={isiJamPulangSekarang}
                  disabled={absenTanpaJam}
                  title="Isi jam sekarang"
                  style={{ flexShrink: 0 }}
                >
                  🕐
                </button>
              </div>
            </div>
          </div>
          {absenTanpaJam && (
            <p style={{ fontSize: 13, color: '#856404', margin: '-8px 0 12px' }}>
              ⓘ Status "{status}" berarti tidak masuk kerja, jadi jam datang/pulang tidak diisi.
            </p>
          )}

          <div className="row">
            <div className="field" style={{ flex: '1 1 140px' }}>
              <label>💼 Jabatan</label>
              <select value={jabatanFilter} disabled={editMode} onChange={(e) => setJabatanFilter(e.target.value)}>
                {JABATAN_OPTIONS.map((j) => (
                  <option key={j.value} value={j.value}>
                    {j.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field" style={{ flex: '1 1 200px' }}>
              <label>👤 Nama Staff</label>
              <select value={namaTerpilih} disabled={editMode} onChange={(e) => pilihNama(e.target.value)}>
                <option value="">— Pilih Staff —</option>
                {namaOptions.map((s) => (
                  <option key={s.kode} value={s.nama}>
                    {s.nama} {s.arsip ? '(arsip)' : `(${s.jabatan})`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label>📌 Status</label>
            <select value={status} onChange={(e) => ubahStatus(e.target.value)}>
              {STATUS_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>📝 Keterangan</label>
            <input
              placeholder="Alasan izin atau keterangan lain..."
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
            />
          </div>

          <button className="btn btn-block" type="submit" disabled={saving}>
            {saving ? 'Menyimpan…' : '✅ SIMPAN ABSENSI'}
          </button>
        </form>
      </div>
    )
  }

  return (
    <div>
      <div style={{ ...BAR_NEMPEL, display: 'flex', justifyContent: 'center' }}>
        <PilihBulan bulan={bulanFilter} onChange={setBulanFilter} ringkas />
      </div>

      <div className="card" style={{ background: '#f0fdf4', border: '1px solid #bbf7d0' }}>
        <h3 style={{ marginTop: 0, color: '#166534' }}>📊 Ringkasan per Staff — {labelBulan}</h3>
        {!isLoading && rekapStaff.length === 0 && <p style={{ color: '#666', margin: 0 }}>📭 Belum ada data absensi bulan ini</p>}
        <div style={GRID_KARTU}>
          {rekapStaff.map((r) => (
            <div key={r.nama + '|' + r.jabatan} style={KARTU}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  <b>{r.nama}</b> <span style={{ color: '#888', fontSize: 13 }}>· {r.jabatan}</span>
                </span>
                <span style={{ fontSize: 13, whiteSpace: 'nowrap' }}>
                  <b>{r.totalHari} hari</b>
                  <span style={{ color: '#2563eb', fontWeight: 700 }}> · {r.teksJam}</span>
                </span>
              </div>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 4, fontSize: 14, fontWeight: 700 }}>
                <span style={{ color: '#15803d' }} title="Hadir">✅ {r.hadir}</span>
                <span style={{ color: '#c2410c' }} title="Setengah hari">⛔ {r.setengah}</span>
                <span style={{ color: '#7e22ce' }} title="Izin">📝 {r.izin}</span>
                <span style={{ color: '#b91c1c' }} title="Tanpa keterangan">❌ {r.tanpaKet}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>📋 Absensi Harian — {labelBulan}</h3>
        {isLoading && <p style={{ color: '#888', textAlign: 'center' }}>Memuat...</p>}
        {!isLoading && perTanggal.length === 0 && <p style={{ color: '#888', textAlign: 'center' }}>📭 Belum ada data absensi bulan ini</p>}
        {perTanggal.map((g) => (
          <div key={g.tanggal} style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#475569', padding: '4px 0', borderBottom: '2px solid #e5e7eb', marginBottom: 2 }}>
              {labelTanggal(g.tanggal)}
            </div>
            {g.baris.map((r) => (
              <BarisAbsensi key={r.tanggal + '|' + r.nama} r={r} pemilik={pemilik} onUbah={() => mulaiEdit(r)} onHapus={() => hapus(r)} />
            ))}
          </div>
        ))}
      </div>

      <Fab onClick={bukaTambah} title="Input Absensi" />
    </div>
  )
}

// '2026-12-14' → 'Senin, 14 Desember'
function labelTanggal(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  const t = new Date(y, m - 1, d)
  return `${NAMA_HARI[t.getDay()]}, ${d} ${NAMA_BULAN[m - 1]}`
}

function BarisAbsensi({ r, pemilik, onUbah, onHapus }) {
  const st = STATUS_TAMPIL[r.status] || { teks: r.status, bg: '#f3f4f6', fg: '#333' }
  const adaJam = r.jamDatang || r.jamPulang
  return (
    <div style={{ padding: '8px 0', borderBottom: '1px dashed #e5e7eb' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
        <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          <b>{r.nama}</b> <span style={{ color: '#888', fontSize: 13 }}>· {r.jabatan}</span>
        </span>
        <span className="badge" style={{ background: st.bg, color: st.fg, fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}>{st.teks}</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', marginTop: 2 }}>
        <div style={{ fontSize: 13, color: '#555', minWidth: 0 }}>
          {adaJam && (
            <>
              ⏰ <b>{r.jamDatang || '—'}</b> – <b>{r.jamPulang || '—'}</b>
              {r.jamKerja && <span style={{ color: '#2563eb', fontWeight: 700 }}> · {r.jamKerja}</span>}
            </>
          )}
          {r.keterangan && <div style={{ color: '#777', fontSize: 12, overflowWrap: 'anywhere' }}>📝 {r.keterangan}</div>}
        </div>
        {pemilik && (
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button className="btn btn-blue btn-sm" style={TOMBOL_KARTU} onClick={onUbah} title="Ubah">✏️</button>
            <button className="btn btn-red btn-sm" style={TOMBOL_KARTU} onClick={onHapus} title="Hapus">🗑️</button>
          </div>
        )}
      </div>
    </div>
  )
}

function hitungRekapPerStaff(dataBulanIni) {
  const rekap = {}
  dataBulanIni.forEach((r) => {
    const kunci = r.nama + '|' + r.jabatan
    if (!rekap[kunci]) {
      rekap[kunci] = { nama: r.nama, jabatan: r.jabatan, hadir: 0, setengah: 0, izin: 0, tanpaKet: 0, totalMenit: 0 }
    }
    if (r.status === 'Hadir') rekap[kunci].hadir++
    else if (r.status === 'Setengah Hari') rekap[kunci].setengah++
    else if (r.status === 'Izin') rekap[kunci].izin++
    else if (r.status === 'Tanpa Keterangan') rekap[kunci].tanpaKet++

    if (r.jamDatang && r.jamPulang) {
      const [j1, m1] = r.jamDatang.split(':').map(Number)
      const [j2, m2] = r.jamPulang.split(':').map(Number)
      let menit = j2 * 60 + m2 - (j1 * 60 + m1)
      if (menit < 0) menit += 24 * 60
      rekap[kunci].totalMenit += menit
    }
  })

  return Object.values(rekap)
    .sort((a, b) => a.nama.localeCompare(b.nama))
    .map((r) => {
      const totalHari = r.hadir + r.setengah + r.izin + r.tanpaKet
      const jam = Math.floor(r.totalMenit / 60)
      const menit = r.totalMenit % 60
      return { ...r, totalHari, teksJam: r.totalMenit > 0 ? `${jam}j ${menit}m` : '—' }
    })
}
