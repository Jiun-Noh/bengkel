import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { db } from '../lib/supabaseClient'

const TABEL_DIPANTAU = ['barang', 'riwayat', 'absensi', 'staff', 'pengaturan', 'pengeluaran', 'lembur', 'investor', 'jasa', 'hutang_supplier', 'hutang_supplier_pembayaran', 'poin_ledger', 'pembelian']

// App ditinggal (layar HP mati / pindah app) selama ini atau lebih → begitu dibuka lagi, ambil ulang semua data.
const BATAS_DITINGGAL = 60_000

// Satu channel realtime yang memantau semua tabel; setiap perubahan cukup
// meng-invalidate query TanStack yang sesuai, biar react-query yang refetch.
// Selama layar HP mati / koneksi putus, kabar perubahan dari HP lain HILANG (tidak dikirim ulang) —
// jadi setelah kembali, semua data diambil ulang sekali supaya nggak ketinggalan.
export function useRealtimeSync(aktif) {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!aktif) return
    const segarkanSemua = () => queryClient.invalidateQueries()

    let pernahPutus = false
    let channel = db.channel('sinkronisasi-bengkel')
    for (const tabel of TABEL_DIPANTAU) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: tabel }, () => {
        queryClient.invalidateQueries({ queryKey: [tabel] })
      })
    }
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        if (pernahPutus) segarkanSemua() // tersambung lagi setelah putus
        pernahPutus = false
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        pernahPutus = true
      }
    })

    let ditinggalSejak = document.hidden ? Date.now() : null
    const saatGantiTampilan = () => {
      if (document.hidden) {
        ditinggalSejak = Date.now()
      } else {
        if (ditinggalSejak && Date.now() - ditinggalSejak >= BATAS_DITINGGAL) segarkanSemua()
        ditinggalSejak = null
      }
    }
    document.addEventListener('visibilitychange', saatGantiTampilan)

    return () => {
      document.removeEventListener('visibilitychange', saatGantiTampilan)
      db.removeChannel(channel)
    }
  }, [aktif, queryClient])
}
