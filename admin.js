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

// --- Konfigurasi & Konstanta ---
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

const KOLEKSI_PESANAN = "pesanan";
const KOLEKSI_DRAFT = "draft_pesanan";
const DRAFT_STORAGE_KEY = "kabarjasa_draft_pesanan_v1";
const BATAS_AWAL = 30;
const JEDA_RECONNECT_MS = 1200;

const IMG_KOSONG =
  "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'%3E%3Crect fill='%23E3ECE7' width='100' height='100'/%3E%3C/svg%3E";

const LABEL_KATEGORI = {
  SRV: "Servis & Bengkel",
  LND: "Laundry & Cuci Sepatu",
  JHT: "Jahit & Konveksi",
  PRT: "Studio & Percetakan"
};

// --- State ---
let semuaData = [];
let semuaDraft = [];
let draftTerhapus = new Set();
let draftAktif = null;
let draftUrlSudahDicek = false;
let unsubscribePesanan = null;
let unsubscribeDraft = null;
let timerReconnect = null;
let waktuTerakhirHidden = 0;

// --- Referensi DOM ---
const el = {
  formTambah: document.getElementById("formTambah"),
  btnSimpanBaru: document.getElementById("btnSimpanBaru"),
  kategoriUsaha: document.getElementById("kategoriUsaha"),
  namaPelanggan: document.getElementById("namaPelanggan"),
  noWa: document.getElementById("noWa"),
  namaBarang: document.getElementById("namaBarang"),
  fileBefore: document.getElementById("fileBefore"),
  infoDraftAktif: document.getElementById("infoDraftAktif"),
  daftarDraft: document.getElementById("daftarDraftDemo"),
  daftarPesanan: document.getElementById("daftarPesanan"),
  cariNama: document.getElementById("cariNama"),
  modalUpdate: document.getElementById("modalUpdate"),
  editNotaId: document.getElementById("editNotaId"),
  modalNotaTitle: document.getElementById("modalNotaTitle"),
  modalFotoBefore: document.getElementById("modalFotoBefore"),
  modalFotoProses: document.getElementById("modalFotoProses"),
  modalFotoAfter: document.getElementById("modalFotoAfter"),
  editStatus: document.getElementById("editStatus"),
  editCatatan: document.getElementById("editCatatan"),
  fileProses: document.getElementById("fileProses"),
  fileAfter: document.getElementById("fileAfter"),
  btnSimpanUpdate: document.getElementById("btnSimpanUpdate")
};

// --- Utilitas ---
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
  if (bersih.startsWith("0")) bersih = "62" + bersih.slice(1);
  else if (bersih.startsWith("8")) bersih = "62" + bersih;

  if (!bersih.startsWith("628") || bersih.length < 10 || bersih.length > 15) {
    return "";
  }
  return bersih;
}

function buatLinkCekNota(kodeNota) {
  const url = new URL("cek.html", window.location.href);
  url.searchParams.set("nota", kodeNota);
  return url.toString();
}

function buatLinkWa(item) {
  const noWaBersih = formatNoWa(item.no_wa);
  const labelKategori = deteksiKategori(item);
  const catatan = item.catatan_teknisi ? `\nCatatan: _${item.catatan_teknisi}_` : "";
  const linkCek = buatLinkCekNota(item.kode_nota);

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

function resetDraftAktifUI(resetForm = false) {
  draftAktif = null;
  el.infoDraftAktif?.classList.add("d-none");
  if (resetForm && el.formTambah) {
    el.formTambah.reset();
    if (el.kategoriUsaha) el.kategoriUsaha.value = "SRV";
  }
}

// --- Penyimpanan & Sinkronisasi Draft ---
function muatDraftLokal() {
  try {
    const parsed = JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function simpanDraftLokal(list) {
  try {
    if (!list.length) localStorage.removeItem(DRAFT_STORAGE_KEY);
    else localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(list));
  } catch (_) {}
}

function gabungkanDraft(firestoreDocs) {
  const map = new Map();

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

function isiFormDariDraft(draft) {
  if (!draft) return;
  draftAktif = draft;

  if (el.kategoriUsaha && LABEL_KATEGORI[draft.prefix_nota]) {
    el.kategoriUsaha.value = draft.prefix_nota;
  }
  if (el.namaPelanggan) el.namaPelanggan.value = draft.nama_pelanggan || "";
  if (el.noWa) el.noWa.value = formatNoWa(draft.no_wa) || draft.no_wa || "";
  if (el.namaBarang) el.namaBarang.value = draft.layanan || "";

  if (el.infoDraftAktif) {
    const kat = draft.kategori_utama || LABEL_KATEGORI[draft.prefix_nota] || LABEL_KATEGORI.SRV;
    el.infoDraftAktif.textContent = `Form terisi dari ${draft.kode_draft} (${kat} — ${draft.layanan || "-"}). Verifikasi/edit data lalu klik Simpan Pesanan.`;
    el.infoDraftAktif.classList.remove("d-none");
  }

  renderDraftUtama();
  el.formTambah?.scrollIntoView({ behavior: "smooth", block: "center" });
}

async function hapusDraft(draft, { silent = false } = {}) {
  if (!draft) return;

  const kodeTarget = draft.kode_draft;
  const docIdTarget = draft._docId;
  const snapshotSebelumnya = [...semuaDraft];
  const draftAktifSebelumnya = draftAktif;
  const sedangAktifDiForm = draftAktif?.kode_draft === kodeTarget;

  draftTerhapus.add(kodeTarget);
  if (docIdTarget) draftTerhapus.add(docIdTarget);

  simpanDraftLokal(muatDraftLokal().filter((d) => d.kode_draft !== kodeTarget));

  semuaDraft = semuaDraft.filter((d) => d.kode_draft !== kodeTarget);
  if (sedangAktifDiForm) resetDraftAktifUI(!silent);
  renderDraftUtama();

  if (!docIdTarget) return;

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
    if (draftAktif) isiFormDariDraft(draftAktif);
    renderDraftUtama();
    alert("Gagal menghapus draf di server: " + err.message);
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
  resetDraftAktifUI(true);
  renderDraftUtama();

  const docsToDelete = daftarTarget.filter((d) => d?._docId);
  if (!docsToDelete.length) return;

  const results = await Promise.allSettled(
    docsToDelete.map((d) => deleteDoc(doc(db, KOLEKSI_DRAFT, d._docId)))
  );

  const gagal = results.reduce((acc, res, idx) => {
    if (res.status === "rejected") {
      const item = docsToDelete[idx];
      console.warn("Gagal menghapus draf:", item.kode_draft, res.reason);
      draftTerhapus.delete(item.kode_draft);
      draftTerhapus.delete(item._docId);
      acc.push(item);
    }
    return acc;
  }, []);

  if (gagal.length) {
    semuaDraft = gagal;
    draftAktif = draftAktifSebelumnya;
    renderDraftUtama();
    alert(`Sebagian draf (${gagal.length}) gagal dihapus di server. Coba muat ulang halaman.`);
  }
}

// --- Render UI ---
function renderDraftUtama() {
  if (!el.daftarDraft) return;

  if (!semuaDraft.length) {
    el.daftarDraft.innerHTML = `<div class="text-muted small py-2">Belum ada draf permintaan dari beranda.</div>`;
    return;
  }

  el.daftarDraft.innerHTML = semuaDraft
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

function filterData(kataKunci) {
  const kata = (kataKunci || "").trim().toLowerCase();
  if (!kata) return semuaData;
  return semuaData.filter((d) => {
    const teks = `${d.nama_pelanggan || ""} ${d.kode_nota || ""} ${d.nama_barang || ""} ${deteksiKategori(d)}`.toLowerCase();
    return teks.includes(kata);
  });
}

function renderDaftar(dataList) {
  if (!el.daftarPesanan) return;

  if (!dataList.length) {
    el.daftarPesanan.innerHTML = `<div class="text-center text-muted py-4">Belum ada data pesanan yang cocok.</div>`;
    return;
  }

  el.daftarPesanan.innerHTML = dataList
    .map((item) => {
      const badgeColor =
        item.status === "Siap Diambil"
          ? "bg-success"
          : item.status === "Diproses"
          ? "bg-warning text-dark"
          : "bg-secondary";
      const thumb = item.foto_after || item.foto_proses || item.foto_before || IMG_KOSONG;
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

function cekDraftDariUrl() {
  if (draftUrlSudahDicek) return;
  const kodeDraftUrl = (new URLSearchParams(window.location.search).get("draft") || "").trim().toUpperCase();
  if (!kodeDraftUrl) return;

  const draftCocok = semuaDraft.find(
    (d) => String(d.kode_draft || "").toUpperCase() === kodeDraftUrl
  );
  if (draftCocok) {
    draftUrlSudahDicek = true;
    isiFormDariDraft(draftCocok);
  }
}

// --- Listener Firestore ---
function pasangListenerPesanan(paksaReset = false) {
  if (paksaReset && unsubscribePesanan) {
    unsubscribePesanan();
    unsubscribePesanan = null;
  }
  if (unsubscribePesanan) return;

  const qPesanan = query(
    collection(db, KOLEKSI_PESANAN),
    orderBy("waktu_buat", "desc"),
    limit(BATAS_AWAL)
  );

  unsubscribePesanan = onSnapshot(
    qPesanan,
    (snapshot) => {
      semuaData = snapshot.docs.map((d) => d.data());
      renderDaftar(filterData(el.cariNama ? el.cariNama.value : ""));
    },
    (err) => {
      console.warn("Listener pesanan Firestore terputus:", err);
      if (el.daftarPesanan && !semuaData.length) {
        el.daftarPesanan.innerHTML = `<div class="text-center text-danger py-4">Gagal memuat data: ${escapeHtml(err.message)}</div>`;
      }
    }
  );
}

function pasangListenerDraft(paksaReset = false) {
  if (paksaReset && unsubscribeDraft) {
    unsubscribeDraft();
    unsubscribeDraft = null;
  }
  if (unsubscribeDraft) return;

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

function mulaiListenerPesanan() {
  pasangListenerPesanan(false);
  pasangListenerDraft(false);
}

function jadwalkanReconnectListener() {
  if (timerReconnect) clearTimeout(timerReconnect);
  timerReconnect = setTimeout(() => {
    timerReconnect = null;
    if (!navigator.onLine) return;
    pasangListenerPesanan(true);
    pasangListenerDraft(true);
  }, JEDA_RECONNECT_MS);
}

// --- Event Listeners ---
window.addEventListener("online", jadwalkanReconnectListener);

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    waktuTerakhirHidden = Date.now();
    return;
  }
  const durasiHidden = waktuTerakhirHidden ? Date.now() - waktuTerakhirHidden : 0;
  if (navigator.onLine && durasiHidden >= 5000) {
    jadwalkanReconnectListener();
  }
});

window.addEventListener("draft-clear-all-requested", kosongkanSemuaDraft);

window.addEventListener("draft-local-cleared", () => {
  const aktifAdalahLokal = draftAktif?._source === "local";
  semuaDraft = semuaDraft.filter((d) => d._source !== "local");
  if (aktifAdalahLokal) resetDraftAktifUI(true);
  renderDraftUtama();
});

el.daftarDraft?.addEventListener("click", async (e) => {
  const btnPakai = e.target.closest(".btn-pakai-draft");
  if (btnPakai) {
    const kode = btnPakai.getAttribute("data-kode");
    isiFormDariDraft(semuaDraft.find((d) => d.kode_draft === kode));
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

el.formTambah?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!el.btnSimpanBaru) return;

  el.btnSimpanBaru.disabled = true;
  el.btnSimpanBaru.textContent = "Menyimpan...";

  try {
    const kategori = el.kategoriUsaha ? el.kategoriUsaha.value : "SRV";
    const noWaValid = formatNoWa(el.noWa?.value);
    if (!noWaValid) {
      alert("Nomor WhatsApp tidak valid. Gunakan format 08... atau 628... (10–15 digit).");
      return;
    }

    const file = el.fileBefore?.files?.length ? el.fileBefore.files.item(0) : null;
    const base64Before = file ? await prosesFotoRingan(file) : "";
    const kodeNota = buatKodeNotaUnik(kategori);

    await setDoc(doc(db, KOLEKSI_PESANAN, kodeNota), {
      kode_nota: kodeNota,
      kategori_usaha: kategori,
      nama_kategori: LABEL_KATEGORI[kategori] || LABEL_KATEGORI.SRV,
      nama_pelanggan: el.namaPelanggan?.value.trim() || "",
      no_wa: noWaValid,
      nama_barang: el.namaBarang?.value.trim() || "",
      status: "Diterima Admin",
      catatan_teknisi: "Pesanan telah diverifikasi dan masuk antrean.",
      foto_before: base64Before,
      foto_proses: "",
      foto_after: "",
      waktu_buat: Date.now()
    });

    const draftUntukDihapus = draftAktif;
    resetDraftAktifUI(true);
    if (draftUntukDihapus) await hapusDraft(draftUntukDihapus, { silent: true });

    alert("Pesanan berhasil disimpan dengan Kode Nota: " + kodeNota);
  } catch (err) {
    alert("Gagal menyimpan: " + err.message);
  } finally {
    el.btnSimpanBaru.disabled = false;
    el.btnSimpanBaru.textContent = "Simpan Pesanan";
  }
});

el.daftarPesanan?.addEventListener("click", async (e) => {
  const btnWa = e.target.closest(".btn-wa");
  if (btnWa) {
    const item = semuaData.find((d) => d.kode_nota === btnWa.getAttribute("data-id"));
    if (!item) return;
    if (!formatNoWa(item.no_wa)) {
      alert("Nomor WhatsApp pelanggan belum valid.");
      return;
    }
    window.open(buatLinkWa(item), "_blank", "noopener,noreferrer");
    return;
  }

  const btnEdit = e.target.closest(".btn-edit");
  if (btnEdit) {
    const item = semuaData.find((d) => d.kode_nota === btnEdit.getAttribute("data-id"));
    if (!item || !el.modalUpdate || !window.bootstrap) return;

    el.editNotaId.value = item.kode_nota;
    el.modalNotaTitle.textContent = item.kode_nota;
    el.modalFotoBefore.src = item.foto_before || IMG_KOSONG;
    el.modalFotoProses.src = item.foto_proses || IMG_KOSONG;
    el.modalFotoAfter.src = item.foto_after || IMG_KOSONG;
    el.editStatus.value = item.status;
    el.editCatatan.value = item.catatan_teknisi || "";
    el.fileProses.value = "";
    el.fileAfter.value = "";

    window.bootstrap.Modal.getOrCreateInstance(el.modalUpdate).show();
    return;
  }

  const btnHapus = e.target.closest(".btn-hapus");
  if (btnHapus) {
    const kode = btnHapus.getAttribute("data-id");
    const nama = btnHapus.getAttribute("data-nama");
    if (!confirm(`Yakin ingin menghapus data pesanan ${kode} (${nama}) secara permanen?`)) return;

    btnHapus.disabled = true;
    btnHapus.textContent = "Menghapus...";
    try {
      await deleteDoc(doc(db, KOLEKSI_PESANAN, kode));
    } catch (err) {
      alert("Gagal menghapus data: " + err.message);
      btnHapus.disabled = false;
      btnHapus.textContent = "Hapus";
    }
  }
});

el.btnSimpanUpdate?.addEventListener("click", async () => {
  const btn = el.btnSimpanUpdate;
  btn.disabled = true;
  btn.textContent = "Menyimpan...";

  try {
    const kode = el.editNotaId?.value;
    const updateData = {
      status: el.editStatus?.value,
      catatan_teknisi: el.editCatatan?.value.trim() || ""
    };

    if (el.fileProses?.files?.length) {
      updateData.foto_proses = await prosesFotoRingan(el.fileProses.files.item(0));
    }
    if (el.fileAfter?.files?.length) {
      updateData.foto_after = await prosesFotoRingan(el.fileAfter.files.item(0));
    }

    await updateDoc(doc(db, KOLEKSI_PESANAN, kode), updateData);
    if (el.modalUpdate && window.bootstrap) {
      window.bootstrap.Modal.getOrCreateInstance(el.modalUpdate).hide();
    }
  } catch (err) {
    alert("Gagal memperbarui: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Simpan Perubahan";
  }
});

el.cariNama?.addEventListener("input", (e) => {
  renderDaftar(filterData(e.target.value));
});

mulaiListenerPesanan();
