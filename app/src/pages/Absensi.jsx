import { useMemo, useState } from 'react'
import { useStaffQuery } from '../hooks/useStaff'
import { useAbsensiQuery, useAbsensiMutations } from '../hooks/useAbsensi'
import { useRiwayatQuery } from '../hooks/useRiwayat'
import { hariIniLokal } from '../lib/belanjaStok'
import { useUI } from '../contexts/UIContext'
import { useAuth } from '../contexts/AuthContext'
import { hitungJamKerja } from '../lib/format'
import Fab from '../components/common/Fab'
import PilihBulan, { bulanIniISO } from '../components/common/PilihBulan'
import { GRID_KARTU, KARTU, TOMBOL_KARTU, BAR_NEMPEL } from '../components/common/gayaKartu'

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
  const { data: riwayat = [] } = useRiwayatQuery(true)
  const { simpanAbsensi, simpanAbsensiBanyak, hapusAbsensi } = useAbsensiMutations()
  const { notify, confirm } = useUI()
  const { profil } = useAuth()
  const pemilik = profil?.peran === 'pemilik'

  const [mode, setMode] = useState('list') // 'list' | 'form'
  const [bulanFilter, setBulanFilter] = useState(bulanIniISO) // 'YYYY-MM' — bulan yang ditampilkan di daftar
  const [tanggal, setTanggal] = useState(hariIniLokal) // tanggal lokal HP (toISOString = UTC → pagi hari jadi tanggal kemarin)
  const [jamDatang, setJamDatang] = useState(jamSekarangHHMM)
  const [jamPulang, setJamPulang] = useState('')
  const [jabatanFilter, setJabatanFilter] = useState('')
  const [namaTerpilih, setNamaTerpilih] = useState('')
  const [arsipJabatan, setArsipJabatan] = useState(null)
  const [status, setStatus] = useState('Hadir')
  const [keterangan, setKeterangan] = useState('')
  const [barisDiedit, setBarisDiedit] = useState(null) // { tanggal, nama } kunci lama
  const [saving, setSaving] = useState(false)
  const [namaTetap, setNamaTetap] = useState(false) // form dibuka dengan nama sudah ditentukan → tampil sebagai teks
  const [petunjuk, setPetunjuk] = useState('') // info di atas form (mis. dari "Lupa absen?")
  const [prosesCepat, setProsesCepat] = useState(false) // tombol Datang/Pulang lagi menyimpan

  const editMode = !!barisDiedit
  const absenTanpaJam = status === 'Izin' || status === 'Tanpa Keterangan'

  const stafTerpilih = staffList.find((s) => s.nama === namaTerpilih)

  const namaOptions = useMemo(() => {
    const aktif = staffList
      .filter((s) => s.aktif)
      .sort((a, b) => a.nama.localeCompare(b.nama))
    if (namaTerpilih && !staffList.some((s) => s.nama === namaTerpilih)) {
      aktif.push({ kode: '_arsip', nama: namaTerpilih, jabatan: arsipJabatan, arsip: true })
    }
    return aktif
  }, [staffList, namaTerpilih, arsipJabatan])

  function pilihNama(nama) {
    setNamaTerpilih(nama)
    const s = staffList.find((x) => x.nama === nama)
    if (s) setJabatanFilter(s.jabatan)
    if (!editMode) setJamPulang('')
  }

  // isi = { tanggal, nama, jabatan, jamDatang, petunjuk } (opsional) — dari kartu Hari Ini / "Lupa absen?"
  function bukaTambah(isi = {}) {
    setBarisDiedit(null)
    setArsipJabatan(null)
    setTanggal(isi.tanggal || hariIniLokal())
    setJamDatang(isi.jamDatang ?? jamSekarangHHMM())
    setJamPulang('')
    setJabatanFilter(isi.jabatan || '')
    setNamaTerpilih(isi.nama || '')
    setStatus('Hadir')
    setKeterangan('')
    setPetunjuk(isi.petunjuk || '')
    setNamaTetap(!!isi.nama)
    setMode('form')
  }

  function kembaliKeDaftar() {
    setPetunjuk('')
    setBarisDiedit(null)
    setArsipJabatan(null)
    setStatus('Hadir')
    setJabatanFilter('')
    setNamaTerpilih('')
    setJamPulang('')
    setKeterangan('')
    setMode('list')
  }

  function mulaiEdit(r, info = '') {
    setPetunjuk(info)
    setNamaTetap(true)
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

  // ===== Hari ini: catat datang / pulang sekali ketuk (jam = jam waktu tombol ditekan) =====
  const hariIni = hariIniLokal()
  const servis = useMemo(() => hitungServisPerHari(riwayat), [riwayat])
  const absenHariIni = useMemo(
    () => Object.fromEntries(daftarAbsensi.filter((a) => a.tanggal === hariIni).map((a) => [a.nama, a])),
    [daftarAbsensi, hariIni],
  )
  const stafHariIni = useMemo(
    () =>
      staffList
        .filter((s) => s.aktif && (!s.tanggalMulai || s.tanggalMulai <= hariIni) && (!s.tanggalKeluar || s.tanggalKeluar >= hariIni))
        .sort((a, b) => a.nama.localeCompare(b.nama)),
    [staffList, hariIni],
  )
  // Freelance nggak datang tiap hari → nggak ikut "Semua Datang" (dicatat satu-satu kalau datang)
  const belumDatang = stafHariIni.filter((s) => !absenHariIni[s.nama] && s.jabatan !== 'Freelance')
  const belumPulang = stafHariIni.map((s) => absenHariIni[s.nama]).filter((a) => a && sedangKerja(a))

  function dataAbsen(s, jam) {
    return { tanggal: hariIni, jamDatang: jam, jamPulang: '', jamKerja: hitungJamKerja(jam, ''), jabatan: s.jabatan, nama: s.nama, status: 'Hadir', keterangan: '', bulan: hariIni.slice(0, 7) }
  }
  function dataPulang(a, jam) {
    return { ...a, jamPulang: jam, jamKerja: hitungJamKerja(a.jamDatang, jam) }
  }
  async function jalankan(fn, pesanOk) {
    setProsesCepat(true)
    try {
      await fn()
      notify(pesanOk)
    } catch (err) {
      notify('❌ Gagal menyimpan ke cloud: ' + err.message, 'error')
    } finally {
      setProsesCepat(false)
    }
  }
  function datang(s) {
    const jam = jamSekarangHHMM()
    jalankan(() => simpanAbsensi(dataAbsen(s, jam)), `✅ ${s.nama} datang ${jam}`)
  }
  function pulang(a) {
    const jam = jamSekarangHHMM()
    jalankan(() => simpanAbsensi(dataPulang(a, jam)), `🏠 ${a.nama} pulang ${jam}`)
  }
  async function semuaDatang() {
    const jam = jamSekarangHHMM()
    const ok = await confirm(`✅ Catat DATANG jam ${jam} untuk ${belumDatang.length} orang?\n${belumDatang.map((s) => '• ' + s.nama).join('\n')}\n\nYang izin / belum datang: jangan ikut — catat sendiri lewat ⋯`)
    if (!ok) return
    jalankan(() => simpanAbsensiBanyak(belumDatang.map((s) => dataAbsen(s, jam))), `✅ ${belumDatang.length} orang datang ${jam}`)
  }
  async function semuaPulang() {
    const jam = jamSekarangHHMM()
    const ok = await confirm(`🏠 Catat PULANG jam ${jam} untuk ${belumPulang.length} orang?\n${belumPulang.map((a) => '• ' + a.nama).join('\n')}`)
    if (!ok) return
    jalankan(() => simpanAbsensiBanyak(belumPulang.map((a) => dataPulang(a, jam))), `🏠 ${belumPulang.length} orang pulang ${jam}`)
  }

  // ===== "Lupa absen?" di bulan yang dipilih (sebelum hari ini) =====
  //  • mekanik yang tercatat di transaksi tapi nggak ada absensinya hari itu
  //  • sudah datang tapi jam pulang kosong
  const lupa = useMemo(() => {
    const namaStaf = Object.fromEntries(staffList.map((s) => [kunciNama(s.nama), s]))
    const adaAbsen = new Set(daftarAbsensi.map((a) => a.tanggal + '|' + kunciNama(a.nama)))
    const tanpaAbsen = []
    Object.entries(servis).forEach(([tgl, perNama]) => {
      if (tgl.slice(0, 7) !== bulanFilter || tgl >= hariIni) return
      Object.entries(perNama).forEach(([kunci, info]) => {
        const s = namaStaf[kunci]
        if (s && !adaAbsen.has(tgl + '|' + kunci)) tanpaAbsen.push({ tanggal: tgl, staf: s, ...info })
      })
    })
    const tanpaPulang = daftarAbsensi
      .filter((a) => a.bulan === bulanFilter && a.tanggal < hariIni && sedangKerja(a))
      .map((a) => ({ a, terakhir: servis[a.tanggal]?.[kunciNama(a.nama)]?.terakhir }))
    const urut = (x, y) => y.tanggal.localeCompare(x.tanggal)
    return { tanpaAbsen: tanpaAbsen.sort(urut), tanpaPulang: tanpaPulang.sort((x, y) => urut(x.a, y.a)) }
  }, [servis, staffList, daftarAbsensi, bulanFilter, hariIni])

  if (mode === 'form') {
    return (
      <div>
        <div className="form-header">
          <button className="btn-back" onClick={kembaliKeDaftar} aria-label="Kembali">←</button>
          <h1>{editMode ? '✏️ Ubah Absensi' : '➕ Input Absensi'}</h1>
        </div>

        <form className="card" style={{ background: '#fff9e6', border: '2px solid #ffc107' }} onSubmit={submit}>
          {petunjuk && (
            <p style={{ margin: '0 0 12px', padding: '8px 10px', background: '#fff', border: '1px solid #fcd34d', borderRadius: 8, fontSize: 13, color: '#92400e' }}>
              ⓘ {petunjuk}
            </p>
          )}
          {/* Siapa */}
          {namaTetap ? (
            <div style={{ fontSize: 16, marginBottom: 12 }}>
              👤 <b>{namaTerpilih}</b>{' '}
              <span style={{ color: '#888', fontSize: 13 }}>· {stafTerpilih?.jabatan || arsipJabatan || jabatanFilter}{!stafTerpilih && ' (arsip)'}</span>
            </div>
          ) : (
            <div className="field">
              <label>👤 Nama Staff</label>
              <select value={namaTerpilih} onChange={(e) => pilihNama(e.target.value)}>
                <option value="">— Pilih Staff —</option>
                {namaOptions.map((s) => (
                  <option key={s.kode} value={s.nama}>
                    {s.nama} {s.arsip ? '(arsip)' : `(${s.jabatan})`}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Status: alasan paling sering buka form ini (izin / ½ hari) → paling atas, sekali ketuk */}
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 12 }} role="radiogroup" aria-label="Status">
            {STATUS_OPTIONS.map((o) => {
              const dipilih = status === o.value
              const w = STATUS_TAMPIL[o.value]
              return (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={dipilih}
                  onClick={() => ubahStatus(o.value)}
                  style={{
                    borderRadius: 999, padding: '6px 8px', minHeight: 36, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap',
                    border: '1.5px solid ' + (dipilih ? w.fg : '#e5e7eb'), background: dipilih ? w.bg : 'white', color: dipilih ? w.fg : '#475569', fontWeight: dipilih ? 700 : 400,
                  }}
                >
                  {o.label}
                </button>
              )
            })}
          </div>

          <div className="field">
            <label>📅 Tanggal</label>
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

      <KartuHariIni
        hariIni={hariIni}
        staf={stafHariIni}
        absen={absenHariIni}
        servisHariIni={servis[hariIni] || {}}
        belumDatang={belumDatang}
        belumPulang={belumPulang}
        sibuk={prosesCepat}
        pemilik={pemilik}
        onDatang={datang}
        onPulang={pulang}
        onSemuaDatang={semuaDatang}
        onSemuaPulang={semuaPulang}
        onLainnya={(s) => {
          const a = absenHariIni[s.nama]
          if (a) mulaiEdit(a)
          else bukaTambah({ nama: s.nama, jabatan: s.jabatan, petunjuk: 'Izin / ½ hari / jam lain? Atur Status & jamnya di sini.' })
        }}
      />

      <LupaAbsen
        lupa={lupa}
        pemilik={pemilik}
        onCatat={(x) =>
          bukaTambah({
            tanggal: x.tanggal,
            nama: x.staf.nama,
            jabatan: x.staf.jabatan,
            jamDatang: '',
            petunjuk: `${x.staf.nama} mengerjakan ${x.jumlah} servis tanggal ${labelTanggal(x.tanggal)} (${x.pertama === x.terakhir ? `jam ${x.pertama}` : `pertama ${x.pertama}, terakhir ${x.terakhir}`}) tapi belum absen. Isi jam datang & pulang yang sebenarnya.`,
          })
        }
        onIsiPulang={(x) =>
          mulaiEdit(x.a, `Jam pulang ${x.a.nama} tanggal ${labelTanggal(x.a.tanggal)} belum diisi.${x.terakhir ? ` Servis terakhir hari itu jam ${x.terakhir}.` : ''}`)
        }
      />

      <div className="card" style={{ background: '#f0fdf4', border: '1px solid #bbf7d0' }}>
        <h3 style={{ marginTop: 0, color: '#166534' }}>📊 Ringkasan per Staff</h3>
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
        <h3 style={{ marginTop: 0 }}>📋 Absensi Harian</h3>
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

      <Fab onClick={() => bukaTambah()} title="Input Absensi" />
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

// Sudah datang (Hadir / ½ hari) tapi jam pulang belum diisi
function sedangKerja(a) {
  return (a.status === 'Hadir' || a.status === 'Setengah Hari') && !!a.jamDatang && !a.jamPulang
}

const kunciNama = (n) => (n || '').trim().toUpperCase()

// { 'YYYY-MM-DD': { NAMA: { jumlah, pertama: 'HH:MM', terakhir: 'HH:MM' } } } dari mekanik di transaksi
// (tgl transaksi: "DD/MM/YYYY HH:MM"). Satu transaksi dikerjakan berdua → dihitung untuk masing-masing.
function hitungServisPerHari(riwayat) {
  const hasil = {}
  riwayat.forEach((r) => {
    const [tgl, jam = ''] = (r.tgl || '').split(' ')
    const p = tgl.split('/')
    if (p.length !== 3) return
    const iso = `${p[2]}-${p[1].padStart(2, '0')}-${p[0].padStart(2, '0')}`
    const hhmm = jam.slice(0, 5)
    const nama = r.mekanikItems?.length ? r.mekanikItems.map((m) => m.nama) : (r.namaMekanik || '').split(',')
    new Set(nama.map(kunciNama).filter((x) => x && x !== '-')).forEach((k) => {
      const hari = (hasil[iso] ||= {})
      const x = (hari[k] ||= { jumlah: 0, pertama: hhmm, terakhir: hhmm })
      x.jumlah += 1
      if (hhmm && (!x.pertama || hhmm < x.pertama)) x.pertama = hhmm
      if (hhmm > x.terakhir) x.terakhir = hhmm
    })
  })
  return hasil
}

// Kartu "Hari Ini": semua staf aktif, datang/pulang sekali ketuk. Jam = jam waktu tombol ditekan
// (salah jam? ubah lewat ⋯). Mekanik yang sudah ada servis tapi belum absen ditandai ⚠️.
function KartuHariIni({ hariIni, staf, absen, servisHariIni, belumDatang, belumPulang, sibuk, pemilik, onDatang, onPulang, onSemuaDatang, onSemuaPulang, onLainnya }) {
  if (staf.length === 0) return null
  const tombolBesar = { padding: '6px 10px', minHeight: 34, fontSize: 13, whiteSpace: 'nowrap' }
  return (
    <div className="card" style={{ border: '2px solid #93c5fd', background: '#f8fbff' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
        <h3 style={{ margin: 0, fontSize: 16 }}>🗓️ Hari Ini <span style={{ fontWeight: 400, color: '#64748b', fontSize: 13 }}>· {labelTanggal(hariIni)}</span></h3>
        <div style={{ display: 'flex', gap: 6 }}>
          {belumDatang.length > 0 && (
            <button type="button" className="btn btn-sm" style={tombolBesar} disabled={sibuk} onClick={onSemuaDatang}>
              ✅ Semua Datang ({belumDatang.length})
            </button>
          )}
          {belumPulang.length > 0 && (
            <button type="button" className="btn btn-blue btn-sm" style={tombolBesar} disabled={sibuk} onClick={onSemuaPulang}>
              🏠 Semua Pulang ({belumPulang.length})
            </button>
          )}
        </div>
      </div>
      {staf.map((s) => {
        const a = absen[s.nama]
        const sv = servisHariIni[kunciNama(s.nama)]
        const st = a ? STATUS_TAMPIL[a.status] || { teks: a.status, bg: '#f3f4f6', fg: '#333' } : null
        const bolehLainnya = !a || pemilik // ubah data yang sudah ada = pemilik (sama seperti ✏️ di daftar)
        return (
          <div key={s.kode || s.nama} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 0', borderTop: '1px solid #e5e7eb' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ overflowWrap: 'anywhere' }}>
                <b>{s.nama}</b> <span style={{ color: '#888', fontSize: 12 }}>· {s.jabatan}</span>
              </div>
              <div style={{ fontSize: 12, color: '#555', marginTop: 1 }}>
                {a ? (
                  <>
                    <span className="badge" style={{ background: st.bg, color: st.fg, fontSize: 11, padding: '1px 6px', marginRight: 4 }}>{st.teks}</span>
                    {a.jamDatang && (
                      <>
                        ⏰ <b>{a.jamDatang.slice(0, 5)}</b> – <b>{a.jamPulang ? a.jamPulang.slice(0, 5) : '…'}</b>
                      </>
                    )}
                    {a.keterangan && <span style={{ color: '#777' }}> · {a.keterangan}</span>}
                  </>
                ) : sv ? (
                  <span style={{ color: '#c2410c', fontWeight: 700 }}>⚠️ Belum absen · {sv.jumlah} servis (pertama {sv.pertama})</span>
                ) : (
                  <span style={{ color: '#94a3b8' }}>{s.jabatan === 'Freelance' ? 'Belum datang (freelance)' : 'Belum absen'}</span>
                )}
              </div>
            </div>
            {!a && (
              <button type="button" className="btn btn-sm" style={tombolBesar} disabled={sibuk} onClick={() => onDatang(s)}>
                ✅ Datang
              </button>
            )}
            {a && sedangKerja(a) && (
              <button type="button" className="btn btn-blue btn-sm" style={tombolBesar} disabled={sibuk} onClick={() => onPulang(a)}>
                🏠 Pulang
              </button>
            )}
            {bolehLainnya && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ ...TOMBOL_KARTU, padding: '4px 8px' }}
                disabled={sibuk}
                onClick={() => onLainnya(s)}
                title={a ? 'Ubah jam / status' : 'Izin, ½ hari, atau jam lain'}
                aria-label={'Lainnya ' + s.nama}
              >
                ⋯
              </button>
            )}
          </div>
        )
      })}
      <p style={{ fontSize: 11, color: '#94a3b8', margin: '6px 0 0' }}>ⓘ Jam = saat ditekan. Salah? Ubah lewat ⋯</p>
    </div>
  )
}

// "Lupa absen?" — servis tanpa absensi & absensi tanpa jam pulang (bulan yang dipilih, sebelum hari ini)
const MAKS_LUPA = 3 // sisanya lewat "▼ Lihat semua"

function LupaAbsen({ lupa, pemilik, onCatat, onIsiPulang }) {
  const [semua, setSemua] = useState(false)
  const total = lupa.tanpaAbsen.length + lupa.tanpaPulang.length
  if (total === 0) return null
  // Dipotong bareng: yang belum absen dulu, lalu yang belum isi jam pulang
  const tanpaAbsen = semua ? lupa.tanpaAbsen : lupa.tanpaAbsen.slice(0, MAKS_LUPA)
  const tanpaPulang = semua ? lupa.tanpaPulang : lupa.tanpaPulang.slice(0, Math.max(0, MAKS_LUPA - tanpaAbsen.length))
  const baris = { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderTop: '1px solid #fde68a', fontSize: 13 }
  return (
    <div className="card" style={{ background: '#fffbeb', border: '1px solid #fcd34d' }}>
      <h3 style={{ marginTop: 0, fontSize: 15, color: '#92400e' }}>⚠️ Lupa absen? ({total})</h3>
      {tanpaAbsen.map((x) => (
        <div key={'a' + x.tanggal + x.staf.nama} style={baris}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <b>{x.staf.nama}</b> — {labelTanggal(x.tanggal)}
            <br />
            <small style={{ color: '#92400e' }}>
              {x.jumlah} servis ({x.pertama === x.terakhir ? `jam ${x.pertama}` : `${x.pertama}–${x.terakhir}`}) tapi belum absen
            </small>
          </span>
          <button type="button" className="btn btn-sm" style={TOMBOL_KARTU} onClick={() => onCatat(x)}>➕ Catat</button>
        </div>
      ))}
      {tanpaPulang.map((x) => (
        <div key={'p' + x.a.tanggal + x.a.nama} style={baris}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <b>{x.a.nama}</b> — {labelTanggal(x.a.tanggal)}
            <br />
            <small style={{ color: '#92400e' }}>
              Datang {x.a.jamDatang?.slice(0, 5)}, jam pulang kosong{x.terakhir ? ` · servis terakhir ${x.terakhir}` : ''}
            </small>
          </span>
          {pemilik && <button type="button" className="btn btn-blue btn-sm" style={TOMBOL_KARTU} onClick={() => onIsiPulang(x)}>✏️ Isi</button>}
        </div>
      ))}
      {total > MAKS_LUPA && (
        <button
          type="button"
          onClick={() => setSemua((v) => !v)}
          style={{ background: 'none', border: 'none', padding: '6px 0 0', minHeight: 0, color: '#92400e', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
        >
          {semua ? '▲ Tutup' : `▼ Lihat semua (${total})`}
        </button>
      )}
    </div>
  )
}
