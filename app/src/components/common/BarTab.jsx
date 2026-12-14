// Bar tab di dalam halaman (mis. Transaksi: Input / Riwayat, Katalog: Barang / Jasa / Pembelian).
// Nempel di bawah header waktu di-scroll, jadi pindah tab nggak perlu gulir balik ke atas.
// daftar: [{ kunci, label, tanda? }] — `tanda` (angka / teks pendek) tampil sebagai badge oranye.
// sub: tab di dalam tab (mis. Katalog › Pembelian › Catat / Riwayat) — baris kedua yang lebih kecil,
//      masih di dalam bar yang sama (bukan bar nempel kedua). Bentuknya { daftar, aktif, onPilih }.
export default function BarTab({ daftar, aktif, onPilih, sub }) {
  return (
    <div
      data-bartab
      style={{
        position: 'sticky', top: 'var(--tinggi-header, 0px)', zIndex: 9,
        margin: '-14px -12px 12px', padding: '8px 12px',
        background: 'rgba(255,255,255,0.97)', borderBottom: '1px solid #e5e7eb', boxShadow: '0 2px 6px rgba(0,0,0,0.06)',
      }}
    >
      <BarisTab daftar={daftar} aktif={aktif} onPilih={onPilih} />
      {sub && (
        <div style={{ marginTop: 6, padding: 3, background: '#eef2f7', borderRadius: 999 }}>
          <BarisTab daftar={sub.daftar} aktif={sub.aktif} onPilih={sub.onPilih} kecil />
        </div>
      )}
    </div>
  )
}

function BarisTab({ daftar, aktif, onPilih, kecil = false }) {
  return (
    <div style={{ display: 'flex', gap: kecil ? 4 : 6 }}>
      {daftar.map(({ kunci, label, tanda }) => {
        const dipilih = aktif === kunci
        // Baris kecil: yang dipilih putih di atas latar abu (gaya "segmented"), biar beda dengan baris utama.
        const warna = kecil
          ? { background: dipilih ? 'white' : 'transparent', color: dipilih ? '#1d4ed8' : '#475569', boxShadow: dipilih ? '0 1px 3px rgba(0,0,0,0.15)' : 'none' }
          : { background: dipilih ? '#2563eb' : '#eef2f7', color: dipilih ? 'white' : '#334155' }
        return (
          <button
            key={kunci}
            type="button"
            onClick={() => onPilih(kunci)}
            style={{
              flex: '1 1 auto', minWidth: 0, border: 'none', borderRadius: 999, cursor: 'pointer',
              padding: kecil ? '4px 8px' : '8px 8px', minHeight: kecil ? 30 : 38, fontSize: kecil ? 13 : 14,
              fontWeight: dipilih ? 700 : 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
              ...warna,
            }}
          >
            {label}
            {tanda != null && tanda !== '' && (
              <span style={{ marginLeft: 6, background: '#f97316', color: 'white', borderRadius: 999, padding: '1px 7px', fontSize: 12, fontWeight: 700 }}>
                {tanda}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
