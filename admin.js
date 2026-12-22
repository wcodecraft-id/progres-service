import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  limit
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
const db = getFirestore(app);

const NAMA_KOLEKSI = "pesanan";
const KOLEKSI_DRAFT = "draft_pesanan";
const DRAFT_STORAGE_KEY = "kabarjasa_draft_pesanan_v1";
const BATAS_AWAL = 30;

let semuaData = [];
let semuaDraft = [];
let draftTerhapus = new Set();
let draftAktif = null;
let unsubscribePesanan = null;
let unsubscribeDraft = null;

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
        const canvas = document.createElement("canvas");
        const maxW = 500;
        const scale = img.width > maxW ? maxW / img.width : 1;
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.6));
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
  } while (semuaData.some((d) => d.kode_nota === kode) && percobaan < 20);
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

function formatNoWa(no) {
  if (!no) return "";
  let bersih = String(no).replace(/\D/g, "");
  if (bersih.startsWith("0")) {
    bersih = "62" + bersih.slice(1);
  } else if (bersih.startsWith("8")) {
    bersih = "62" + bersih;
  }
  if (!bersih.startsWith("628") || bersih.length < 10 || bersih.length > 15) {
    return "";
  }
  return bersih;
}

function resetFormTambah() {
  const formEl = document.getElementById("formTambah");
  if (!formEl) return;
  formEl.reset();
  const selectKat = document.getElementById("kategoriUsaha");
  if (selectKat) selectKat.value = "SRV";
}

function muatDraftLokal() {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function simpanDraftLokal(list) {
  try {
    if (!list.length) {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } else {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(list));
    }
  } catch (_) {}
}

function gabungkanDraft(firestoreDocs) {
  const map = new Map();

  // Hanya masukkan draf lokal yang benar-benar pending offline (belum tersinkron ke Firestore)
  muatDraftLokal().forEach((d) => {
    if (!d?.kode_draft || d.synced_firestore === true || draftTerhapus.has(d.kode_draft)) return;
    map.set(d.kode_draft, { ...d, _source: "local" });
  });

  firestoreDocs.forEach((docSnap) => {
    const data = docSnap.data() || {};
    const kode = data.kode_draft || docSnap.id;
    if (draftTerhapus.has(kode) || draftTerhapus.has(docSnap.id)) return;
    map.set(kode, {
      ...data,
      kode_draft: kode,
      _docId: docSnap.id,
      _source: "firestore"
    });
  });

  return Array.from(map.values()).sort((a, b) => (b.waktu_buat || 0) - (a.waktu_buat || 0));
}

function renderDraftUtama() {
  const container = document.getElementById("daftarDraftDemo");
  if (!container) return;

  if (semuaDraft.length === 0) {
    container.innerHTML = `<div class="text-muted small py-2">Belum ada draf permintaan dari beranda.</div>`;
    return;
  }

  container.innerHTML = semuaDraft
    .map((draft) => {
      const aktif = draftAktif?.kode_draft === draft.kode_draft ? "border-success bg-light" : "";
      const kat = draft.kategori_utama || LABEL_KATEGORI[draft.prefix_nota] || LABEL_KATEGORI.SRV;
      return `
        <div class="border rounded-3 p-2 p-md-3 mb-2 d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-2 ${aktif}">
          <div class="small">
            <span class="fw-bold">${escapeHtml(draft.kode_draft)}</span>
            <span class="badge bg-secondary ms-1">${escapeHtml(kat)}</span>
            <div class="text-muted">
              ${escapeHtml(draft.layanan || "-")} • <strong>${escapeHtml(draft.nama_pelanggan || "-")}</strong> • WA: ${escapeHtml(draft.no_wa || "-")}
            </div>
          </div>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-sage btn-sm text-nowrap btn-pakai-draft" data-kode="${escapeHtml(draft.kode_draft)}">Isi ke Form</button>
            <button type="button" class="btn btn-outline-danger btn-sm text-nowrap btn-tolak-draft" data-kode="${escapeHtml(draft.kode_draft)}">Hapus</button>
          </div>
        </div>
      `;
    })
    .join("");
}

function isiFormDariDraft(draft) {
  if (!draft) return;
  draftAktif = draft;

  const selectKat = document.getElementById("kategoriUsaha");
  if (selectKat && LABEL_KATEGORI[draft.prefix_nota]) {
    selectKat.value = draft.prefix_nota;
  }

  const inputNama = document.getElementById("namaPelanggan");
  if (inputNama) inputNama.value = draft.nama_pelanggan || "";

  const inputWa = document.getElementById("noWa");
  if (inputWa) inputWa.value = formatNoWa(draft.no_wa) || draft.no_wa || "";

  const inputBarang = document.getElementById("namaBarang");
  if (inputBarang) inputBarang.value = draft.layanan || "";

  const infoEl = document.getElementById("infoDraftAktif");
  if (infoEl) {
    const kat = draft.kategori_utama || LABEL_KATEGORI[draft.prefix_nota] || LABEL_KATEGORI.SRV;
    infoEl.textContent = `Form terisi dari ${draft.kode_draft} (${kat} — ${draft.layanan || "-"}). Verifikasi/edit data lalu klik Simpan Pesanan.`;
    infoEl.classList.remove("d-none");
  }

  renderDraftUtama();
  document.getElementById("formTambah")?.scrollIntoView({ behavior: "smooth", block: "center" });
}

async function hapusDraft(draft, options = {}) {
  if (!draft) return;
  const silent = Boolean(options.silent);

  const kodeTarget = draft.kode_draft;
  const docIdTarget = draft._docId;
  const snapshotSebelumnya = [...semuaDraft];
  const draftAktifSebelumnya = draftAktif;
  const sedangAktifDiForm = draftAktif?.kode_draft === kodeTarget;

  // Tandai terhapus agar snapshot lama yang datang belakangan tidak memunculkan kembali
  draftTerhapus.add(kodeTarget);
  if (docIdTarget) draftTerhapus.add(docIdTarget);

  // Hapus dari localStorage
  const sisaLokal = muatDraftLokal().filter((d) => d.kode_draft !== kodeTarget);
  simpanDraftLokal(sisaLokal);

  // Optimistic update: langsung hilangkan dari UI & kembalikan form jika draft aktif dihapus
  semuaDraft = semuaDraft.filter((d) => d.kode_draft !== kodeTarget);
  if (sedangAktifDiForm) {
    draftAktif = null;
    document.getElementById("infoDraftAktif")?.classList.add("d-none");
    if (!silent) resetFormTambah();
  }
  renderDraftUtama();

  if (docIdTarget) {
    try {
      await deleteDoc(doc(db, KOLEKSI_DRAFT, docIdTarget));
    } catch (err) {
      console.warn("Gagal menghapus draf di Firestore:", err);
      draftTerhapus.delete(kodeTarget);
      draftTerhapus.delete(docIdTarget);

      if (draft._source === "local") {
        simpanDraftLokal([...muatDraftLokal(), draft]);
      }

      if (silent) {
        semuaDraft = snapshotSebelumnya.filter((d) => d.kode_draft !== kodeTarget);
        renderDraftUtama();
        return;
      }

      semuaDraft = snapshotSebelumnya;
      draftAktif = draftAktifSebelumnya;
      if (draftAktif) {
        isiFormDariDraft(draftAktif);
      }
      renderDraftUtama();
      alert("Gagal menghapus draf di server: " + err.message);
    }
  }
}

async function kosongkanSemuaDraft() {
  const daftarTarget = [...semuaDraft];
  const draftAktifSebelumnya = draftAktif;

  simpanDraftLokal([]);
  daftarTarget.forEach((d) => {
    if (d?.kode_draft) draftTerhapus.add(d.kode_draft);
    if (d?._docId) draftTerhapus.add(d._docId);
  });

  semuaDraft = [];
  draftAktif = null;
  document.getElementById("infoDraftAktif")?.classList.add("d-none");
  resetFormTambah();
  renderDraftUtama();

  const docsToDelete = daftarTarget.filter((d) => d?._docId);
  if (!docsToDelete.length) return;

  const results = await Promise.allSettled(
    docsToDelete.map((d) => deleteDoc(doc(db, KOLEKSI_DRAFT, d._docId)))
  );

  const gagal = [];
  results.forEach((res, idx) => {
    const item = docsToDelete[idx];
    if (res.status === "rejected") {
      console.warn("Gagal menghapus draf:", item.kode_draft, res.reason);
      draftTerhapus.delete(item.kode_draft);
      draftTerhapus.delete(item._docId);
      gagal.push(item);
    }
  });

  if (gagal.length) {
    semuaDraft = gagal;
    draftAktif = draftAktifSebelumnya;
    renderDraftUtama();
    alert(`Sebagian draf (${gagal.length}) gagal dihapus di server. Coba muat ulang halaman.`);
  }
}

window.addEventListener("draft-clear-all-requested", () => {
  kosongkanSemuaDraft();
});

window.addEventListener("draft-local-cleared", () => {
  const aktifAdalahLokal = draftAktif?._source === "local";
  semuaDraft = semuaDraft.filter((d) => d._source !== "local");
  if (aktifAdalahLokal) {
    draftAktif = null;
    document.getElementById("infoDraftAktif")?.classList.add("d-none");
    resetFormTambah();
  }
  renderDraftUtama();
});

function filterData(kataKunci) {
  const kata = (kataKunci || "").trim().toLowerCase();
  if (!kata) return semuaData;
  return semuaData.filter((d) => {
    const nama = (d.nama_pelanggan || "").toLowerCase();
    const kode = (d.kode_nota || "").toLowerCase();
    const barang = (d.nama_barang || "").toLowerCase();
    const kat = deteksiKategori(d).toLowerCase();
    return nama.includes(kata) || kode.includes(kata) || barang.includes(kata) || kat.includes(kata);
  });
}

function mulaiListenerPesanan() {
  if (!unsubscribePesanan) {
    const qPesanan = query(
      collection(db, NAMA_KOLEKSI),
      orderBy("waktu_buat", "desc"),
      limit(BATAS_AWAL)
    );

    unsubscribePesanan = onSnapshot(
      qPesanan,
      (snapshot) => {
        semuaData = snapshot.docs.map((d) => d.data());
        const cariEl = document.getElementById("cariNama");
        renderDaftar(filterData(cariEl ? cariEl.value : ""));
      },
      (err) => {
        const daftarEl = document.getElementById("daftarPesanan");
        if (daftarEl) {
          daftarEl.innerHTML = `<div class="text-center text-danger py-4">Gagal memuat data: ${escapeHtml(err.message)}</div>`;
        }
      }
    );
  }

  if (!unsubscribeDraft) {
    const qDraft = query(
      collection(db, KOLEKSI_DRAFT),
      orderBy("waktu_buat", "desc"),
      limit(BATAS_AWAL)
    );

    semuaDraft = gabungkanDraft([]);
    renderDraftUtama();

    unsubscribeDraft = onSnapshot(
      qDraft,
      (snapshot) => {
        const adaDiServer = new Set(snapshot.docs.map((d) => d.id));
        draftTerhapus.forEach((id) => {
          if (!adaDiServer.has(id)) draftTerhapus.delete(id);
        });

        semuaDraft = gabungkanDraft(snapshot.docs);
        renderDraftUtama();
        cekDraftDariUrl();
      },
      (err) => {
        console.warn("Listener draft Firestore gagal, pakai cache lokal:", err);
        semuaDraft = gabungkanDraft([]);
        renderDraftUtama();
        cekDraftDariUrl();
      }
    );
  }
}

let draftUrlSudahDicek = false;
function cekDraftDariUrl() {
  if (draftUrlSudahDicek) return;
  const paramsAdmin = new URLSearchParams(window.location.search);
  const kodeDraftUrl = (paramsAdmin.get("draft") || "").trim().toUpperCase();
  if (!kodeDraftUrl) return;

  const draftCocok = semuaDraft.find(
    (d) => String(d.kode_draft || "").toUpperCase() === kodeDraftUrl
  );
  if (draftCocok) {
    draftUrlSudahDicek = true;
    isiFormDariDraft(draftCocok);
  }
}

const daftarDraftEl = document.getElementById("daftarDraftDemo");
if (daftarDraftEl) {
  daftarDraftEl.addEventListener("click", async (e) => {
    const btnPakai = e.target.closest(".btn-pakai-draft");
    if (btnPakai) {
      const kode = btnPakai.getAttribute("data-kode");
      const draft = semuaDraft.find((d) => d.kode_draft === kode);
      isiFormDariDraft(draft);
      return;
    }

    const btnTolak = e.target.closest(".btn-tolak-draft");
    if (btnTolak) {
      const kode = btnTolak.getAttribute("data-kode");
      const draft = semuaDraft.find((d) => d.kode_draft === kode);
      if (draft && confirm(`Hapus draf ${kode} dari antrean?`)) {
        btnTolak.disabled = true;
        btnTolak.textContent = "Menghapus...";
        await hapusDraft(draft);
      }
    }
  });
}

const formTambahEl = document.getElementById("formTambah");
if (formTambahEl) {
  formTambahEl.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("btnSimpanBaru");
    btn.disabled = true;
    btn.textContent = "Menyimpan...";

    try {
      const selectKat = document.getElementById("kategoriUsaha");
      const kategori = selectKat ? selectKat.value : "SRV";
      const kodeNota = buatKodeNotaUnik(kategori);
      const inputFile = document.getElementById("fileBefore");
      const file = inputFile && inputFile.files.length > 0 ? inputFile.files.item(0) : null;
      let base64Before = "";
      if (file) {
        base64Before = await prosesFotoRingan(file);
      }

      const noWaValid = formatNoWa(document.getElementById("noWa").value);
      if (!noWaValid) {
        alert("Nomor WhatsApp tidak valid. Gunakan format 08... atau 628... (10–15 digit).");
        btn.disabled = false;
        btn.textContent = "Simpan Pesanan";
        return;
      }

      await setDoc(doc(db, NAMA_KOLEKSI, kodeNota), {
        kode_nota: kodeNota,
        kategori_usaha: kategori,
        nama_kategori: LABEL_KATEGORI[kategori] || LABEL_KATEGORI.SRV,
        nama_pelanggan: document.getElementById("namaPelanggan").value.trim(),
        no_wa: noWaValid,
        nama_barang: document.getElementById("namaBarang").value.trim(),
        status: "Diterima Admin",
        catatan_teknisi: "Pesanan telah diverifikasi dan masuk antrean.",
        foto_before: base64Before,
        foto_proses: "",
        foto_after: "",
        waktu_buat: Date.now()
      });

      const draftUntukDihapus = draftAktif;
      draftAktif = null;
      document.getElementById("infoDraftAktif")?.classList.add("d-none");
      resetFormTambah();

      if (draftUntukDihapus) {
        await hapusDraft(draftUntukDihapus, { silent: true });
      }

      alert("Pesanan berhasil disimpan dengan Kode Nota: " + kodeNota);
    } catch (err) {
      alert("Gagal menyimpan: " + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Simpan Pesanan";
    }
  });
}

function buatLinkWa(item) {
  const noWaBersih = formatNoWa(item.no_wa);
  const labelKategori = deteksiKategori(item);
  const catatan = item.catatan_teknisi ? `\nCatatan: _${item.catatan_teknisi}_` : "";
  const linkCek = window.location.href.replace("admin.html", "cek.html") + "?nota=" + encodeURIComponent(item.kode_nota);
  const pesanWa = encodeURIComponent(
    `*KabarJasa — Update Progres Pesanan*\n\n` +
    `Halo Kak *${item.nama_pelanggan}*,\n` +
    `• *Kode Nota:* ${item.kode_nota}\n` +
    `• *Layanan:* ${labelKategori}\n` +
    `• *Barang/Jasa:* ${item.nama_barang}\n` +
    `• *Status Saat Ini:* *${item.status}*` +
    `${catatan}\n\n` +
    `Pantau bukti foto & detail progresnya di sini:\n${linkCek}`
  );
  return `https://wa.me/${noWaBersih}?text=${pesanWa}`;
}

function renderDaftar(dataList) {
  const container = document.getElementById("daftarPesanan");
  if (!container) return;
  if (dataList.length === 0) {
    container.innerHTML = `<div class="text-center text-muted py-4">Belum ada data pesanan yang cocok.</div>`;
    return;
  }

  container.innerHTML = dataList
    .map((item) => {
      const badgeColor =
        item.status === "Siap Diambil"
          ? "bg-success"
          : item.status === "Diproses"
          ? "bg-warning text-dark"
          : "bg-secondary";
      const thumb = item.foto_after || item.foto_proses || item.foto_before || imgKosong;
      const labelKategori = deteksiKategori(item);

      return `
        <div class="row-item p-3 d-flex flex-column flex-md-row align-items-stretch align-items-md-center justify-content-between gap-3">
          <div class="d-flex align-items-center gap-3">
            <img src="${thumb}" class="thumb-img" alt="Foto" loading="lazy">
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
    })
    .join("");
}

const daftarPesananEl = document.getElementById("daftarPesanan");
if (daftarPesananEl) {
  daftarPesananEl.addEventListener("click", async (e) => {
    const btnWa = e.target.closest(".btn-wa");
    if (btnWa) {
      const item = semuaData.find((d) => d.kode_nota === btnWa.getAttribute("data-id"));
      if (!item) return;
      const noWaBersih = formatNoWa(item.no_wa);
      if (!noWaBersih) {
        alert("Nomor WhatsApp pelanggan belum valid.");
        return;
      }
      window.open(buatLinkWa(item), "_blank", "noopener,noreferrer");
      return;
    }

    const btnEdit = e.target.closest(".btn-edit");
    if (btnEdit) {
      const item = semuaData.find((d) => d.kode_nota === btnEdit.getAttribute("data-id"));
      const modalEl = document.getElementById("modalUpdate");
      if (!item || !modalEl || !window.bootstrap) return;
      document.getElementById("editNotaId").value = item.kode_nota;
      document.getElementById("modalNotaTitle").textContent = item.kode_nota;
      document.getElementById("modalFotoBefore").src = item.foto_before || imgKosong;
      document.getElementById("modalFotoProses").src = item.foto_proses || imgKosong;
      document.getElementById("modalFotoAfter").src = item.foto_after || imgKosong;
      document.getElementById("editStatus").value = item.status;
      document.getElementById("editCatatan").value = item.catatan_teknisi || "";
      document.getElementById("fileProses").value = "";
      document.getElementById("fileAfter").value = "";
      window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
      return;
    }

    const btnHapus = e.target.closest(".btn-hapus");
    if (btnHapus) {
      const kode = btnHapus.getAttribute("data-id");
      const nama = btnHapus.getAttribute("data-nama");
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

const btnSimpanUpdateEl = document.getElementById("btnSimpanUpdate");
if (btnSimpanUpdateEl) {
  btnSimpanUpdateEl.addEventListener("click", async () => {
    const btn = btnSimpanUpdateEl;
    btn.disabled = true;
    btn.textContent = "Menyimpan...";
    const kode = document.getElementById("editNotaId").value;

    try {
      const updateData = {
        status: document.getElementById("editStatus").value,
        catatan_teknisi: document.getElementById("editCatatan").value.trim()
      };

      const inProses = document.getElementById("fileProses");
      if (inProses && inProses.files.length > 0) {
        updateData.foto_proses = await prosesFotoRingan(inProses.files.item(0));
      }

      const inAfter = document.getElementById("fileAfter");
      if (inAfter && inAfter.files.length > 0) {
        updateData.foto_after = await prosesFotoRingan(inAfter.files.item(0));
      }

      await updateDoc(doc(db, NAMA_KOLEKSI, kode), updateData);
      const modalEl = document.getElementById("modalUpdate");
      if (modalEl && window.bootstrap) {
        window.bootstrap.Modal.getOrCreateInstance(modalEl).hide();
      }
    } catch (err) {
      alert("Gagal memperbarui: " + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Simpan Perubahan";
    }
  });
}

const cariNamaEl = document.getElementById("cariNama");
if (cariNamaEl) {
  cariNamaEl.addEventListener("input", (e) => {
    renderDaftar(filterData(e.target.value));
  });
}

mulaiListenerPesanan();
