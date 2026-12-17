// Perilaku kolom isian yang berlaku di semua halaman. Dipasang sekali dari main.jsx.

// Kolom angka (jumlah, harga, total, uang dibayarkan, …): waktu diketuk, isinya langsung terpilih semua
// → tinggal ketik angka baru, nggak perlu hapus angka lama / "0" satu per satu. Berlaku di semua halaman.
// Ditunda sedikit karena browser HP menaruh kursor SETELAH event focus (bisa membatalkan pilihan).
document.addEventListener('focusin', (e) => {
  const el = e.target
  if (!(el instanceof HTMLInputElement)) return
  const angka = el.type === 'number' || el.inputMode === 'numeric' || el.inputMode === 'decimal'
  if (!angka || el.readOnly || el.disabled || el.value === '') return
  setTimeout(() => {
    if (document.activeElement === el) el.select()
  }, 0)
})

// HP/tablet: selama keyboard terbuka (lagi ngetik di kolom teks/angka), menu bawah & bar "Bayar ↓"
// disembunyikan (class body.mengetik, lihat index.css). Waktu ngetik menu bawah nggak dipakai, dan
// daftar saran (autocomplete) jadi nggak ketutup / nyelip di belakangnya. Kolom tanggal nggak dihitung
// (yang muncul pemilih tanggal, bukan keyboard).
const KOLOM_BUKAN_KETIK = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'date', 'time', 'month', 'week', 'datetime-local'])
function kolomKetik(el) {
  if (el instanceof HTMLTextAreaElement) return !el.readOnly
  return el instanceof HTMLInputElement && !KOLOM_BUKAN_KETIK.has(el.type) && !el.readOnly && !el.disabled
}
if (window.matchMedia?.('(pointer: coarse)').matches) {
  document.addEventListener('focusin', (e) => {
    if (kolomKetik(e.target)) document.body.classList.add('mengetik')
  })
  // Ditunda sedikit: pindah dari satu kolom ke kolom lain jangan bikin menu bawah kedip muncul-hilang
  document.addEventListener('focusout', () => {
    setTimeout(() => {
      if (!kolomKetik(document.activeElement)) document.body.classList.remove('mengetik')
    }, 80)
  })
}
