import { useEffect } from 'react'

// Selama ada popup terbuka, halaman di belakangnya dikunci (nggak ikut ke-scroll).
// Pakai hitungan supaya popup bertumpuk (mis. konfirmasi di atas popup) nggak saling membuka kunci.
let jumlahKunci = 0
export function useKunciScroll(aktif = true) {
  useEffect(() => {
    if (!aktif) return
    jumlahKunci += 1
    if (jumlahKunci === 1) {
      document.documentElement.style.overflow = 'hidden'
      document.body.style.overflow = 'hidden'
    }
    return () => {
      jumlahKunci -= 1
      if (jumlahKunci === 0) {
        document.documentElement.style.overflow = ''
        document.body.style.overflow = ''
      }
    }
  }, [aktif])
}

export default function Modal({ title, onClose, children, maxWidth = 480 }) {
  useKunciScroll()
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth }} onClick={(e) => e.stopPropagation()}>
        {/* Judul + ✕ nempel di atas waktu isi popup digulir (✕ selalu bisa diketuk). Margin negatif menutup
            padding .modal-box biar isi yang lewat di bawahnya nggak kelihatan di sela atas. */}
        <div className="row modal-judul" style={{ justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>{title}</h3>
          <button className="btn btn-outline btn-sm" onClick={onClose}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
