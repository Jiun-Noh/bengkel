import { useEffect, useState, useSyncExternalStore } from 'react'
import { dengarkanTulis, sesiSimpanAktif } from '../../lib/pantauTulis'

const TUNDA_TAMPIL = 300 // ms — simpan yang cepat nggak bikin layar berkedip
const BATAS_KUNCI = 20000 // ms — setelah ini layar nggak dikunci lagi (Wi-Fi putus jangan bikin aplikasi macet)

// Selama ada simpan / ubah / hapus ke cloud (termasuk muat ulang data sesudahnya — lihat pantauTulis):
// bar tipis di atas + "⏳ Menyimpan…", dan layar
// nggak bisa diketuk (biar tombol nggak kepencet dua kali → data dobel / stok kembali dua kali).
export default function IndikatorSimpan() {
  const sibuk = useSyncExternalStore(dengarkanTulis, sesiSimpanAktif) // jeda antar-langkah sudah diurus pantauTulis
  const [tampil, setTampil] = useState(false)
  const [lama, setLama] = useState(false)

  useEffect(() => {
    if (!sibuk) {
      setTampil(false)
      setLama(false)
      return undefined
    }
    const t1 = setTimeout(() => setTampil(true), TUNDA_TAMPIL)
    const t2 = setTimeout(() => setLama(true), BATAS_KUNCI)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [sibuk])

  if (!sibuk) return null
  return (
    <>
      {/* Penghalang ketukan (tak terlihat) — langsung aktif, dilepas setelah BATAS_KUNCI */}
      {!lama && <div aria-hidden="true" style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'transparent' }} />}
      {tampil && (
        <>
          <div className="bar-simpan" aria-hidden="true" />
          <div
            role="status"
            aria-live="polite"
            style={{
              position: 'fixed', left: '50%', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 90px)', transform: 'translateX(-50%)',
              zIndex: 10001, background: 'rgba(15, 23, 42, 0.88)', color: 'white', padding: '8px 16px', borderRadius: 999,
              fontSize: 13, fontWeight: 600, boxShadow: '0 4px 12px rgba(0,0,0,0.2)', maxWidth: 'calc(100vw - 32px)', textAlign: 'center',
            }}
          >
            {lama ? '⏳ Masih memproses… cek koneksi internet' : '⏳ Menyimpan…'}
          </div>
        </>
      )}
    </>
  )
}
