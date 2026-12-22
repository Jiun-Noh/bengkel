import { useEffect, useMemo, useState } from 'react'
import { useStaffQuery, useStaffMutations, generateKodeStaffBaru } from '../hooks/useStaff'
import { useAbsensiQuery } from '../hooks/useAbsensi'
import { useUI } from '../contexts/UIContext'
import { useAuth } from '../contexts/AuthContext'
import { kapitalNama } from '../lib/format'
import { JABATAN_OPTIONS } from '../lib/jabatanOptions'
import { cetakSuratStaff } from '../lib/cetakSurat'
import Fab from '../components/common/Fab'
import { GRID_KARTU, KARTU, TOMBOL_KARTU } from '../components/common/gayaKartu'
import InputHapus from '../components/common/InputHapus'

const FORM_KOSONG = {
  nama: '',
  jabatan: 'Mekanik',
  aktif: true,
  tanggalMulai: '',
  tanggalKeluar: '',
  gajiPokok: '',
  uangMakan: '',
  uangBensin: '',
  uangLemburPerJam: '10000',
  persenBagiHasil: '8',
  persenBagiHasilBersama: '20',
  nominalTelatPerMenit: '1000',
  nominalMangkir: '50000',
}

export default function StaffPage() {
  const { data: staffList = [], isLoading } = useStaffQuery(true)
  const { data: daftarAbsensi = [] } = useAbsensiQuery(true)
  const { simpanStaff, hapusStaff } = useStaffMutations()
  const { notify, confirm } = useUI()
  const { profil } = useAuth()
  const pemilik = profil?.peran === 'pemilik'

  const [mode, setMode] = useState('list') // 'list' | 'form'
  const [editingKode, setEditingKode] = useState(null)
  const [form, setForm] = useState(FORM_KOSONG)
  const [kodeBaru, setKodeBaru] = useState('')
  const [cari, setCari] = useState('')
  const [saving, setSaving] = useState(false)

  // Kode auto-generate hanya saat menambah staff baru, bukan saat sedang mengedit
  useEffect(() => {
    if (!editingKode) setKodeBaru(generateKodeStaffBaru(staffList))
  }, [staffList, editingKode])

  const kodeTampil = editingKode || kodeBaru

  const hasil = useMemo(() => {
    const kata = cari.trim().toUpperCase()
    if (!kata) return staffList
    return staffList.filter((s) => s.kode.toUpperCase().includes(kata) || s.nama.toUpperCase().includes(kata))
  }, [staffList, cari])

  function resetForm() {
    setEditingKode(null)
    setForm(FORM_KOSONG)
  }

  function bukaTambah() {
    resetForm()
    setMode('form')
  }

  function mulaiEdit(s) {
    setEditingKode(s.kode)
    setForm({
      nama: s.nama,
      jabatan: s.jabatan,
      aktif: s.aktif,
      tanggalMulai: s.tanggalMulai || '',
      tanggalKeluar: s.tanggalKeluar || '',
      gajiPokok: s.gajiPokok || '',
      uangMakan: s.uangMakan || '',
      uangBensin: s.uangBensin || '',
      uangLemburPerJam: s.uangLemburPerJam || 10000,
      persenBagiHasil: s.persenBagiHasil ?? 8,
      persenBagiHasilBersama: s.persenBagiHasilBersama ?? 20,
      nominalTelatPerMenit: s.nominalTelatPerMenit ?? 1000,
      nominalMangkir: s.nominalMangkir ?? 50000,
    })
    setMode('form')
  }

  function ubahJabatan(jabatan) {
    setForm((f) => ({
      ...f,
      jabatan,
      gajiPokok: jabatan === 'Freelance' && !f.gajiPokok ? '100000' : f.gajiPokok,
    }))
  }

  function kembaliKeDaftar() {
    resetForm()
    setMode('list')
  }

  async function submit(e) {
    e.preventDefault()
    const nama = form.nama.trim()
    if (!nama) {
      notify('⚠️ Isi Nama Staff!', 'error')
      return
    }
    setSaving(true)
    try {
      await simpanStaff({
        kode: kodeTampil,
        nama,
        jabatan: form.jabatan,
        aktif: form.aktif,
        tanggal_mulai: form.tanggalMulai || null,
        tanggal_keluar: form.tanggalKeluar || null,
        gaji_pokok: parseInt(form.gajiPokok, 10) || 0,
        uang_makan: parseInt(form.uangMakan, 10) || 0,
        uang_bensin: parseInt(form.uangBensin, 10) || 0,
        uang_lembur_per_jam: parseInt(form.uangLemburPerJam, 10) || 10000,
        persen_bagi_hasil: parseInt(form.persenBagiHasil, 10) || 0,
        persen_bagi_hasil_bersama: parseFloat(form.persenBagiHasilBersama) || 0,
        nominal_telat_per_menit: parseInt(form.nominalTelatPerMenit, 10) || 0,
        nominal_mangkir: parseInt(form.nominalMangkir, 10) || 0,
      })
      notify(editingKode ? '✅ Data staff berhasil diubah!' : `✅ Staff baru berhasil ditambahkan!\nKode: ${kodeTampil}`)
      resetForm()
      setMode('list')
    } catch (err) {
      notify('❌ Gagal menyimpan ke cloud: ' + err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  async function hapus(kode) {
    const ok = await confirm(`⚠️ Hapus staff ${kode}?\n(Data absensi lama tidak akan ikut terhapus)`)
    if (!ok) return
    try {
      await hapusStaff(kode)
      if (editingKode === kode) kembaliKeDaftar()
    } catch (err) {
      notify('❌ Gagal menghapus di cloud: ' + err.message, 'error')
    }
  }

  if (mode === 'form') {
    return (
      <div>
        <div className="form-header">
          <button className="btn-back" onClick={kembaliKeDaftar} aria-label="Kembali">←</button>
          <h1>{editingKode ? '✏️ Ubah Staff' : '➕ Tambah Staff'}</h1>
        </div>

        <form className="card" onSubmit={submit}>
          <div className="field">
            <label>Kode Staff</label>
            <input value={kodeTampil} readOnly disabled />
          </div>
          <div className="field">
            <label>Nama Staff</label>
            <input
              placeholder="Nama Lengkap"
              value={form.nama}
              onChange={(e) => setForm((f) => ({ ...f, nama: kapitalNama(e.target.value) }))}
              autoFocus={!editingKode} // Tambah → langsung ketik nama; Ubah → jangan (keyboard HP nutup form)
            />
          </div>
          <div className="field">
            <label>Jabatan</label>
            <select value={form.jabatan} onChange={(e) => ubahJabatan(e.target.value)}>
              {JABATAN_OPTIONS.map((j) => (
                <option key={j.value} value={j.value}>
                  {j.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Status</label>
            <select
              value={form.aktif ? '1' : '0'}
              onChange={(e) => setForm((f) => ({ ...f, aktif: e.target.value === '1' }))}
            >
              <option value="1">✅ Aktif</option>
              <option value="0">🚫 Nonaktif</option>
            </select>
          </div>

          {form.jabatan !== 'Freelance' && (
            <>
              <div className="field">
                <label>📅 Tanggal Mulai Kerja</label>
                <input
                  type="date"
                  value={form.tanggalMulai}
                  onChange={(e) => setForm((f) => ({ ...f, tanggalMulai: e.target.value }))}
                />
              </div>
              <div className="field">
                <label>🚪 Tanggal Keluar</label>
                <input
                  type="date"
                  value={form.tanggalKeluar}
                  onChange={(e) => setForm((f) => ({ ...f, tanggalKeluar: e.target.value }))}
                />
              </div>
              <p style={{ fontSize: 12, color: '#888', marginTop: -8 }}>
                ⓘ Dipakai untuk mengisi tanggal di surat pengalaman kerja / keterangan magang. Kosongkan Tanggal Keluar jika masih aktif bekerja.
              </p>
            </>
          )}

          {form.jabatan === 'Magang' ? (
            <>
              <div className="field">
                <label>🍽️ Uang Makan / Bulan (Rp)</label>
                <input
                  type="number"
                  min="0"
                  value={form.uangMakan}
                  onChange={(e) => setForm((f) => ({ ...f, uangMakan: e.target.value }))}
                  placeholder="0"
                />
              </div>
              <div className="field">
                <label>🛵 Uang Bensin / Bulan (Rp)</label>
                <input
                  type="number"
                  min="0"
                  value={form.uangBensin}
                  onChange={(e) => setForm((f) => ({ ...f, uangBensin: e.target.value }))}
                  placeholder="0"
                />
              </div>
            </>
          ) : form.jabatan === 'Freelance' ? (
            <div className="field">
              <label>💰 Gaji Harian (Rp)</label>
              <input
                type="number"
                min="0"
                value={form.gajiPokok}
                onChange={(e) => setForm((f) => ({ ...f, gajiPokok: e.target.value }))}
                placeholder="100000"
              />
              <p style={{ fontSize: 12, color: '#888', marginTop: 4 }}>
                ⓘ Freelance dibayar per hari hadir (gaji harian × jumlah hari hadir), bukan gaji bulanan tetap.
              </p>
            </div>
          ) : (
            <div className="field">
              <label>💰 Gaji Pokok / Bulan (Rp)</label>
              <input
                type="number"
                min="0"
                value={form.gajiPokok}
                onChange={(e) => setForm((f) => ({ ...f, gajiPokok: e.target.value }))}
                placeholder="0"
              />
            </div>
          )}
          <p style={{ fontSize: 12, color: '#888', marginTop: -8 }}>
            ⓘ Dipakai untuk hitung slip gaji bulanan di Laporan (Mode Pemilik). Boleh dikosongkan/0 dulu, isi kapan saja.
          </p>

          <div className="field">
            <label>⏱️ Uang Lembur / Jam (Rp)</label>
            <input
              type="number"
              min="0"
              value={form.uangLemburPerJam}
              onChange={(e) => setForm((f) => ({ ...f, uangLemburPerJam: e.target.value }))}
              placeholder="10000"
            />
            <p style={{ fontSize: 12, color: '#888', marginTop: 4 }}>
              ⓘ Tarif per jam saat lembur. Bawaannya Rp 10.000, bisa diubah per staf.
            </p>
          </div>

          {form.jabatan === 'Freelance' ? (
            <p style={{ fontSize: 12, color: '#888', marginTop: -8, marginBottom: 12 }}>
              ⓘ Freelance tidak kena denda telat/mangkir — hari mangkir memang sudah tidak dibayar sama sekali (dihitung dari hari hadir), jadi denda tambahan tidak berlaku buat jabatan ini.
            </p>
          ) : (
            <>
              <div className="field">
                <label>⏰ Denda Telat / Menit (Rp)</label>
                <input
                  type="number"
                  min="0"
                  value={form.nominalTelatPerMenit}
                  onChange={(e) => setForm((f) => ({ ...f, nominalTelatPerMenit: e.target.value }))}
                  placeholder="1000"
                />
                <p style={{ fontSize: 12, color: '#888', marginTop: 4 }}>
                  ⓘ Denda per menit keterlambatan (dihitung dari jam masuk standar di Laporan). Bawaannya Rp 1.000.
                  Potongan per hari dibatasi maksimal sebesar Denda Mangkir di bawah.
                </p>
              </div>

              <div className="field">
                <label>🚫 Denda Mangkir / Hari (Rp)</label>
                <input
                  type="number"
                  min="0"
                  value={form.nominalMangkir}
                  onChange={(e) => setForm((f) => ({ ...f, nominalMangkir: e.target.value }))}
                  placeholder="50000"
                />
                <p style={{ fontSize: 12, color: '#888', marginTop: 4 }}>
                  ⓘ Denda per hari Tanpa Keterangan (mangkir). Bawaannya Rp 50.000.
                </p>
              </div>
            </>
          )}

          {form.jabatan !== 'Magang' && form.jabatan !== 'Kasir' && (
            <div className="field">
              <label>💼 % Bagi Hasil Jasa (Solo)</label>
              <input
                type="number"
                min="0"
                max="40"
                value={form.persenBagiHasil}
                onChange={(e) => setForm((f) => ({ ...f, persenBagiHasil: e.target.value }))}
                placeholder="8"
              />
              <p style={{ fontSize: 12, color: '#888', marginTop: 4 }}>
                ⓘ Persentase komisi dari jasa yang dilayani staf ini SENDIRIAN. Maksimal 40% (sesuai kesepakatan dengan pemilik).
              </p>
            </div>
          )}

          {form.jabatan !== 'Magang' && form.jabatan !== 'Kasir' && (
            <div className="field">
              <label>🤝 % Bagi Hasil Jasa (Bersama)</label>
              <input
                type="number"
                min="0"
                max="40"
                step="0.1"
                value={form.persenBagiHasilBersama}
                onChange={(e) => setForm((f) => ({ ...f, persenBagiHasilBersama: e.target.value }))}
                placeholder="20"
              />
              <p style={{ fontSize: 12, color: '#888', marginTop: 4 }}>
                ⓘ Persentase komisi saat staf ini mengerjakan transaksi BERSAMA mekanik lain. Angka ini otomatis muncul di Transaksi dan tidak bisa diubah kasir. Kalau total semua mekanik di satu transaksi lebih dari 40%, otomatis diskalakan proporsional ke 40%.
              </p>
            </div>
          )}

          <button className="btn btn-block" type="submit" disabled={saving}>
            {saving ? 'Menyimpan…' : '✅ Simpan Staff'}
          </button>
        </form>
      </div>
    )
  }

  return (
    <div>
      <div className="card">
        <h2>📋 Daftar Staff</h2>
        <InputHapus placeholder="🔍 Cari Kode / Nama Staff..." value={cari} onChange={(e) => setCari(e.target.value)} />
        <div style={{ ...GRID_KARTU, marginTop: 10 }}>
          {isLoading && <p style={{ padding: 12, margin: 0, color: '#888', textAlign: 'center' }}>Memuat...</p>}
          {!isLoading && hasil.length === 0 && (
            <p style={{ padding: 12, margin: 0, color: '#888', textAlign: 'center' }}>{staffList.length === 0 ? '📭 Belum ada staff' : '🔍 Tidak ada yang cocok'}</p>
          )}
          {hasil.map((s) => (
            <div key={s.kode} style={{ ...KARTU, background: s.aktif ? 'white' : '#f9fafb' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                <b style={{ minWidth: 0, overflowWrap: 'anywhere', color: s.aktif ? undefined : '#9ca3af' }}>{s.nama}</b>
                <span
                  className="badge"
                  style={{ background: s.aktif ? '#dcfce7' : '#f3f4f6', color: s.aktif ? '#15803d' : '#6b7280', fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}
                >
                  {s.aktif ? '✅ Aktif' : '🚫 Nonaktif'}
                </span>
              </div>
              <div style={{ fontSize: 13, color: '#666', marginTop: 2 }}>
                {s.kode} · {s.jabatan}
              </div>
              {pemilik && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 6 }}>
                  <button
                    className="btn btn-blue btn-sm"
                    style={TOMBOL_KARTU}
                    onClick={() => cetakSuratStaff(s, daftarAbsensi)}
                    title={s.jabatan === 'Magang' ? 'Cetak Surat Keterangan Magang' : 'Cetak Surat Pengalaman Kerja'}
                  >
                    🖨️
                  </button>
                  <button className="btn btn-orange btn-sm" style={TOMBOL_KARTU} onClick={() => mulaiEdit(s)} title="Ubah">✏️</button>
                  <button className="btn btn-red btn-sm" style={TOMBOL_KARTU} onClick={() => hapus(s.kode)} title="Hapus">🗑️</button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {pemilik && <Fab onClick={bukaTambah} title="Tambah Staff" />}
    </div>
  )
}
