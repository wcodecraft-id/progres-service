# KabarJasa

**KabarJasa** adalah aplikasi web untuk membantu usaha jasa mencatat pesanan, memantau progres pengerjaan, melampirkan bukti foto, dan membagikan tautan cek nota beserta status pesanan ke pelanggan melalui WhatsApp.

Cocok digunakan untuk berbagai jenis usaha jasa:
- **Servis & Bengkel (`SRV`)** — HP, laptop, kulkas, TV, elektronik, dan peralatan
- **Laundry & Cuci Sepatu (`LND`)** — laundry kiloan, cuci sepatu, tas/topi, dan helm
- **Jahit & Konveksi (`JHT`)** — permak pakaian, seragam custom, sablon kaos, dan resleting
- **Studio & Percetakan (`PRT`)** — cetak banner, undangan, bingkai/foto, dan brosur/stiker

---

## Struktur Halaman & Berkas

- `index.html` — Beranda publik, pemilihan kategori/sub-layanan, formulir draf permintaan (dengan antrean *offline-to-online* `localStorage` + Firestore), dan widget bantuan/masukan (Formspree + arsip Firestore).
- `login.html` — Halaman masuk admin dengan pengingat *Remember Me*, reset kata sandi via email, deteksi parameter `?layanan=`, dan validasi *redirect* `?next=`.
- `admin.html` & `admin.js` — Dasbor admin & teknisi yang dilindungi sesi Firebase Auth (`#authGate`), antrean draf *realtime*, pembuatan kode nota unik, kompresi foto ringan di sisi klien, pencarian, modal *update* progres, ganti kata sandi, generator tautan WhatsApp, serta *auto-recovery* listener Firestore.
- `cek.html` — Halaman pengecekan nota publik berdasarkan ID dokumen nota (`?nota=...`), *stepper* 3 tahap, normalisasi status legacy, dan tampilan bukti foto.
- `assets/` — Aset branding terstandar (`kabarjasa-logo-master.png`, `kabarjasa-logo-master-mini.png`, dan `.gitkeep`) untuk logo dan *favicon* lintas halaman.

---

## Fitur Utama

1. **Halaman Beranda & Antrean Draf (`index.html`)**
   - Memilih kartu layanan (`SRV`, `LND`, `JHT`, `PRT`) dan sub-kategori (termasuk opsi *Lainnya*).
   - Mengirim permintaan ke koleksi `draft_pesanan`; jika *offline* atau *timeout*, draf disimpan ke `localStorage` (`kabarjasa_draft_pesanan_v1`) dan disinkronkan otomatis saat koneksi kembali (`flushPendingDrafts()`).
   - Widget CS melayang mengirim notifikasi ke Formspree dan mengarsipkan pesan ke koleksi `pesan_cs`.

2. **Login Khusus Admin (`login.html`)**
   - Autentikasi email & kata sandi dengan opsi *persistence* lokal atau sesi.
   - Pembatasan parameter *redirect* `?next=` hanya ke `admin.html` atau `cek.html` (menolak URL eksternal/`//`).
   - Fitur **Lupa sandi?** melalui `sendPasswordResetEmail`.

3. **Dasbor Admin & Teknisi (`admin.html` & `admin.js`)**
   - *Auth gate* menunggu `onAuthStateChanged` sebelum memuat `./admin.js` (dengan *cache-busting* versi) dan mendengarkan koleksi `pesanan` serta `draft_pesanan` secara *realtime* (30 data terbaru).
   - *Auto-recovery* listener Firestore saat jaringan kembali *online* atau tab kembali aktif setelah jeda *hidden*.
   - Pengelolaan draf dengan *optimistic update*, pelacakan penghapusan (`draftTerhapus`), *rollback* saat gagal di server, dan pengisian otomatis ke formulir tambah pesanan (termasuk dukungan parameter `?draft=`).
   - Pembuatan kode nota otomatis berbasis *prefix* kategori (`SRV-xxx`, `LND-xxx`, `JHT-xxx`, `PRT-xxx`) dan normalisasi nomor WhatsApp (`628...`, 10–15 digit).
   - Kompresi foto ringan di *browser* (lebar maksimal 500 px, JPEG kualitas `0.6`) untuk tahap **Awal**, **Proses**, dan **Akhir**.
   - Pencarian pesanan berdasarkan kode nota, nama pelanggan, barang/jasa, atau kategori.
   - Pembuatan tautan WhatsApp memakai `new URL("cek.html", window.location.href)` beserta catatan teknisi.
   - Pengelolaan akun admin: **Ganti Sandi** (dengan re-autentikasi `EmailAuthProvider`) dan **Keluar**.

4. **Cek Progres Pesanan oleh Pelanggan (`cek.html`)**
   - Pencarian nota via form atau tautan langsung (`?nota=SRV-101`).
   - Alur progres 3 tahap: **1. Diterima Admin** → **2. Diproses** → **3. Siap Diambil** (status lama `"Diterima"` dinormalisasi ke `"Diterima Admin"`).
   - Menampilkan catatan teknisi/pengelola serta bukti foto **Awal**, **Proses**, dan **Akhir**.

---

## Cara Pakai Singkat

### Untuk Pengelola / Admin
1. Buka `login.html` dan masuk menggunakan akun admin yang terdaftar.
2. Di `admin.html`, tinjau antrean **Draft / Tambah Pesanan Baru** lalu klik **Isi ke Form** (atau **Hapus** / **Kosongkan Draf** jika tidak valid).
3. Lengkapi data pelanggan, kategori, foto awal (opsional), lalu klik **Simpan Pesanan** untuk menerbitkan kode nota.
4. Saat pengerjaan berjalan atau selesai, klik **Update Detail** untuk memperbarui status, catatan teknisi, dan foto **Proses** / **Akhir**.
5. Klik **Kirim WA** untuk membuka WhatsApp dengan draf pesan progres dan tautan `cek.html?nota=...`.

### Untuk Pelanggan
1. Buka `cek.html` atau klik tautan nota dari WhatsApp.
2. Masukkan kode nota (misalnya `SRV-101`, `LND-101`, `JHT-101`, atau `PRT-101`).
3. Pantau tahap status, catatan pengerjaan, dan foto bukti.

---

## Contoh Skenario Penggunaan (Simulasi / Demo)

1. **Pesanan Servis (`SRV-101`) — Tahap Diproses**
   - Admin mencatat pesanan baru (*"Servis Laptop Asus"*), mengubah status ke **Diproses**, menambahkan catatan teknisi, dan mengunggah foto awal/proses.
   - Pelanggan membuka `cek.html?nota=SRV-101` dan melihat progres pada tahap **2. Diproses**.

2. **Pesanan Laundry/Sepatu (`LND-101`) — Tahap Siap Diambil**
   - Admin memperbarui status menjadi **Siap Diambil**, mengisi catatan pengambilan, mengunggah foto akhir, lalu menekan **Kirim WA**.

> **Catatan:** Gunakan data dummy saat uji coba, dan bersihkan data uji di Firestore/Formspree sebelum serah terima ke pelanggan.

---

## Teknologi yang Digunakan

- **HTML, CSS, dan JavaScript (ES Modules)**
- **Bootstrap 5.3.9 & Bootstrap Icons 1.11.1**
- **Firebase SDK v13.4.0** — Authentication & Cloud Firestore (`pesanan`, `draft_pesanan`, `pesan_cs`)
- **Formspree** — Notifikasi formulir bantuan/masukan dari beranda
- **GitHub Pages** (atau *static hosting* lain)

---

## Catatan Koneksi & Mode Offline

- **Draf di Beranda (`index.html`):** Permintaan yang dikirim saat jaringan terputus masuk ke penyimpanan lokal browser dan disinkronkan kembali setelah koneksi pulih.
- **Panel Admin (`admin.html` & `admin.js`):** Listener Firestore melakukan *re-attach* otomatis saat koneksi kembali *online* atau tab aktif kembali; sinkronisasi data tetap berjalan normal tanpa wajib memaksa *refresh* demi memulihkan data.
- **Log DevTools:** Pesan historis seperti `ERR_INTERNET_DISCONNECTED`, `ERR_NETWORK_CHANGED`, atau `WebChannelConnection` yang sempat muncul saat jaringan mati bersifat log browser/SDK dan dapat dibersihkan lewat *Clear console* atau *refresh*.

---

## Catatan Pengaturan & Penyesuaian Klien

Saat menghubungkan proyek ke lingkungan baru atau melakukan *handover* jasa *custom*:
1. **Konfigurasi Firebase:** Perbarui `firebaseConfig` di `login.html`, `index.html`, `admin.html`, `admin.js`, dan `cek.html` (serta sesuaikan *cache-busting* impor `./admin.js?v=...` di `admin.html` bila memperbarui skrip).
2. **Endpoint Formspree:** Ganti `FORMSPREE_ENDPOINT` di `index.html` sesuai formulir milik klien.
3. **Firebase Authentication:** Aktifkan **Email/Password**, buat akun admin, dan daftarkan domain *hosting* di *Authorized domains*.
4. **Firestore Security Rules:** Batasi akses koleksi agar baca/tulis penuh pada `pesanan` dan `draft_pesanan` hanya untuk admin terautentikasi, baca nota tunggal pada `pesanan` disesuaikan dengan kebutuhan publikasi nota, dan tulis `draft_pesanan` / `pesan_cs` divalidasi seperlunya.
5. **Konten & Branding:** Sesuaikan *placeholder* email, aset di `assets/`, gambar *slideshow*/kartu, dan label kategori bila diperlukan.

---

## Lisensi & Penggunaan

Proyek ini digunakan untuk pengelolaan progres pesanan jasa dan layanan kustomisasi sesuai kesepakatan pemilik/pengelola usaha.
