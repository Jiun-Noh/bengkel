// Gaya daftar kartu yang dipakai bareng (Katalog, Staff, Absensi):
// 1 kolom di HP, otomatis 2 kolom di layar lebar (PC/tablet).
export const GRID_KARTU = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 330px), 1fr))', gap: 8 }
export const KARTU = { border: '1px solid #e5e7eb', borderRadius: 10, padding: '10px 12px', background: 'white', minWidth: 0 }
export const TOMBOL_KARTU = { padding: '4px 10px', minHeight: 32 }

// Bar yang nempel di bawah header waktu di-scroll (mis. pemilih bulan).
export const BAR_NEMPEL = {
  position: 'sticky', top: 'var(--tinggi-header, 0px)', zIndex: 9,
  margin: '-14px -12px 12px', padding: '8px 12px',
  background: 'rgba(255,255,255,0.97)', borderBottom: '1px solid #e5e7eb', boxShadow: '0 2px 6px rgba(0,0,0,0.06)',
}
