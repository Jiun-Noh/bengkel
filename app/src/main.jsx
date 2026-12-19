import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App.jsx'
import { AuthProvider } from './contexts/AuthContext.jsx'
import { UIProvider } from './contexts/UIContext.jsx'
import IndikatorSimpan from './components/common/IndikatorSimpan.jsx'
import './index.css'
import './lib/perilakuInput.js' // perilaku kolom isian di semua halaman (pilih-semua angka, mode ngetik di HP)

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // supabase-js sendiri sudah mencoba ulang GET yang gagal 3× (≈7 detik) — cukup 1× lagi di sini,
      // biar peringatan "Gagal memuat data" muncul ±15 detik, bukan ±35 detik.
      retry: 1,
    },
  },
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <UIProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
        <IndikatorSimpan />
      </UIProvider>
    </QueryClientProvider>
  </StrictMode>,
)
