// Garis peringatan di bawah header kalau ada data yang GAGAL dimuat (mis. sinyal jelek waktu buka app).
// Tanpa ini, data yang gagal dimuat kelihatan seperti "📭 Belum ada data" / stok kosong / poin 0 —
// padahal datanya ada, cuma belum terambil.
import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'

function hitungStatus(cache) {
  const gagal = cache.getAll().filter((q) => q.state.status === 'error')
  if (gagal.length === 0) return null
  return gagal.some((q) => q.state.fetchStatus === 'fetching') ? 'mencoba' : 'gagal'
}

export default function PeringatanMuat() {
  const queryClient = useQueryClient()
  const cache = queryClient.getQueryCache()
  const [status, setStatus] = useState(() => hitungStatus(cache))

  useEffect(() => {
    setStatus(hitungStatus(cache))
    return cache.subscribe(() => setStatus(hitungStatus(cache)))
  }, [cache])

  if (!status) return null
  return (
    <button
      className="banner-versi-baru"
      style={{ background: '#fecaca', color: '#7f1d1d' }}
      disabled={status === 'mencoba'}
      onClick={() => queryClient.refetchQueries({ predicate: (q) => q.state.status === 'error' })}
    >
      {status === 'mencoba' ? '⏳ Mencoba memuat data lagi…' : '⚠️ Gagal memuat data — cek internet, lalu ketuk untuk coba lagi'}
    </button>
  )
}
