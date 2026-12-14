import { useState } from 'react'

// Filter periode Dari~Sampai + tombol pintas (Hari Ini, Kemarin, 7 Hari, Bulan Ini, Bulan Lalu, Semua).
// Tombol cuma mengisi Dari/Sampai — tanggal tetap bisa dipilih manual (📅 Atur) buat periode bebas.

function iso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function daftarPintas() {
  const h = new Date()
  const y = h.getFullYear()
  const m = h.getMonth()
  const d = h.getDate()
  return [
    ['Hari Ini', iso(h), iso(h)],
    ['Kemarin', iso(new Date(y, m, d - 1)), iso(new Date(y, m, d - 1))],
    ['7 Hari', iso(new Date(y, m, d - 6)), iso(h)],
    ['Bulan Ini', iso(new Date(y, m, 1)), iso(h)],
    ['Bulan Lalu', iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))],
    ['Semua', '', ''],
  ]
}

const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

// Label singkat periode buat baris ringkasan: '14 Des', '1–15 Des', '28 Nov – 3 Des', 'Semua periode'.
export function labelPeriode(dari, sampai) {
  if (!dari && !sampai) return 'Semua periode'
  const urai = (t) => {
    const [y, m, d] = t.split('-').map(Number)
    return { y, m, d }
  }
  const fmt = (x, tahun) => `${x.d} ${BULAN_PENDEK[x.m - 1]}${tahun ? ' ' + x.y : ''}`
  if (!dari) return `s/d ${fmt(urai(sampai))}`
  if (!sampai) return `sejak ${fmt(urai(dari))}`
  const a = urai(dari)
  const b = urai(sampai)
  const bedaTahun = a.y !== b.y || a.y !== new Date().getFullYear()
  if (dari === sampai) return fmt(a, bedaTahun)
  if (a.y === b.y && a.m === b.m) return `${a.d}–${fmt(b, bedaTahun)}`
  return `${fmt(a, bedaTahun)} – ${fmt(b, bedaTahun)}`
}

// Versi ringkas buat HP: tombol pintas satu baris (bisa digeser ke samping). Tanggal manual cuma
// muncul kalau tekan "📅 Atur" (atau periodenya memang bukan salah satu tombol pintas).
export default function FilterPeriode({ dari, sampai, onChange }) {
  const pintas = daftarPintas()
  const cocokPintas = pintas.some(([, d, s]) => dari === d && sampai === s)
  const [atur, setAtur] = useState(false)
  const tampilTanggal = atur || !cocokPintas
  const chip = (aktif) => ({
    flexShrink: 0, border: 'none', borderRadius: 999, padding: '6px 12px', minHeight: 34, fontSize: 13, cursor: 'pointer',
    background: aktif ? '#2563eb' : '#e5e7eb', color: aktif ? 'white' : '#334155', fontWeight: aktif ? 700 : 500,
  })
  return (
    <>
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginTop: 8, paddingBottom: 2, scrollbarWidth: 'none' }}>
        {pintas.map(([label, d, s]) => (
          <button
            key={label}
            type="button"
            style={chip(!tampilTanggal && dari === d && sampai === s)}
            onClick={() => {
              setAtur(false)
              onChange(d, s)
            }}
          >
            {label}
          </button>
        ))}
        <button type="button" style={chip(tampilTanggal)} onClick={() => setAtur((v) => !v || !cocokPintas)}>
          📅 Atur
        </button>
      </div>
      {tampilTanggal && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          <input type="date" value={dari} onChange={(e) => onChange(e.target.value, sampai)} style={{ flex: '1 1 130px', minWidth: 0 }} aria-label="Dari tanggal" />
          <span style={{ color: '#666' }}>–</span>
          <input type="date" value={sampai} onChange={(e) => onChange(dari, e.target.value)} style={{ flex: '1 1 130px', minWidth: 0 }} aria-label="Sampai tanggal" />
        </div>
      )}
    </>
  )
}
