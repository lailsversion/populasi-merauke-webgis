
import { auth, db } from "./firebase-config.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
    collection,
    getDocs,
    getDoc,
    doc,
    addDoc,
    updateDoc,
    deleteDoc,
    query,
    where,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// dashboard.js berada di folder js, sedangkan login.html berada di folder html.
function goToLogin() {
    window.location.replace(new URL("../html/login.html", import.meta.url).href);
}



// =====================================
// ELEMEN HTML
// =====================================

const navButtons = document.querySelectorAll(".nav-button");

const populationForm = document.getElementById("populationForm");
const addPopulationButton = document.getElementById("addPopulationButton");
const cancelFormButton = document.getElementById("cancelFormButton");

const populationTableBody =
    document.getElementById("populationTableBody");

const formMessage = document.getElementById("formMessage");

const namaDistrik = document.getElementById("namaDistrik");
const tahunData = document.getElementById("tahunData");
const lakiLaki = document.getElementById("lakiLaki");
const perempuan = document.getElementById("perempuan");
const totalPenduduk = document.getElementById("totalPenduduk");
const luasWilayah = document.getElementById("luasWilayah");
const kepadatanPenduduk =
    document.getElementById("kepadatanPenduduk");

const recordId = document.getElementById("recordId");

let currentUser = null;


// =====================================
// LUAS WILAYAH RESMI DISTRIK (KM²)
// Sumber: BPS Kabupaten Merauke, Kabupaten Merauke
// Dalam Angka 2025, Tabel 1.1.1 (data tahun 2024).
// =====================================

const AREA_BY_DISTRICT = {
    animha: 1917.67,
    eligobel: 1627.27,
    ilwayab: 2496.20,
    jagebob: 1369.37,
    kaptel: 3446.89,
    kimaam: 4009.98,
    kontuar: 2405.62,
    kurik: 760.73,
    malind: 549.47,
    merauke: 500.41,
    muting: 3352.41,
    naukenjerai: 1770.00,
    ngguti: 2332.46,
    okaba: 1812.82,
    padua: 1447.58,
    semangga: 357.94,
    sota: 2757.29,
    tabonji: 2843.74,
    tanahmiring: 1211.81,
    tubang: 1881.32,
    ulilin: 3643.34,
    waan: 2519.03
};

function normalizeDistrictName(name) {
    let result = String(name || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");

    if (result === "ilyawab") result = "ilwayab";
    return result;
}

function getOfficialArea(name) {
    return AREA_BY_DISTRICT[normalizeDistrictName(name)] ?? "";
}

function calculateDensity(total, area) {
    if (total === null || total === undefined || total === "" || area === null || area === undefined || area === "") {
        return null;
    }

    const population = Number(total);
    const areaValue = Number(area);

    if (!Number.isFinite(population) || !Number.isFinite(areaValue) || areaValue <= 0) {
        return null;
    }

    return Number((population / areaValue).toFixed(2));
}

// =====================================
// FORMAT ANGKA
// =====================================

function formatNumber(value) {
    if (value === null || value === undefined || value === "") return "-";

    const number = Number(value);

    return Number.isFinite(number)
        ? new Intl.NumberFormat("id-ID", {
            maximumFractionDigits: 2
        }).format(number)
        : "-";
}


// =====================================
// HITUNG TOTAL DAN KEPADATAN OTOMATIS
// =====================================

function calculatePopulationValues() {
    if (lakiLaki.value === "" || perempuan.value === "") {
        totalPenduduk.value = "";
        kepadatanPenduduk.value = "";
        return;
    }

    const total = Number(lakiLaki.value) + Number(perempuan.value);
    totalPenduduk.value = total;

    const density = calculateDensity(total, luasWilayah.value);
    kepadatanPenduduk.value = density === null ? "" : density;
}

function fillOfficialArea() {
    const area = getOfficialArea(namaDistrik.value);
    luasWilayah.value = area === "" ? "" : area;
    calculatePopulationValues();
}

lakiLaki.addEventListener("input", calculatePopulationValues);
perempuan.addEventListener("input", calculatePopulationValues);
luasWilayah.addEventListener("input", calculatePopulationValues);
namaDistrik.addEventListener("change", fillOfficialArea);


// =====================================
// NAVIGASI DASHBOARD
// =====================================

const views = {
    overview: document.getElementById("overviewView"),
    population: document.getElementById("populationView")
};

const pageTitle = document.getElementById("pageTitle");

navButtons.forEach(function (button) {

    button.addEventListener("click", async function () {

        const selectedView = button.dataset.view;

        navButtons.forEach(function (item) {
            item.classList.remove("active");
        });

        button.classList.add("active");

        Object.values(views).forEach(function (view) {
            view.classList.remove("active");
        });

        views[selectedView].classList.add("active");

        const titles = {
            overview: "Dashboard Admin",
            population: "Data Penduduk"
        };

        pageTitle.textContent = titles[selectedView];

        if (selectedView === "population") {
            await loadPopulationData();
        }


    });

});


// =====================================
// PEMERIKSAAN LOGIN DAN ROLE
// =====================================

onAuthStateChanged(auth, async function (user) {

    if (!user) {
        goToLogin();
        return;
    }

    try {

        const userDoc = await getDoc(
            doc(db, "users", user.uid)
        );

        const role = userDoc.exists()
            ? String(userDoc.data().role || "").trim().toLowerCase()
            : "";

        if (role !== "admin") {

            await signOut(auth);
            goToLogin();
            return;
        }

        currentUser = user;

        document.getElementById("userEmail").textContent =
            user.email || user.displayName || "Admin";

        await loadPopulationData();

    } catch (error) {

        console.error("Gagal memeriksa akun admin:", error);

        alert("Tidak dapat memeriksa hak akses. Periksa koneksi dan Firestore.");

    }

});


// =====================================
// MENAMPILKAN DATA PENDUDUK
// =====================================

async function loadPopulationData() {

    populationTableBody.innerHTML = `
        <tr>
            <td colspan="9" class="empty-state">
                Memuat data penduduk...
            </td>
        </tr>
    `;

    try {

        const snapshot = await getDocs(
            collection(db, "data_penduduk")
        );

        document.getElementById("populationCount").textContent =
            snapshot.size;

        if (snapshot.empty) {

            populationTableBody.innerHTML = `
                <tr>
                    <td colspan="9" class="empty-state">
                        Belum ada data penduduk.
                        Klik Tambah Data untuk memasukkan data.
                    </td>
                </tr>
            `;

            return;
        }

        populationTableBody.innerHTML = "";

        const records = snapshot.docs.sort(function (a, b) {
            return (a.data().namaDistrik || "")
                .localeCompare(b.data().namaDistrik || "", "id");
        });

        let number = 1;

        records.forEach(function (documentSnapshot) {

            const data = documentSnapshot.data();

            const row = document.createElement("tr");

            const total = data.totalPenduduk ?? (
                Number(data.lakiLaki || 0) + Number(data.perempuan || 0)
            );
            const area = Number(data.luasWilayah) > 0
                ? Number(data.luasWilayah)
                : getOfficialArea(data.namaDistrik);
            const density = calculateDensity(total, area);

            const values = [
                number++,
                data.namaDistrik,
                data.tahunData,
                formatNumber(data.lakiLaki),
                formatNumber(data.perempuan),
                formatNumber(total),
                formatNumber(area),
                (density === null ? formatNumber(data.kepadatanPenduduk) : formatNumber(density)) + " jiwa/km²"
            ];

            values.forEach(function (value) {

                const cell = document.createElement("td");
                cell.textContent = value ?? "-";

                row.appendChild(cell);

            });

            // Tombol edit
            const actionCell = document.createElement("td");

            const editButton = document.createElement("button");

            editButton.type = "button";
            editButton.textContent = "Edit";
            editButton.className = "table-action edit-action";

            editButton.addEventListener("click", function () {
                editPopulation(documentSnapshot.id, data);
            });

            // Tombol hapus
            const deleteButton = document.createElement("button");

            deleteButton.type = "button";
            deleteButton.textContent = "Hapus";
            deleteButton.className = "table-action delete-action";

            deleteButton.addEventListener("click", function () {
                deletePopulation(documentSnapshot.id, data.namaDistrik);
            });

            actionCell.append(editButton, deleteButton);
            row.appendChild(actionCell);

            populationTableBody.appendChild(row);

        });

    } catch (error) {

        console.error("Gagal mengambil data penduduk:", error);

        populationTableBody.innerHTML = `
            <tr>
                <td colspan="9" class="empty-state">
                    Gagal memuat data. Periksa Firestore dan hak akses admin.
                </td>
            </tr>
        `;

    }

}


// =====================================
// MEMBUKA FORM TAMBAH DATA
// =====================================

addPopulationButton.addEventListener("click", function () {

    populationForm.reset();

    recordId.value = "";
    totalPenduduk.value = "";
    luasWilayah.value = "";
    kepadatanPenduduk.value = "";

    document.getElementById("formTitle").textContent =
        "Tambah Data Penduduk";

    tahunData.value = "2024";

    formMessage.textContent = "";

    populationForm.hidden = false;

    populationForm.scrollIntoView({
        behavior: "smooth"
    });

});


// =====================================
// MEMBATALKAN FORM
// =====================================

cancelFormButton.addEventListener("click", function () {

    populationForm.reset();

    recordId.value = "";
    totalPenduduk.value = "";
    luasWilayah.value = "";
    kepadatanPenduduk.value = "";

    populationForm.hidden = true;

    formMessage.textContent = "";

});


// =====================================
// MENYIMPAN DATA BARU ATAU EDIT
// =====================================

populationForm.addEventListener("submit", async function (event) {

    event.preventDefault();

    if (!currentUser) {
        formMessage.textContent = "Admin belum terverifikasi.";
        return;
    }

    const name = namaDistrik.value;
    const year = Number(tahunData.value);
    const male = Number(lakiLaki.value);
    const female = Number(perempuan.value);
    const area = Number(luasWilayah.value);

    if (
        !name ||
        !Number.isInteger(year) ||
        year < 2000 ||
        year > 2100 ||
        !Number.isSafeInteger(male) ||
        !Number.isSafeInteger(female) ||
        male < 0 ||
        female < 0 ||
        !Number.isFinite(area) ||
        area <= 0
    ) {
        formMessage.textContent =
            "Periksa kembali semua data yang dimasukkan.";

        formMessage.style.color = "#c0392b";
        return;
    }

    const total = male + female;
    const density = calculateDensity(total, area);

    if (density === null) {
        formMessage.textContent = "Luas wilayah harus lebih dari 0 km².";
        formMessage.style.color = "#c0392b";
        return;
    }

    const data = {
        namaDistrik: name,
        tahunData: year,
        lakiLaki: male,
        perempuan: female,
        totalPenduduk: total,
        luasWilayah: area,
        kepadatanPenduduk: density,
        updatedAt: serverTimestamp()
    };

    const submitButton =
        populationForm.querySelector('button[type="submit"]');

    try {

        submitButton.disabled = true;
        submitButton.textContent = "Menyimpan...";

        // EDIT DATA
        if (recordId.value) {

            await updateDoc(
                doc(db, "data_penduduk", recordId.value),
                data
            );

            formMessage.textContent =
                "Data penduduk berhasil diperbarui.";

        }

        // TAMBAH DATA BARU
        else {

            // Memeriksa duplikasi distrik dan tahun
            const duplicateQuery = query(
                collection(db, "data_penduduk"),
                where("namaDistrik", "==", name),
                where("tahunData", "==", year)
            );

            const duplicateSnapshot = await getDocs(duplicateQuery);

            if (!duplicateSnapshot.empty) {

                formMessage.textContent =
                    "Data distrik untuk tahun tersebut sudah tersedia.";

                formMessage.style.color = "#c0392b";
                return;
            }

            await addDoc(
                collection(db, "data_penduduk"),
                {
                    ...data,
                    createdAt: serverTimestamp()
                }
            );

            formMessage.textContent =
                "Data penduduk berhasil ditambahkan.";

        }

        formMessage.style.color = "#287a43";

        populationForm.reset();
        recordId.value = "";
        populationForm.hidden = true;

        await loadPopulationData();

    } catch (error) {

        console.error("Gagal menyimpan data:", error);

        formMessage.textContent =
            "Gagal menyimpan data. Periksa aturan Firestore.";

        formMessage.style.color = "#c0392b";

    } finally {

        submitButton.disabled = false;
        submitButton.textContent = "Simpan Data";

    }

});


// =====================================
// EDIT DATA
// =====================================

function editPopulation(id, data) {

    recordId.value = id;

    namaDistrik.value = data.namaDistrik;
    tahunData.value = data.tahunData;

    lakiLaki.value = data.lakiLaki;
    perempuan.value = data.perempuan;

    totalPenduduk.value = data.totalPenduduk ?? (
        Number(data.lakiLaki || 0) + Number(data.perempuan || 0)
    );

    luasWilayah.value = Number(data.luasWilayah) > 0
        ? data.luasWilayah
        : getOfficialArea(data.namaDistrik);

    calculatePopulationValues();

    document.getElementById("formTitle").textContent =
        "Edit Data Penduduk";

    formMessage.textContent = "";

    populationForm.hidden = false;

    populationForm.scrollIntoView({
        behavior: "smooth"
    });

}


// =====================================
// HAPUS DATA
// =====================================

async function deletePopulation(id, name) {

    const confirmation = confirm(
        "Apakah kamu yakin ingin menghapus data Distrik " +
        name + "?"
    );

    if (!confirmation) return;

    try {

        await deleteDoc(
            doc(db, "data_penduduk", id)
        );

        alert("Data penduduk berhasil dihapus.");

        await loadPopulationData();

    } catch (error) {

        console.error("Gagal menghapus data:", error);

        alert("Data gagal dihapus. Periksa hak akses admin.");

    }

}


// =====================================
// LOGOUT
// =====================================

document.getElementById("logoutButton")
    .addEventListener("click", async function () {

        try {

            await signOut(auth);

            goToLogin();

        } catch (error) {

            console.error("Gagal logout:", error);

            alert("Logout gagal. Silakan coba kembali.");

        }

    });
