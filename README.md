# KabarJasa

**KabarJasa** adalah aplikasi web untuk membantu usaha jasa mencatat pesanan, memantau progres pengerjaan, melampirkan bukti foto, dan membagikan status pesanan ke pelanggan dengan mudah.

Cocok digunakan untuk berbagai jenis usaha jasa seperti:
- Servis & bengkel
- Laundry & cuci sepatu
- Jahit & konveksi
- Studio & percetakan

---

## Fitur Utama

1. **Cek Progres Pesanan oleh Pelanggan (`cek.html`)**
   - Pelanggan cukup memasukkan kode nota (misalnya `SRV-101`, `LND-101`, atau `JHT-101`) untuk melihat status pengerjaan terbaru.
   - Menampilkan alur progres 3 tahap: **1. Diterima** → **2. Diproses** → **3. Siap Diambil**.
   - Dilengkapi catatan dari teknisi/pengelola serta bukti foto **Awal**, **Proses**, dan **Akhir**.

2. **Dasbor Admin & Teknisi (`admin.html` & `admin.js`)**
   - Menambah pesanan baru dan membuat kode nota otomatis.
   - Memperbarui status pesanan, menulis catatan pengerjaan, dan mengunggah foto progres.
   - Mencari pesanan berdasarkan kode nota, nama pelanggan, barang/jasa, atau kategori.
   - Mengirim pesan progres beserta tautan cek nota langsung ke WhatsApp pelanggan.
   - Mengatur profil admin (ganti kata sandi dan keluar dari sesi).

3. **Login Khusus Admin (`login.html`)**
   - Halaman pengelolaan dilindungi login email dan kata sandi agar tidak sembarang orang bisa mengubah atau menghapus data pesanan.
   - Mendukung opsi **"Ingat saya"** agar tetap masuk di perangkat yang sama bila diinginkan.

4. **Halaman Beranda (`index.html`)**
   - Memperkenalkan layanan KabarJasa kepada pengunjung dan menyediakan akses cepat ke fitur cek nota maupun area admin.

---

## Cara Pakai Singkat

### Untuk Pengelola / Admin
1. Buka halaman **Login** dan masuk menggunakan akun admin yang terdaftar.
2. Di **Dasbor Admin**, isi formulir **Tambah Pesanan Baru** lalu klik **Simpan Pesanan**.
3. Saat barang/jasa mulai dikerjakan atau sudah selesai, klik **Update Detail** untuk memperbarui status, catatan, dan foto.
4. Klik **Kirim WA** untuk membuka WhatsApp dengan draf pesan progres dan link cek nota pelanggan.

### Untuk Pelanggan
1. Buka halaman **Cek Progres Pesanan** (atau klik tautan yang dikirimkan lewat WhatsApp).
2. Masukkan kode nota yang tertera pada pesanan.
3. Lihat status terkini, catatan pengerjaan, dan foto buktinya.

---

## Contoh Skenario Penggunaan (Simulasi / Demo)

Agar lebih mudah dipahami saat pertama kali mencoba, berikut contoh alur dari pencatatan admin hingga pengecekan oleh pelanggan:

1. **Contoh Pesanan Servis (`SRV-101`) — Tahap Diproses**
   - Admin menambahkan pesanan baru untuk pelanggan contoh dengan barang/jasa *"Servis Laptop Asus"*.
   - Status diubah menjadi **Diproses**, dilengkapi catatan teknisi seperti *"Pembersihan debu kipas dan penggantian pasta pendingin sedang berjalan"*, serta foto awal/proses.
   - Pelanggan membuka halaman **Cek Progres Pesanan**, mengetik `SRV-101`, lalu melihat progres sudah di tahap **2. Diproses** beserta catatan dan fotonya.

2. **Contoh Pesanan Laundry/Sepatu (`LND-101`) — Tahap Siap Diambil**
   - Admin memperbarui status menjadi **Siap Diambil**, menambahkan catatan *"Sepatu sudah bersih dan dikeringkan, bisa diambil di kasir"*, lalu mengunggah foto akhir.
   - Admin menekan tombol **Kirim WA** agar pelanggan menerima pesan progres beserta tautan cek nota.

> **Catatan:** Data contoh sebaiknya menggunakan nama dan nomor dummy/simulasi, lalu diganti atau dihapus saat mulai mencatat pesanan pelanggan sungguhan.

---

## Teknologi yang Digunakan

- **HTML, CSS, dan JavaScript** untuk tampilan dan interaksi halaman web.
- **Bootstrap 5** agar tampilan rapi dan nyaman dilihat baik di HP maupun layar komputer/laptop.
- **Firebase Authentication** untuk mengamankan proses login admin.
- **Cloud Firestore** sebagai tempat penyimpanan data pesanan secara real-time.
- **GitHub Pages** untuk menjalankan situs web secara online.

---

## Catatan Pengaturan Awal (Untuk Pemilik Proyek)

Jika menjalankan atau menghubungkan proyek ini ke akun Firebase sendiri, pastikan hal-hal berikut sudah diatur:
1. **Aktifkan Login Email/Password** di menu *Firebase Authentication → Sign-in method* dan buat akun admin di menu *Users*.
2. **Daftarkan Domain Website** di *Firebase Authentication → Settings → Authorized domains* (termasuk domain GitHub Pages yang digunakan).
3. **Atur Firestore Security Rules** agar data pesanan aman: pengunjung umum hanya bisa membaca nota tertentu saat mengecek nota, sedangkan melihat daftar lengkap, menambah, mengubah, atau menghapus pesanan hanya bisa dilakukan oleh admin yang sudah login.

---

## Lisensi & Penggunaan

Proyek ini dibuat untuk kebutuhan pengelolaan progres pesanan jasa. Silakan sesuaikan tampilan, kategori, dan pengaturan sesuai kebutuhan usaha masing-masing.
