import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAgo-fw-YwrvOq1ONO1Z5V7ElHZu41cndQ",
  authDomain: "progres-service.firebaseapp.com",
  projectId: "progres-service",
  storageBucket: "progres-service.firebasestorage.app",
  messagingSenderId: "726589505329",
  appId: "1:726589505329:web:af784eb2fe5e290fac3a10"
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const NAMA_KOLEKSI = "pesanan";
const modalUpdateEl = document.getElementById('modalUpdate');
const modalUpdate = modalUpdateEl ? new bootstrap.Modal(modalUpdateEl) : null;
let semuaData = [];
let unsubscribePesanan = null;
const imgKosong = "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'%3E%3Crect fill='%23E3ECE7' width='100' height='100'/%3E%3C/svg%3E";

const LABEL_KATEGORI = {
  SRV: "Servis & Bengkel",
  LND: "Laundry & Cuci Sepatu",
  JHT: "Jahit & Konveksi",
  PRT: "Studio & Percetakan"
};

function escapeHtml(teks) {
  return String(teks ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function prosesFotoRingan(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      reject(new Error("File yang dipilih harus berupa gambar."));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error("Format gambar tidak dapat diproses."));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxW = 500;
        const scale = img.width > maxW ? maxW / img.width : 1;
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.6));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function buatKodeNotaUnik(prefix) {
  const bersih = (prefix || "SRV").toUpperCase().replace(/[^A-Z]/g, "") || "SRV";
  let kode = "";
  let percobaan = 0;
  do {
    const angka = Math.floor(100 + Math.random() * 900);
    kode = `${bersih}-${angka}`;
    percobaan++;
  } while (semuaData.some(d => d.kode_nota === kode) && percobaan < 20);
  return kode;
}

function deteksiKategori(item) {
  if (item.nama_kategori) return item.nama_kategori;
  const kode = String(item.kode_nota || "").toUpperCase();
  if (kode.startsWith("LND-")) return LABEL_KATEGORI.LND;
  if (kode.startsWith("JHT-")) return LABEL_KATEGORI.JHT;
  if (kode.startsWith("PRT-")) return LABEL_KATEGORI.PRT;
  return LABEL_KATEGORI.SRV;
}

function filterData(kataKunci) {
  const kata = (kataKunci || "").trim().toLowerCase();
  if (!kata) return semuaData;
  return semuaData.filter(d => {
    const nama = (d.nama_pelanggan || "").toLowerCase();
    const kode = (d.kode_nota || "").toLowerCase();
    const barang = (d.nama_barang || "").toLowerCase();
    const kat = deteksiKategori(d).toLowerCase();
    return nama.includes(kata) || kode.includes(kata) || barang.includes(kata) || kat.includes(kata);
  });
}

function mulaiListenerPesanan() {
  if (unsubscribePesanan) return;
  unsubscribePesanan = onSnapshot(
    query(collection(db, NAMA_KOLEKSI), orderBy("waktu_buat", "desc")),
    (snapshot) => {
      semuaData = snapshot.docs.map(d => d.data());
      const cariEl = document.getElementById('cariNama');
      renderDaftar(filterData(cariEl ? cariEl.value : ""));
    },
    (err) => {
      const daftarEl = document.getElementById('daftarPesanan');
      if (daftarEl) {
        daftarEl.innerHTML = `<div class="text-center text-danger py-4">Gagal memuat data: ${escapeHtml(err.message)}</div>`;
      }
    }
  );
}

function hentikanListenerPesanan() {
  if (unsubscribePesanan) {
    unsubscribePesanan();
    unsubscribePesanan = null;
  }
}

async function prosesLogout() {
  const btnLogout = document.getElementById('btnLogout') || document.getElementById('btnKeluar');
  if (btnLogout) {
    btnLogout.disabled = true;
  }
  try {
    hentikanListenerPesanan();
    await signOut(auth);
    window.location.replace('login.html');
  } catch (err) {
    alert("Gagal keluar dari sesi: " + err.message);
    if (btnLogout) {
      btnLogout.disabled = false;
    }
  }
}

const btnLogoutEl = document.getElementById('btnLogout') || document.getElementById('btnKeluar');
if (btnLogoutEl) {
  btnLogoutEl.addEventListener('click', (e) => {
    e.preventDefault();
    prosesLogout();
  });
}

onAuthStateChanged(auth, (user) => {
  if (!user) {
    hentikanListenerPesanan();
    window.location.replace('login.html');
    return;
  }

  const infoAdminEl = document.getElementById('infoEmailAdmin');
  if (infoAdminEl && user.email) {
    infoAdminEl.textContent = user.email;
  }

  mulaiListenerPesanan();
});

const formTambahEl = document.getElementById('formTambah');
if (formTambahEl) {
  formTambahEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btnSimpanBaru');
    btn.disabled = true;
    btn.textContent = "Menyimpan...";

    try {
      const selectKat = document.getElementById('kategoriUsaha');
      const kategori = selectKat ? selectKat.value : "SRV";
      const kodeNota = buatKodeNotaUnik(kategori);
      const inputFile = document.getElementById('fileBefore');
      const file = inputFile && inputFile.files.length > 0 ? inputFile.files.item(0) : null;
      let base64Before = "";
      if (file) {
        base64Before = await prosesFotoRingan(file);
      }

      await setDoc(doc(db, NAMA_KOLEKSI, kodeNota), {
        kode_nota: kodeNota,
        kategori_usaha: kategori,
        nama_kategori: LABEL_KATEGORI[kategori] || LABEL_KATEGORI.SRV,
        nama_pelanggan: document.getElementById('namaPelanggan').value.trim(),
        no_wa: document.getElementById('noWa').value.replace(/[^0-9]/g, ''),
        nama_barang: document.getElementById('namaBarang').value.trim(),
        status: "Diterima",
        catatan_teknisi: "Pesanan telah diterima dan masuk antrean.",
        foto_before: base64Before,
        foto_proses: "",
        foto_after: "",
        waktu_buat: Date.now()
      });

      formTambahEl.reset();
      alert("Pesanan berhasil disimpan dengan Kode Nota: " + kodeNota);
    } catch (err) {
      alert("Gagal menyimpan: " + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Simpan Pesanan";
    }
  });
}

function formatNoWa(no) {
  if (!no) return "";
  let bersih = String(no).replace(/\D/g, "");
  if (bersih.startsWith("0")) {
    bersih = "62" + bersih.slice(1);
  }
  return bersih;
}

function buatLinkWa(item) {
  const noWaBersih = formatNoWa(item.no_wa);
  const linkCek = window.location.href.replace("admin.html", "cek.html") + "?nota=" + encodeURIComponent(item.kode_nota);
  const pesanWa = encodeURIComponent(
    `Halo Kak ${item.nama_pelanggan}, progres pesanan *${item.nama_barang}* (${item.kode_nota}) saat ini: *${item.status}*.\n\nLihat bukti foto & detailnya di sini:\n${linkCek}`
  );
  return `https://wa.me/${noWaBersih}?text=${pesanWa}`;
}

function renderDaftar(dataList) {
  const container = document.getElementById('daftarPesanan');
  if (!container) return;
  if (dataList.length === 0) {
    container.innerHTML = `<div class="text-center text-muted py-4">Belum ada data pesanan yang cocok.</div>`;
    return;
  }

  container.innerHTML = dataList.map(item => {
    const badgeColor = item.status === 'Siap Diambil'
      ? 'bg-success'
      : (item.status === 'Diproses' ? 'bg-warning text-dark' : 'bg-secondary');
    const thumb = item.foto_after || item.foto_proses || item.foto_before || imgKosong;
    const labelKategori = deteksiKategori(item);

    return `
      <div class="row-item p-3 d-flex flex-column flex-md-row align-items-stretch align-items-md-center justify-content-between gap-3">
        <div class="d-flex align-items-center gap-3">
          <img src="${thumb}" class="thumb-img" alt="Foto">
          <div class="overflow-hidden">
            <div class="d-flex align-items-center gap-2 flex-wrap">
              <span class="fw-bold">${escapeHtml(item.kode_nota)} — ${escapeHtml(item.nama_pelanggan)}</span>
              <span class="badge ${badgeColor}">${escapeHtml(item.status)}</span>
            </div>
            <span class="small text-muted d-block text-truncate">${escapeHtml(labelKategori)} • ${escapeHtml(item.nama_barang)}</span>
          </div>
        </div>
        <div class="d-flex gap-2">
          <button type="button" class="btn btn-outline-success btn-sm w-100 text-nowrap btn-wa" data-id="${escapeHtml(item.kode_nota)}">Kirim WA</button>
          <button type="button" class="btn btn-outline-dark btn-sm w-100 text-nowrap btn-edit" data-id="${escapeHtml(item.kode_nota)}">Update Detail</button>
          <button type="button" class="btn btn-outline-danger btn-sm w-100 text-nowrap btn-hapus" data-id="${escapeHtml(item.kode_nota)}" data-nama="${escapeHtml(item.nama_pelanggan)}">Hapus</button>
        </div>
      </div>
    `;
  }).join('');
}

const daftarPesananEl = document.getElementById('daftarPesanan');
if (daftarPesananEl) {
  daftarPesananEl.addEventListener('click', async (e) => {
    const btnWa = e.target.closest('.btn-wa');
    if (btnWa) {
      const item = semuaData.find(d => d.kode_nota === btnWa.getAttribute('data-id'));
      if (!item) return;
      const noWaBersih = formatNoWa(item.no_wa);
      if (!noWaBersih) {
        alert("Nomor WhatsApp pelanggan belum valid.");
        return;
      }
      window.open(buatLinkWa(item), '_blank', 'noopener,noreferrer');
      return;
    }

    const btnEdit = e.target.closest('.btn-edit');
    if (btnEdit) {
      const item = semuaData.find(d => d.kode_nota === btnEdit.getAttribute('data-id'));
      if (!item || !modalUpdate) return;
      document.getElementById('editNotaId').value = item.kode_nota;
      document.getElementById('modalNotaTitle').textContent = item.kode_nota;
      document.getElementById('modalFotoBefore').src = item.foto_before || imgKosong;
      document.getElementById('modalFotoProses').src = item.foto_proses || imgKosong;
      document.getElementById('modalFotoAfter').src = item.foto_after || imgKosong;
      document.getElementById('editStatus').value = item.status;
      document.getElementById('editCatatan').value = item.catatan_teknisi || "";
      document.getElementById('fileProses').value = "";
      document.getElementById('fileAfter').value = "";
      modalUpdate.show();
      return;
    }

    const btnHapus = e.target.closest('.btn-hapus');
    if (btnHapus) {
      const kode = btnHapus.getAttribute('data-id');
      const nama = btnHapus.getAttribute('data-nama');
      if (confirm(`Yakin ingin menghapus data pesanan ${kode} (${nama}) secara permanen?`)) {
        btnHapus.disabled = true;
        btnHapus.textContent = "Menghapus...";
        try {
          await deleteDoc(doc(db, NAMA_KOLEKSI, kode));
        } catch (err) {
          alert("Gagal menghapus data: " + err.message);
          btnHapus.disabled = false;
          btnHapus.textContent = "Hapus";
        }
      }
    }
  });
}

const btnSimpanUpdateEl = document.getElementById('btnSimpanUpdate');
if (btnSimpanUpdateEl) {
  btnSimpanUpdateEl.addEventListener('click', async () => {
    const btn = btnSimpanUpdateEl;
    btn.disabled = true;
    btn.textContent = "Menyimpan...";
    const kode = document.getElementById('editNotaId').value;

    try {
      const updateData = {
        status: document.getElementById('editStatus').value,
        catatan_teknisi: document.getElementById('editCatatan').value.trim()
      };

      const inProses = document.getElementById('fileProses');
      if (inProses && inProses.files.length > 0) {
        updateData.foto_proses = await prosesFotoRingan(inProses.files.item(0));
      }

      const inAfter = document.getElementById('fileAfter');
      if (inAfter && inAfter.files.length > 0) {
        updateData.foto_after = await prosesFotoRingan(inAfter.files.item(0));
      }

      await updateDoc(doc(db, NAMA_KOLEKSI, kode), updateData);
      if (modalUpdate) modalUpdate.hide();
    } catch (err) {
      alert("Gagal memperbarui: " + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Simpan Perubahan";
    }
  });
}

const cariNamaEl = document.getElementById('cariNama');
if (cariNamaEl) {
  cariNamaEl.addEventListener('input', (e) => {
    renderDaftar(filterData(e.target.value));
  });
}
