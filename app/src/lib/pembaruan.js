// Daftar pembaruan aplikasi — ditampilkan sebagai popup "Apa yang baru" ke pengguna.
//
// CARA PAKAI tiap deploy yang ada perubahan yang terasa buat pengguna:
//   tambahkan entri BARU di PALING ATAS. `versi` harus unik (pakai tanggal, tambah -2 kalau
//   deploy dua kali sehari). `untuk: 'pemilik'` = cuma tampil ke akun pemilik.
// Deploy yang cuma perbaikan kecil/tak terlihat → nggak perlu entri, popup nggak muncul.

export const DAFTAR_PEMBARUAN = [
  {
    versi: '2026-12-25',
    tanggal: '25 Desember 2026',
    item: [
      { teks: '📄 Kirim nota sekarang sebagai PDF — nggak perlu lagi cetak → simpan PDF → lampirkan manual. Pelanggan yang ada No. HP (pelanggan baru juga, nggak perlu disimpan di kontak): ketuk 📄 → chat WhatsApp pelanggan langsung terbuka dengan salam → kirim → balik ke app → "Ya, Lanjutkan" → pilih WhatsApp → pelanggannya ada di paling atas → kirim. Tanpa No. HP: ketuk 📄 → pilih WhatsApp → pilih penerima. (Di filter ⏳ Belum Lunas, tombol 💬 tetap kirim pesan pengingat bayar.)' },
      { teks: '🧾 Nota transaksi yang belum dibayar sama sekali sekarang juga menulis "Dibayar Rp 0" dan "Sisa Bayar" — pelanggan langsung tahu berapa yang harus dibayar.' },
      { teks: '✅ Habis simpan transaksi, layar otomatis balik ke atas: di kotak hijau "Tersimpan" langsung ada 🖨️ Cetak dan 📄 Kirim PDF — nggak perlu pindah ke Riwayat. Pesan "Tersimpan" juga lebih singkat & cepat hilang.' },
      { teks: '⚠️ Katalog: filter Menipis sekarang cuma barang yang stoknya tinggal 1–3 (paling sedikit di atas). Barang yang stoknya 0 ada di ❌ Habis saja, jadi nggak dobel.' },
      { teks: '💡 Sudah jauh di bawah daftar Katalog? Ketuk lagi 🗂️ Katalog di menu bawah → langsung balik ke atas (ke kolom cari & filter).' },
    ],
  },
  {
    versi: '2026-12-24',
    tanggal: '24 Desember 2026',
    item: [
      { teks: '🧾 Nota (cetak & WhatsApp) lebih jelas: rincian 🔧 JASA dan 📦 BARANG dipisah, masing-masing dengan subtotal. "Total Bayar" diganti "Dibayar" biar nggak ketuker sama TOTAL, dan baris Plat/Motor nggak dicetak kalau kosong.' },
      { teks: '🎁 Nota transaksi Belum Lunas sekarang menulis poin "(masuk setelah lunas)" — pelanggan nggak salah kira poinnya sudah masuk. Saldo poin di nota juga sudah benar.' },
      { teks: '💰 Catat pelunasan sekarang SATU langkah: pembayaran & poin (kalau jadi lunas) tersimpan bersamaan. Internet putus waktu mencatat → tekan lagi, aman: pembayaran yang sama nggak akan tercatat dua kali (muncul "sisa bayar sudah berubah" kalau ternyata sudah tercatat).' },
      { teks: '🎁 Klaim Poin Susulan juga satu langkah: No. HP & poinnya masuk bersamaan.', untuk: 'pemilik' },
      { teks: '📋 Tombol 📋 di Katalog sekarang "Riwayat Barang": sisa / terjual / masuk, daftar PENJUALAN barang itu (kapan, siapa, berapa), dan stok masuk (dilipat). Batalkan stok masuk sekarang lewat 🛒 Pembelian.', untuk: 'pemilik' },
    ],
  },
  {
    versi: '2026-12-23',
    tanggal: '23 Desember 2026',
    item: [
      { teks: '💾 Simpan & hapus transaksi sekarang SATU langkah: transaksi, stok & poin tersimpan bersamaan — atau tidak sama sekali kalau gagal. Nggak ada lagi "tersimpan tapi stok gagal". Muncul "❌ Gagal…" → belum ada yang berubah, aman dicoba lagi. Simpan juga lebih cepat kalau barangnya banyak.' },
      { teks: '👨‍🔧 Pilih mekanik sekarang cukup sekali ketuk: semua mekanik aktif tampil sebagai tombol (ketuk lagi = batal). % bagi hasil tetap terisi otomatis.' },
      { teks: '📊 Ketuk kartu "Transaksi Hari Ini" di Beranda → langsung buka Riwayat transaksi hari ini.' },
      { teks: '⏳ Riwayat: tombol "Belum Lunas" buat lihat semua transaksi yang belum dibayar penuh (semua periode, paling lama di atas), lengkap dengan total sisa yang harus ditagih. Dari situ bisa langsung 💰 Lunasi, dan tombol 💬 WA mengirim pesan pengingat pembayaran.' },
      { teks: '⏳ Ketuk kartu "Belum Dibayar" di Beranda → langsung buka Riwayat dengan filter Belum Lunas (detail & nota transaksinya juga bisa dibuka dari situ).', untuk: 'pemilik' },
      { teks: '📋 Detail Transaksi lebih rapi seperti nota: status Lunas/Belum Lunas di atas, rincian 🔧 Jasa & 📦 Barang terpisah (dengan subtotal), diskon poin, total, dan sisa bayar. Judul semua popup sekarang tetap di atas waktu digulir — tombol ✕ selalu kelihatan.' },
      { teks: '📜 Daftar Riwayat sekarang digulir bersama halaman — transaksi paling bawah nggak ketutup menu bawah lagi. 💡 Sudah jauh di bawah? Ketuk lagi 🛒 Transaksi di menu bawah → langsung balik ke atas (ke filter).' },
      { teks: '🎁 Poin di Detail Transaksi sekarang sesuai kenyataan: transaksi Belum Lunas tampil "masuk setelah lunas" (poin baru masuk saat dibayar penuh).' },
    ],
  },
  {
    versi: '2026-12-20',
    tanggal: '20 Desember 2026',
    item: [
      { teks: '💾 Simpan transaksi lebih aman: kalau internet putus waktu menyimpan, transaksi nggak akan tersimpan dua kali. Muncul "❌ Gagal menyimpan… belum ada yang tersimpan" → aman tekan Simpan lagi. Muncul "⚠️ TERSIMPAN, tapi…" → JANGAN simpan lagi, cukup cek yang disebut (mis. stok di Katalog).' },
      { teks: '⚠️ Kalau data gagal dimuat (sinyal jelek), muncul garis merah di atas — ketuk buat coba lagi. Jadi daftar kosong / poin 0 bukan berarti datanya hilang.' },
      { teks: '🔄 Buka app lagi setelah layar HP mati / pindah app, data otomatis diperbarui (transaksi & stok dari HP lain langsung kelihatan).' },
    ],
  },
  {
    versi: '2026-12-18',
    tanggal: '18 Desember 2026',
    item: [
      { teks: '💡 Cara cepat cari pelanggan: ketik ANGKA PLAT saja di kolom Nomor Plat (mis. 1234). Nggak ketemu → tanya 4 angka No. HP, ketik di kolom No. HP. Nama paling akhir (banyak yang sama).' },
      { teks: '🏍️ Pelanggan punya motor lebih dari satu? Di bawah No. HP muncul tombol motornya — ketuk motor yang dibawa hari ini (plat & jenis motor langsung terisi). Motor baru → ＋ Motor lain. Kalau lupa pilih motor, ada pertanyaan dulu sebelum disimpan.' },
      { teks: '🔎 Cari pelanggan lebih rapi: saran Nama cukup satu baris per orang (semua motornya kelihatan). Ketik No. HP → muncul daftar pelanggan yang cocok (nggak lagi langsung terisi pelanggan yang salah).' },
      { teks: '🎁 Poin tetap satu saldo per No. HP, walau nomornya ditulis beda (0812-…, +62 812…, 812…). Saldo poin & kunjungan terakhir per motor tampil di kotak kuning.' },
      { teks: '✍️ Jenis Motor ada saran dari yang pernah dicatat (penulisan jadi seragam). Plat & Jenis Motor otomatis huruf besar, juga di Ubah Transaksi.' },
      { teks: '🗑️ Tombol Kosongkan sekarang juga ada di paling atas form, dan selalu tanya dulu sebelum menghapus semua isian.' },
      { teks: '⏳ Waktu menyimpan / mengubah / menghapus, muncul "Menyimpan…" sampai selesai, dan layar nggak bisa diketuk dulu — biar tombol nggak kepencet dua kali saat internet lambat.' },
      { teks: '📈 Laporan: judul Penjualan & Ringkasan nggak pakai nama bulan lagi (bulannya sudah ada di atas).', untuk: 'pemilik' },
    ],
  },
  {
    versi: '2026-12-17',
    tanggal: '17 Desember 2026',
    item: [
      { teks: '🗓️ Absensi: kotak "Hari Ini" di paling atas — ketuk ✅ Datang / 🏠 Pulang di samping nama, langsung tercatat dengan jam saat itu. Ada juga ✅ Semua Datang & 🏠 Semua Pulang buat sekaligus. Izin / ½ hari / jam lain → lewat ⋯.' },
      { teks: '⚠️ Absensi: "Lupa absen?" — muncul kalau mekanik sudah ada servis tapi belum absen, atau jam pulang belum diisi. Ketuk ➕ Catat / ✏️ Isi buat melengkapi.' },
      { teks: '📝 Form absensi lebih ringkas: status (Hadir / ½ Hari / Izin / TanpaKet) jadi tombol di atas, kolom Jabatan dihapus. Tanggal otomatis sekarang benar walau absen sebelum jam 8 pagi.' },
      { teks: '👥 Laporan → Gaji: tiap staf jadi kartu ala slip gaji (Gaji Pokok + Bagi Hasil + Lembur − Potongan = Total), total gaji bulan ini di atas. Ketuk baris yang ada › buat rincian.', untuk: 'pemilik' },
      { teks: '💰 Laporan → Bagi Hasil: Laba Bersih & bar pembagian di atas (langsung kelihatan pas 100% atau belum), Pemilik / Investor / Cadangan dalam satu daftar.', untuk: 'pemilik' },
      { teks: '🛒 Pembelian: layar nggak lompat lagi waktu ketuk kolom cari barang.', untuk: 'pemilik' },
    ],
  },
  {
    versi: '2026-12-16',
    tanggal: '16 Desember 2026',
    item: [
      { teks: '🔧 Jasa paling sering (mis. Tambah Angin) sekarang ada tombolnya di bagian Jasa — sekali ketuk langsung masuk keranjang dengan harga katalog.' },
      { teks: '✕ Kolom isian sekarang ada tombol ✕ buat hapus isi sekaligus. Kolom angka (jumlah, harga, nominal) waktu diketuk langsung terpilih semua → tinggal ketik angka baru.' },
      { teks: '📱 Waktu ngetik di HP, menu bawah & bar Bayar disembunyikan sementara, jadi daftar saran (nama, plat, jasa, mekanik, barang) nggak ketutup lagi. Daftar sarannya juga lebih pendek biar muat di atas keyboard.' },
      { teks: '🧾 Judul yang cuma makan tempat (Riwayat Penjualan, Catat Pembelian Stok, Riwayat Pembelian) dihapus.' },
      { teks: '🧮 Pembelian: sekarang bisa isi TOTAL sesuai nota (mis. 12 botol = Rp 683.820) — harga per satuan dihitung otomatis, nggak perlu kalkulator lagi. Total yang tercatat tetap persis sesuai nota.', untuk: 'pemilik' },
      { teks: '💸 Laporan → Pengeluaran lebih ringkas: form catat dilipat (➕ Catat Pengeluaran), filter kategori satu baris, ringkasan total di atas daftar. Pilih saran deskripsi → kursor langsung pindah ke Nominal.', untuk: 'pemilik' },
      { teks: '🚚 Laporan → Hutang Supplier: total Belum Lunas langsung di atas, form catat dilipat dengan saran nama supplier, filter Semua / Belum Lunas / Lunas, dan daftar jadi kartu (nggak perlu geser ke samping).', untuk: 'pemilik' },
    ],
  },
  {
    versi: '2026-12-15',
    tanggal: '15 Desember 2026',
    item: [
      { teks: '🛒 Transaksi dipecah jadi 2 tab di atas: Input Baru · Riwayat. Kalau ada transaksi yang belum selesai, tab Input Baru dikasih tanda angka.' },
      { teks: '💳 Bayar lebih cepat: tombol ✅ Lunas di sebelah kolom Uang Dibayarkan — sekali ketuk langsung bayar penuh (ikut berubah kalau total berubah), ketuk lagi buat batal. Kalau uangnya kurang, ada pertanyaan dulu sebelum disimpan sebagai Belum Lunas.' },
      { teks: '🧾 Form transaksi lebih pendek: Plat & Motor sebaris, cara bayar jadi tombol, jasa & mekanik jadi daftar ringkas, kolom poin cuma muncul kalau pelanggannya punya poin. Total bayar selalu kelihatan di bar bawah (💳 Bayar ↓ langsung ke pembayaran).' },
      { teks: '💰 Lunasi utang pelanggan langsung: tombol 💰 Lunasi di kartu Riwayat dan di daftar ⏳ Belum Dibayar (Beranda & Laporan). Di Ubah Transaksi, pelunasan ada di paling atas.' },
      { teks: '📅 Filter Riwayat lebih ringkas: Hari Ini / Kemarin / 7 Hari / Bulan Ini … dalam satu baris, ringkasan total satu baris (Rincian per cara bayar bisa dibuka).' },
      { teks: '📦 Katalog: tab Barang / Jasa nempel di atas, daftar barang & jasa jadi kartu (stok habis / menipis langsung kelihatan), filter stok satu baris.' },
      { teks: '👥 Staff & Absensi jadi kartu. Absensi bisa pilih bulan, ada ringkasan per staff, dan daftar harian per tanggal.' },
      { teks: '🛒 Pembelian: tab Catat / Riwayat nempel di atas. Cari barang ada di paling atas, barang yang dipilih langsung muncul di atas dan kursor ke kolom Jumlah. Harga beli otomatis diisi harga beli TERAKHIR (ada info tanggal & supplier, ▲ naik / ▼ turun).', untuk: 'pemilik' },
      { teks: '📥 Tombol Backup Excel dipindah ke paling bawah daftar Barang.', untuk: 'pemilik' },
      { teks: '📱 Waktu popup terbuka, yang ter-scroll sekarang popup-nya, bukan halaman di belakangnya.' },
    ],
  },
  {
    versi: '2026-12-14',
    tanggal: '14 Desember 2026',
    item: [
      { teks: '📝 Transaksi yang belum selesai nggak hilang lagi: pindah tab atau tutup aplikasi, isian & keranjang tetap tersimpan di HP ini. Mau mulai dari kosong → tekan 🗑️ Mulai baru.' },
      { teks: '⚡ Tambah barang lebih cepat: 5 barang paling laku muncul sebagai tombol — sekali ketuk langsung masuk keranjang. Di keranjang tinggal tekan − / ＋ buat ubah jumlah. Di kolom cari, tekan Enter buat ambil hasil pertama.' },
      { teks: '🧾 Riwayat Penjualan sekarang berbentuk kartu (lebih enak dibaca di HP), lengkap dengan status ✅ Lunas / ⚠️ Sisa.' },
      { teks: '💬 Nota bisa dikirim lewat WhatsApp: tombol 💬 di tiap transaksi, atau langsung setelah tekan Selesai & Simpan.' },
      { teks: '🔔 Beranda: "Waktunya Ganti Oli" — pelanggan yang terakhir ganti oli 60–150 hari lalu. Ketuk 💬 WA buat kirim pengingat.' },
      { teks: '🔥 Paling Laku sekarang ada sisa stok tiap barang, dan bisa dibuka sampai 20 barang (▼ Lihat).' },
      { teks: '🚨 Perlu Restock: barang paling laku yang stoknya sudah habis sekarang selalu di urutan paling atas.' },
      { teks: '📂 Laporan dipecah jadi tab: Ringkasan · Pengeluaran · Hutang · Gaji · Bagi Hasil. Tiap buka Laporan mulai dari Ringkasan.', untuk: 'pemilik' },
      { teks: '📱 Tampilan lebih lega: judul besar di atas tiap halaman dihapus, dan pindah tab selalu mulai dari paling atas (ketuk tab yang sama lagi → balik ke atas).' },
    ],
  },
  {
    versi: '2026-12-08',
    tanggal: '8 Desember 2026',
    item: [
      { teks: '🚨 Beranda: daftar "Perlu Restock Segera" — barang laku yang diperkirakan habis ≤ 7 hari lagi, urut dari yang paling cepat habis, lengkap dengan saran beli (cukup ±14 hari).' },
      { teks: '👥 Beranda: kehadiran hari ini (siapa yang sudah absen / belum) dan jumlah kerjaan tiap mekanik hari ini.' },
      { teks: '🔥 "Paling Laku" sekarang dihitung dari 30 hari terakhir (bukan sejak awal), jadi yang tampil memang yang lagi laku.' },
      { teks: '💰 Beranda: Omset Hari Ini dibanding hari yang sama minggu lalu (sampai jam yang sama), ⏳ Belum Dibayar (ketuk → daftar + tombol 💬 WA), dan pesanan stok yang belum datang.', untuk: 'pemilik' },
      { teks: '🔧 Beranda: kartu "Kerjaanku Hari Ini" — jumlah kerjaan kamu sendiri hari ini.', untuk: 'karyawan' },
      { teks: '👆 Kartu di Beranda bisa diketuk buat langsung ke halamannya. Ketuk tulisan "📦 BENGKEL MANAGER" di kiri atas buat balik ke Beranda dari mana saja.' },
    ],
  },
  {
    versi: '2026-12-04',
    tanggal: '4 Desember 2026',
    item: [
      { teks: '🔃 Urutan daftar Pengeluaran (Laporan) & Riwayat Pembelian sekarang sama: tanggal terbaru dulu, dan di tanggal yang sama yang terakhir dicatat ada di paling atas.', untuk: 'pemilik' },
    ],
  },
  {
    versi: '2026-12-01',
    tanggal: '1 Desember 2026',
    item: [
      { teks: '📅 Laporan sekarang satu bulan untuk semua (grafik, kartu, pengeluaran, gaji, laba bersih). Ganti bulan pakai ◀ ▶ di atas — bar-nya tetap nempel waktu di-scroll, jadi nggak perlu balik ke atas.', untuk: 'pemilik' },
      { teks: '📊 Kartu atas: Total Omset, Laba Kotor, Laba Bersih & jumlah Transaksi, dengan ▲▼ % dibanding bulan lalu (bulan berjalan dibanding tanggal yang sama bulan lalu).', untuk: 'pemilik' },
      { teks: '📈 Grafik lebih enak di HP: tab Harian / Jam Ramai / 12 Bulan. Ketuk atau geser jari di atas grafik buat lihat rincian tiap hari. Backup Excel dilipat di bawah grafik (📥 Backup Excel ▾).', untuk: 'pemilik' },
      { teks: '🛒 Riwayat Pembelian: ganti bulan pakai ◀ ▶, plus kolom 🔍 cari barang / supplier di semua bulan (mis. "kapan terakhir beli Motul?").', untuk: 'pemilik' },
      { teks: '🔍 Riwayat Penjualan: kalau mengetik nama / plat / nomor HP, yang dicari semua periode (bukan cuma bulan ini). Hapus kata kunci → kembali ke filter tanggal.' },
      { teks: '📱 Kolom tanggal & jam di iPhone sekarang sama tinggi dengan kolom lain dan nggak menimpa kolom sebelahnya.' },
    ],
  },
  {
    versi: '2026-11-27',
    tanggal: '27 November 2026',
    item: [
      { teks: '⏳ 🛒 Pembelian: ada pilihan "Barangnya sudah datang?". Sudah bayar tapi barang belum datang → pilih "Belum (pesan dulu)", stok belum ditambah. Waktu barangnya datang, tekan ✅ Terima barang. Barang yang dipesan kelihatan "⏳ +N" di daftar Barang.', untuk: 'pemilik' },
      { teks: '📥 Belanja stok lama yang dulu dicatat di Pengeluaran sudah dipindah ke 🛒 Pembelian (tanda "📥 Data lama"). Jumlah uang & laba tidak berubah.', untuk: 'pemilik' },
      { teks: '💸 Laporan → Pengeluaran: belanja dari 🛒 Pembelian otomatis muncul (baris abu-abu), jadi nggak perlu dicatat dua kali — kalau tetap dicatat, ada peringatan. Tampilan sekarang kartu, nggak perlu geser ke samping. Deskripsi ada saran otomatis dari catatan sebelumnya + tombol ✕ buat hapus.', untuk: 'pemilik' },
      { teks: '➕ Tambah barang baru → setelah disimpan langsung lanjut ke 🛒 Pembelian (jumlah & harga sudah terisi). Centang "📦 Stok lama" cuma buat stok yang memang sudah ada — ditandai di Riwayat Restock & Laporan.', untuk: 'pemilik' },
      { teks: '📊 Ringkasan: info baru "⏳ Pesanan belum datang" dan "📦 Stok lama (tanpa catatan belanja)".', untuk: 'pemilik' },
      { teks: '➕ Barang baru yang ditambahkan karyawan disimpan dengan stok 0 — stoknya diisi pemilik lewat 🛒 Pembelian.', untuk: 'karyawan' },
      { teks: '🚪 Tombol keluar sekarang berupa ikon di kanan atas (ada konfirmasi dulu biar nggak kepencet).' },
    ],
  },
  {
    versi: '2026-11-24',
    tanggal: '24 November 2026',
    item: [
      { teks: '📈 Ringkasan Bulan Ini lebih gampang dibaca: dibagi jadi Penjualan → Laba Kotor → Potongan → Laba Bersih, lengkap dengan tanda + − =. Ada baris "Modal barang terjual" biar kelihatan modal dipotong waktu barangnya laku.', untuk: 'pemilik' },
      { teks: '🧾 Baris baru "Total Omset" (barang + jasa) — angkanya sama dengan Total Semua Bayar di Transaksi. "Omset Penjualan" diganti nama jadi "Penjualan Barang" (cuma barang).', untuk: 'pemilik' },
      { teks: '💸 Form Pengeluaran sekarang cuma Operasional & Maintenance. Belanja barang dagangan wajib lewat 🗂️ Katalog → 🛒 Pembelian.', untuk: 'pemilik' },
      { teks: '📱 Perbaikan tampilan: angka besar di Ringkasan nggak lagi keluar dari kotak di HP.', untuk: 'pemilik' },
    ],
  },
  {
    versi: '2026-11-23',
    tanggal: '23 November 2026',
    item: [
      { teks: '🛒 Baru: Katalog → 🛒 Pembelian. Beli barang dagangan cukup catat di sini: pilih barang, jumlah, harga beli → stok bertambah, harga pokok dihitung ulang otomatis (rata-rata), dan kalau hutang langsung masuk Hutang Supplier. Tombol 🔄 di daftar Barang juga membuka layar ini.', untuk: 'pemilik' },
      { teks: '📈 Laba Bersih sekarang dihitung benar: belanja stok BUKAN biaya lagi (modal barang sudah dipotong waktu barangnya terjual). Sebelumnya modal yang sama terpotong dua kali, jadi laba kelihatan lebih kecil dari aslinya. Bulan-bulan lalu juga sudah dihitung ulang.', untuk: 'pemilik' },
      { teks: '💸 Pengeluaran: kategori baru "Belanja Stok", kategori bisa diganti langsung di tabel, dan catatan yang mirip nama barang diberi tanda 📦 Cocok dengan katalog. Mulai sekarang Operasional cuma buat listrik, sewa, sabun, dll.', untuk: 'pemilik' },
      { teks: '📊 Ringkasan Bulan Ini: diskon tukar poin ikut dipotong, bulan rugi ditampilkan minus (bukan 0), plus info Belum dibayar pelanggan, Belanja Stok bulan ini, dan Nilai stok di rak.', untuk: 'pemilik' },
      { teks: '⏳ Ketuk "Belum dibayar pelanggan" buat lihat siapa saja yang belum lunas (termasuk dari bulan lalu), lengkap dengan tombol 💬 WA untuk kirim pesan pengingat.', untuk: 'pemilik' },
      { teks: '🔒 Tambah stok (🔄) sekarang khusus pemilik. Jualan tetap seperti biasa.', untuk: 'karyawan' },
    ],
  },
  {
    versi: '2026-11-16-2',
    tanggal: '16 November 2026 (2)',
    item: [
      { teks: '📦 Perbaikan stok: angka Stok & Terjual sekarang selalu pas walau jualan dari beberapa HP sekaligus atau sinyal sempat putus (sebelumnya kadang ada penjualan yang nggak tercatat di stok).' },
      { teks: '✏️ Ubah data barang (nama/harga) nggak lagi ikut menimpa angka stok.', untuk: 'pemilik' },
    ],
  },
  {
    versi: '2026-11-16',
    tanggal: '16 November 2026',
    item: [
      { teks: '🚶 Tombol "Pelanggan Umum" di Transaksi buat pembeli cepat tanpa data. Mau dapat poin? Cukup minta Nomor HP-nya, nama boleh kosong.' },
      { teks: '📅 Riwayat Penjualan: tombol periode cepat (Hari Ini, Kemarin, 7 Hari, Bulan Ini, Bulan Lalu, Semua). Total di bawah tabel sekarang ikut filter.' },
      { teks: '💳 Catat Pelunasan: cara bayar bisa dipilih ulang selama transaksi belum lunas.' },
      { teks: '🗂️ Katalog: filter stok ⚠️ Menipis & ❌ Habis. Kode & motor yang panjang dipotong — ketuk buat lihat lengkap.' },
      { teks: '📜 Tabel panjang (Transaksi, Absensi, Katalog) sekarang di-scroll di dalam tabel, judul kolom tetap kelihatan.' },
      { teks: '🔒 Nomor HP di transaksi yang sudah tersimpan cuma bisa diubah pemilik.' },
      { teks: '🎁 Klaim poin susulan: transaksi tanpa No. HP bisa dikasih poin belakangan (maks. 7 hari) lewat ✏️ Ubah.', untuk: 'pemilik' },
      { teks: '🗑️ Hapus transaksi sekarang otomatis mengembalikan stok barang & mengurangi angka Terjual.', untuk: 'pemilik' },
      { teks: '📈 Laporan: grafik Tren (urut tanggal) & Jam Ramai; Pengeluaran & Hutang Supplier bisa dicari dan di-scroll.', untuk: 'pemilik' },
    ],
  },
]

const KUNCI_DILIHAT = 'bengkel.pembaruanDilihat'

function untukPeran(entri, peran) {
  const item = entri.item.filter((i) => !i.untuk || i.untuk === 'semua' || i.untuk === peran)
  return item.length ? { ...entri, item } : null
}

export function semuaPembaruan(peran) {
  return DAFTAR_PEMBARUAN.map((e) => untukPeran(e, peran)).filter(Boolean)
}

// Entri yang belum pernah dilihat di HP/browser ini. Kalau belum pernah lihat sama sekali,
// cukup entri terbaru saja (jangan banjiri pengguna dengan seluruh sejarah).
export function pembaruanBelumDilihat(peran) {
  let dilihat = null
  try {
    dilihat = localStorage.getItem(KUNCI_DILIHAT)
  } catch {
    // private mode — anggap belum pernah lihat
  }
  const idx = DAFTAR_PEMBARUAN.findIndex((e) => e.versi === dilihat)
  const baru = idx === -1 ? DAFTAR_PEMBARUAN.slice(0, 1) : DAFTAR_PEMBARUAN.slice(0, idx)
  return baru.map((e) => untukPeran(e, peran)).filter(Boolean)
}

export function tandaiSudahDilihat() {
  if (!DAFTAR_PEMBARUAN.length) return
  try {
    localStorage.setItem(KUNCI_DILIHAT, DAFTAR_PEMBARUAN[0].versi)
  } catch {
    // abaikan
  }
}
