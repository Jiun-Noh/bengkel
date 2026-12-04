// Pemilih bulan: ◀ [bulan] ▶ (+ ↩️ Bulan Ini kalau lagi lihat bulan lain) — gampang digeser di HP.
// `bulan` & onChange pakai format 'YYYY-MM'. Bulan depan nggak bisa dipilih.

export function bulanIniISO() {
  const s = new Date()
  return s.getFullYear() + '-' + String(s.getMonth() + 1).padStart(2, '0')
}

// ringkas = satu baris pendek (buat bar yang nempel di atas): ↩️ jadi tombol ikon kecil.
export default function PilihBulan({ bulan, onChange, ringkas = false }) {
  const sekarang = bulanIniISO()
  const bisaMaju = bulan < sekarang
  const geser = (n) => {
    const [y, m] = bulan.split('-').map(Number)
    const t = new Date(y, m - 1 + n, 1)
    onChange(t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0'))
  }
  const tombol = { minWidth: 40, padding: '6px 10px', fontSize: 16 }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: ringkas ? 'nowrap' : 'wrap' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button type="button" className="btn btn-sm" style={tombol} onClick={() => geser(-1)} aria-label="Bulan sebelumnya">◀</button>
        <input
          type="month"
          value={bulan}
          max={sekarang}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          style={{ width: 175, fontSize: 16 }}
        />
        <button
          type="button"
          className="btn btn-sm"
          style={{ ...tombol, opacity: bisaMaju ? 1 : 0.35 }}
          onClick={() => geser(1)}
          disabled={!bisaMaju}
          aria-label="Bulan berikutnya"
        >
          ▶
        </button>
      </div>
      {bulan !== sekarang && (
        <button
          type="button"
          className="btn btn-blue btn-sm"
          style={ringkas ? tombol : undefined}
          onClick={() => onChange(sekarang)}
          aria-label="Kembali ke bulan ini"
          title="Kembali ke bulan ini"
        >
          {ringkas ? '↩️' : '↩️ Bulan Ini'}
        </button>
      )}
    </div>
  )
}
