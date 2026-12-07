
import { db } from "./firebase-config.js";

import {
    collection,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";


document.addEventListener("DOMContentLoaded", function () {

    const mapFrame = document.getElementById("mapFrame");
    const searchForm = document.getElementById("districtSearchForm");
    const searchInput = document.getElementById("districtSearch");
    const districtList = document.getElementById("districtList");
    const searchMessage = document.getElementById("searchMessage");

    let map = null;
    let districtLayer = null;
    let mapInitialized = false;

    // Peta utama saat ini menggunakan data tahun 2024
    const MAP_YEAR = 2024;

    // Menyimpan atribut asli dari hasil ekspor QGIS
    const originalProperties = new WeakMap();

    // Nama kolom pada GeoJSON QGIS2Web dan atribut tambahan untuk popup
    const NAME_FIELD = "Join_Nama Distrik (BPS)";
    const MALE_FIELD = "Join_Jumlah Penduduk Laki-laki";
    const FEMALE_FIELD = "Join_Jumlah Penduduk Perempuan";
    const DENSITY_FIELD = "Join_Kepadatan Penduduk (jiwa/km²)";
    const TOTAL_FIELD = "Jumlah Penduduk";
    const AREA_FIELD = "Luas Wilayah (km²)";

    // Luas wilayah resmi tahun 2024.
    // Sumber: BPS Kabupaten Merauke, Kabupaten Merauke Dalam Angka 2025,
    // Tabel 1.1.1 - Luas Daerah Menurut Kecamatan, 2024.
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


    // =====================================
    // NORMALISASI NAMA DISTRIK
    // =====================================

    function normalizeName(name) {

        let result = String(name || "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "");

        // Menyamakan variasi ejaan Ilwayab
        if (result === "ilyawab") {
            result = "ilwayab";
        }

        return result;
    }


    function getOfficialArea(name) {
        return AREA_BY_DISTRICT[normalizeName(name)] ?? null;
    }

    function calculateDensity(total, area) {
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

        if (value === null || value === undefined || value === "") {
            return "Belum tersedia";
        }

        const number = Number(value);

        return Number.isFinite(number)
            ? new Intl.NumberFormat("id-ID", {
                maximumFractionDigits: 2
            }).format(number)
            : "Belum tersedia";

    }


    // =====================================
    // POPUP INFORMASI DISTRIK
    // =====================================

    function escapeHTML(value) {

        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");

    }


    function createPopup(feature) {

        const properties = feature.properties;

        const name = properties[NAME_FIELD] || "-";
        const male = properties[MALE_FIELD];
        const female = properties[FEMALE_FIELD];
        const total = properties[TOTAL_FIELD];
        const area = properties[AREA_FIELD];
        const density = properties[DENSITY_FIELD];

        const densityText = density === null || density === undefined || density === ""
            ? "Belum tersedia"
            : `${formatNumber(density)} jiwa/km²`;

        return `
            <div class="district-popup">

                <h3>${escapeHTML(name)}</h3>

                <table>
                    <tr>
                        <td>Nama Distrik</td>
                        <td>${escapeHTML(name)}</td>
                    </tr>

                    <tr>
                        <td>Penduduk Laki-laki</td>
                        <td>${formatNumber(male)}</td>
                    </tr>

                    <tr>
                        <td>Penduduk Perempuan</td>
                        <td>${formatNumber(female)}</td>
                    </tr>

                    <tr>
                        <td>Total Penduduk</td>
                        <td>${formatNumber(total)} jiwa</td>
                    </tr>

                    <tr>
                        <td>Luas Wilayah</td>
                        <td>${formatNumber(area)} km²</td>
                    </tr>

                    <tr>
                        <td>Kepadatan Penduduk</td>
                        <td>${densityText}</td>
                    </tr>

                </table>

            </div>
        `;

    }


    // =====================================
    // WARNA BERDASARKAN KEPADATAN
    // Mengikuti batas kelas pada QGIS
    // =====================================

    function getDensityStyle(density) {

        let fillColor;

        if (!Number.isFinite(density)) {
            fillColor = "#ffffff";
        } else if (density <= 1.114) {
            fillColor = "#ffffff";
        } else if (density <= 1.402) {
            fillColor = "#ffbfbf";
        } else if (density <= 2.404) {
            fillColor = "#ff8080";
        } else if (density <= 15.874) {
            fillColor = "#ff4040";
        } else {
            fillColor = "#ff0000";
        }

        return {
            color: "rgba(35,35,35,1)",
            weight: 1,
            opacity: 1,
            fill: true,
            fillOpacity: 1,
            fillColor: fillColor
        };

    }


    // =====================================
    // MEMPERBARUI DATA DAN WARNA PETA
    // =====================================

    function updateMapFromFirestore(snapshot) {

        const recordsByDistrict = new Map();

        snapshot.forEach(function (documentSnapshot) {

            const data = documentSnapshot.data();

            // Peta saat ini hanya menampilkan data tahun 2024.
            if (Number(data.tahunData) !== MAP_YEAR) {
                return;
            }

            const key = normalizeName(data.namaDistrik);

            if (key) {
                recordsByDistrict.set(key, data);
            }

        });

        let updatedCount = 0;

        districtLayer.eachLayer(function (layer) {

            const properties = layer.feature.properties;
            const districtName = properties[NAME_FIELD];
            const key = normalizeName(districtName);
            const record = recordsByDistrict.get(key);
            const original = originalProperties.get(layer);

            if (record) {

                const male = Number(record.lakiLaki);
                const female = Number(record.perempuan);
                const total = male + female;
                const storedArea = Number(record.luasWilayah);
                const area = Number.isFinite(storedArea) && storedArea > 0
                    ? storedArea
                    : getOfficialArea(districtName);

                properties[MALE_FIELD] = male;
                properties[FEMALE_FIELD] = female;
                properties[TOTAL_FIELD] = total;
                properties[AREA_FIELD] = area;
                properties[DENSITY_FIELD] = calculateDensity(total, area);

                updatedCount++;

            } else {

                // Jika belum ada data Firestore, gunakan data awal dari QGIS
                // dan luas wilayah resmi dari BPS.
                const male = Number(original[MALE_FIELD]);
                const female = Number(original[FEMALE_FIELD]);
                const total = Number.isFinite(male) && Number.isFinite(female)
                    ? male + female
                    : null;
                const area = original[AREA_FIELD] ?? getOfficialArea(districtName);
                const calculatedDensity = calculateDensity(total, area);

                properties[MALE_FIELD] = original[MALE_FIELD];
                properties[FEMALE_FIELD] = original[FEMALE_FIELD];
                properties[TOTAL_FIELD] = total;
                properties[AREA_FIELD] = area;
                properties[DENSITY_FIELD] = calculatedDensity === null
                    ? original[DENSITY_FIELD]
                    : calculatedDensity;

            }

            // Memperbarui warna distrik berdasarkan kepadatan terbaru
            const density = Number(properties[DENSITY_FIELD]);
            layer.setStyle(getDensityStyle(density));

            // Memperbarui popup distrik
            layer.unbindPopup();
            layer.bindPopup(createPopup(layer.feature), {
                maxWidth: 320
            });

        });

        console.log(
            "Sinkronisasi peta selesai. Distrik diperbarui:",
            updatedCount
        );

    }


    // =====================================
    // MENGHUBUNGKAN FIRESTORE KE PETA
    // =====================================

    function startRealtimeSync() {

        console.log("Menghubungkan peta dengan Firestore...");

        onSnapshot(
            collection(db, "data_penduduk"),

            function (snapshot) {

                updateMapFromFirestore(snapshot);

            },

            function (error) {

                console.error(
                    "Gagal menyinkronkan data Firestore:",
                    error
                );

                searchMessage.textContent =
                    "Gagal mengambil data terbaru dari Firebase.";

            }
        );

    }


    // =====================================
    // INISIALISASI PETA QGIS2WEB
    // =====================================

    function initializeMap() {

        if (mapInitialized) {
            return;
        }

        try {

            const mapWindow = mapFrame.contentWindow;

            map = mapWindow.map;

            districtLayer = mapWindow.layer_datadistrik_1;

            if (!map || !districtLayer) {

                searchMessage.textContent =
                    "Peta belum siap. Silakan muat ulang halaman.";

                console.error("Objek peta atau layer distrik tidak ditemukan.");

                return;
            }

            mapInitialized = true;

            districtList.innerHTML = "";

            const districtNames = new Set();

            // Menyimpan data awal dan mengisi daftar pencarian
            districtLayer.eachLayer(function (layer) {

                const properties = layer.feature.properties;
                const districtName = properties[NAME_FIELD];

                // Tambahkan luas wilayah BPS ke atribut peta untuk popup.
                properties[AREA_FIELD] = getOfficialArea(districtName);

                originalProperties.set(
                    layer,
                    { ...properties }
                );

                if (districtName && !districtNames.has(districtName)) {

                    districtNames.add(districtName);

                    const option = document.createElement("option");

                    option.value = districtName;

                    districtList.appendChild(option);

                }

            });

            searchMessage.textContent =
                "Peta siap. Menyinkronkan data kependudukan...";

            // Mulai mendengarkan perubahan Firestore
            startRealtimeSync();

            console.log("Peta berhasil dimuat.");
            console.log("Jumlah distrik:", districtNames.size);

        } catch (error) {

            console.error("Gagal menginisialisasi peta:", error);

            searchMessage.textContent =
                "Gagal menghubungkan peta. Periksa file QGIS2Web.";

        }

    }


    // =====================================
    // PEMUATAN IFRAME SATU KALI
    // =====================================

    mapFrame.addEventListener("load", initializeMap, {
        once: true
    });

    if (
        mapFrame.contentDocument &&
        mapFrame.contentDocument.readyState === "complete"
    ) {
        initializeMap();
    }


    // =====================================
    // PENCARIAN DISTRIK
    // =====================================

    searchForm.addEventListener("submit", function (event) {

        event.preventDefault();

        if (!mapInitialized || !map || !districtLayer) {

            searchMessage.textContent =
                "Peta belum siap untuk pencarian.";

            return;
        }

        const keyword = normalizeName(searchInput.value);

        if (!keyword) {

            searchMessage.textContent =
                "Masukkan nama distrik terlebih dahulu.";

            return;
        }

        let foundLayer = null;
        let foundName = "";

        districtLayer.eachLayer(function (layer) {

            const name = layer.feature.properties[NAME_FIELD];

            if (normalizeName(name) === keyword) {

                foundLayer = layer;
                foundName = name;

            }

        });


        if (foundLayer) {

            map.fitBounds(foundLayer.getBounds(), {
                padding: [30, 30],
                maxZoom: 11
            });

            map.closePopup();

            foundLayer.openPopup();

            searchMessage.textContent =
                "Menampilkan informasi Distrik " + foundName + ".";

        } else {

            searchMessage.textContent =
                "Distrik tidak ditemukan. Periksa kembali nama distrik.";

        }

    });


});
