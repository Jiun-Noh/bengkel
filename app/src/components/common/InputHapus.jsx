import { forwardRef, useRef } from 'react'

// <input> dengan tombol ✕ di kanan buat mengosongkan isian sekali ketuk (muncul cuma kalau ada isinya).
// Dipakai di kolom cari & data pelanggan. Kolom angka nggak pakai ini — di sana isian langsung
// terpilih semua waktu diketuk (lihat main.jsx), jadi tinggal ketik angka baru.
//
// Default ✕ memanggil onChange({ target: { value: '' } }) — sama seperti user menghapus manual,
// jadi logika onChange yang ada (huruf besar, buka saran, dll.) tetap jalan. Bisa diganti lewat onHapus.
// gayaBungkus: style buat pembungkusnya (mis. flex di dalam .row).
const InputHapus = forwardRef(function InputHapus({ value, onChange, onHapus, style, gayaBungkus, ...rest }, ref) {
  const refDalam = useRef(null)
  const pasangRef = (el) => {
    refDalam.current = el
    if (typeof ref === 'function') ref(el)
    else if (ref) ref.current = el
  }
  const adaIsi = value != null && String(value) !== ''

  return (
    <div style={{ position: 'relative', ...gayaBungkus }}>
      <input ref={pasangRef} value={value} onChange={onChange} {...rest} style={{ ...style, paddingRight: 36 }} />
      {/* Tombol selalu ada, cuma disembunyikan waktu kosong — kalau baru DITAMBAHKAN tepat saat huruf
          pertama diketik, keyboard iPhone kadang bingung (huruf yang diketik bisa hilang). */}
      <button
        type="button"
        tabIndex={-1}
        aria-label="Hapus isian"
        aria-hidden={!adaIsi}
        disabled={!adaIsi}
        // Jangan ambil fokus dari kolomnya (biar daftar saran nggak ketutup & keyboard tetap terbuka)
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (onHapus) onHapus()
          else onChange?.({ target: { value: '' } })
          refDalam.current?.focus()
        }}
        style={{
          position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
          width: 26, height: 26, minHeight: 0, padding: 0, border: 'none', borderRadius: '50%',
          background: '#e5e7eb', color: '#555', fontSize: 13, lineHeight: '26px', cursor: 'pointer',
          visibility: adaIsi ? 'visible' : 'hidden',
        }}
      >
        ✕
      </button>
    </div>
  )
})

export default InputHapus
